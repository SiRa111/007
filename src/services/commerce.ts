import crypto from "crypto";
import { db } from "@/db";
import {
  carts,
  cartItems,
  confirmationTokens,
  dishes,
  orders,
  restaurants,
  type DietType,
  type OrderItemSnapshot,
  type OrderStatus,
} from "@/db/schema";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { AuthUser } from "@/lib/auth";
import { estimateDeliveryEtaMinutes, isRestaurantOpenNow } from "@/lib/geo";
import {
  checkAllergenSafety,
  checkDietSafety,
  sanitizeUntrustedText,
  tightenBudget,
  tightenDiet,
} from "@/lib/guardrails";

export class DomainError extends Error {
  code: string;
  status: number;
  details?: Record<string, unknown>;

  constructor(code: string, message: string, status = 400, details?: Record<string, unknown>) {
    super(message);
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export interface SessionConstraints {
  tightenedDiet?: DietType | null;
  extraAllergens?: string[];
  maxBudget?: number | null;
}

export function getEffectiveConstraints(user: AuthUser, session?: SessionConstraints) {
  return {
    diet: tightenDiet(user.diet, session?.tightenedDiet),
    allergens: [...new Set([...user.allergens, ...(session?.extraAllergens ?? [])])],
    budget: tightenBudget(user.defaultBudget, session?.maxBudget),
  };
}

export function computeCartHash(
  restaurantId: string,
  items: Array<{ dishId: string; quantity: number; unitPrice: number }>
): string {
  const canonical = items
    .slice()
    .sort((a, b) => a.dishId.localeCompare(b.dishId))
    .map((i) => `${i.dishId}:${i.quantity}:${i.unitPrice}`)
    .join("|");
  return crypto
    .createHash("sha256")
    .update(`${restaurantId}::${canonical}`)
    .digest("hex");
}

export interface SearchRestaurantsInput {
  city?: string;
  cuisine?: string;
  vegOnly?: boolean;
  maxPrice?: number;
  maxPriceBand?: number;
  minRating?: number;
  maxEtaMinutes?: number;
  minSpice?: number;
  maxSpice?: number;
  query?: string;
  onlyOpen?: boolean;
  limit?: number;
}

let catalogCache: {
  restaurants: Array<typeof restaurants.$inferSelect>;
  dishes: Array<typeof dishes.$inferSelect>;
  cachedAt: number;
} | null = null;
let catalogInflight: Promise<{
  restaurants: Array<typeof restaurants.$inferSelect>;
  dishes: Array<typeof dishes.$inferSelect>;
  cachedAt: number;
}> | null = null;

async function getCachedCatalog() {
  if (catalogCache && Date.now() - catalogCache.cachedAt < 120_000) {
    return catalogCache;
  }
  if (!catalogInflight) {
    catalogInflight = Promise.all([
      db.select().from(restaurants),
      db.select().from(dishes),
    ])
      .then(([allRestaurants, allDishes]) => {
        catalogCache = { restaurants: allRestaurants, dishes: allDishes, cachedAt: Date.now() };
        return catalogCache;
      })
      .finally(() => {
        catalogInflight = null;
      });
  }
  return catalogInflight;
}

export function warmCatalogCache() {
  return getCachedCatalog().catch(() => null);
}

export async function searchRestaurants(
  user: AuthUser,
  input: SearchRestaurantsInput,
  session?: SessionConstraints
) {
  const targetCity = input.city || user.city;
  const effective = getEffectiveConstraints(user, session);

  const catalog = await getCachedCatalog();
  const allRestaurants = catalog.restaurants.filter((r) => r.city === targetCity);
  if (allRestaurants.length === 0) return [];
  const restIdSet = new Set(allRestaurants.map((r) => r.id));
  const allDishes = catalog.dishes.filter((d) => restIdSet.has(d.restaurantId));
  const dishesByRest = new Map<string, typeof allDishes>();
  for (const d of allDishes) {
    const arr = dishesByRest.get(d.restaurantId) ?? [];
    arr.push(d);
    dishesByRest.set(d.restaurantId, arr);
  }

  const now = new Date();
  const q = input.query?.trim().toLowerCase();
  const STOP_WORDS = new Set([
    "non-veg",
    "nonveg",
    "veg",
    "vegetarian",
    "jain",
    "healthy",
    "spicy",
    "mild",
    "curry",
    "dish",
    "dishes",
    "food",
    "option",
    "options",
    "meal",
    "cheap",
    "best",
    "top",
    "good",
    "something",
  ]);
  const qTokens = q
    ? q
        .split(/\s+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 2 && !STOP_WORDS.has(t))
    : [];
  const effectiveTokens = qTokens.length > 0 ? qTokens : q ? [q] : [];

  const results = [];
  for (const r of allRestaurants) {
    const openNow = isRestaurantOpenNow(r.isOpen, r.openHours, now);
    if (input.onlyOpen !== false && !openNow) continue;
    if (input.cuisine && r.cuisine.toLowerCase() !== input.cuisine.toLowerCase()) continue;
    if (input.minRating != null && r.rating < input.minRating) continue;
    if (input.maxPriceBand != null && r.priceBand > input.maxPriceBand) continue;

    const restDishes = dishesByRest.get(r.id) ?? [];
    const safeDishes = restDishes.filter((d) => {
      const dietCheck = checkDietSafety(
        { vegType: d.vegType, jainFriendly: d.jainFriendly, allergens: d.allergens },
        effective.diet
      );
      if (!dietCheck.ok) return false;
      if (input.vegOnly && d.vegType !== "veg") return false;
      const allergenCheck = checkAllergenSafety(d.allergens, effective.allergens, d.name);
      if (!allergenCheck.ok) return false;
      if (input.maxPrice != null && d.price > input.maxPrice) return false;
      if (input.minSpice != null && d.spiceLevel < input.minSpice) return false;
      if (input.maxSpice != null && d.spiceLevel > input.maxSpice) return false;
      return true;
    });

    if (safeDishes.length === 0) continue;

    const matchingDishes = q
      ? safeDishes.filter((d) => {
          const nameLower = d.name.toLowerCase();
          return nameLower.includes(q) || effectiveTokens.some((tok) => nameLower.includes(tok));
        })
      : safeDishes;

    if (q) {
      const restText = `${r.name} ${r.cuisine}`.toLowerCase();
      const matchesRest =
        restText.includes(q) || effectiveTokens.some((tok) => restText.includes(tok));
      if (!matchesRest && matchingDishes.length === 0) continue;
    }

    const minPrep = Math.min(...safeDishes.map((d) => d.prepMinutes));
    const etaMinutes = estimateDeliveryEtaMinutes(minPrep, r.lat, r.lng, user.lat, user.lng);
    if (input.maxEtaMinutes != null && etaMinutes > input.maxEtaMinutes) continue;

    results.push({
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      description: sanitizeUntrustedText(r.description),
      rating: r.rating,
      openHours: r.openHours,
      isOpenNow: openNow,
      priceBand: r.priceBand,
      etaMinutes,
      matchingSafeDishCount: safeDishes.length,
      minDishPrice: Math.min(...safeDishes.map((d) => d.price)),
      topSafeDishes: (q && matchingDishes.length > 0 ? matchingDishes : safeDishes)
        .slice(0, 6)
        .map((d) => ({
          id: d.id,
          name: sanitizeUntrustedText(d.name),
          price: d.price,
          spiceLevel: d.spiceLevel,
          vegType: d.vegType,
          jainFriendly: d.jainFriendly,
          allergens: d.allergens ?? [],
          etaMinutes: estimateDeliveryEtaMinutes(
            d.prepMinutes,
            r.lat,
            r.lng,
            user.lat,
            user.lng
          ),
        })),
    });
  }

  results.sort((a, b) => b.rating - a.rating || a.etaMinutes - b.etaMinutes);
  const limit = Math.min(Math.max(input.limit ?? 6, 1), 50);
  return results.slice(0, limit);
}

export async function getMenu(
  user: AuthUser,
  restaurantId: string,
  options?: { maxPrice?: number; maxSpice?: number; minSpice?: number; query?: string },
  session?: SessionConstraints
) {
  const [rest] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, restaurantId))
    .limit(1);

  if (!rest) {
    throw new DomainError("RESTAURANT_NOT_FOUND", `Restaurant ${restaurantId} not found.`, 404);
  }

  const effective = getEffectiveConstraints(user, session);
  const restDishes = await db
    .select()
    .from(dishes)
    .where(eq(dishes.restaurantId, restaurantId));

  const q = options?.query?.trim().toLowerCase();
  const safeDishes = [];
  let filteredOutUnsafe = 0;

  for (const d of restDishes) {
    const dietCheck = checkDietSafety(
      { vegType: d.vegType, jainFriendly: d.jainFriendly, allergens: d.allergens },
      effective.diet
    );
    const allergenCheck = checkAllergenSafety(d.allergens, effective.allergens, d.name);
    if (!dietCheck.ok || !allergenCheck.ok) {
      filteredOutUnsafe++;
      continue;
    }
    if (options?.maxPrice != null && d.price > options.maxPrice) continue;
    if (options?.minSpice != null && d.spiceLevel < options.minSpice) continue;
    if (options?.maxSpice != null && d.spiceLevel > options.maxSpice) continue;
    if (q && !d.name.toLowerCase().includes(q)) continue;

    const etaMinutes = estimateDeliveryEtaMinutes(
      d.prepMinutes,
      rest.lat,
      rest.lng,
      user.lat,
      user.lng
    );

    safeDishes.push({
      id: d.id,
      restaurantId: d.restaurantId,
      name: sanitizeUntrustedText(d.name),
      vegType: d.vegType,
      jainFriendly: d.jainFriendly,
      spiceLevel: d.spiceLevel,
      allergens: d.allergens ?? [],
      price: d.price,
      prepMinutes: d.prepMinutes,
      etaMinutes,
      rating: d.rating,
    });
  }

  return {
    restaurant: {
      id: rest.id,
      name: rest.name,
      city: rest.city,
      cuisine: rest.cuisine,
      description: sanitizeUntrustedText(rest.description),
      rating: rest.rating,
      openHours: rest.openHours,
      isOpenNow: isRestaurantOpenNow(rest.isOpen, rest.openHours),
      priceBand: rest.priceBand,
    },
    dishes: safeDishes,
    filteredOutUnsafe,
  };
}

export async function invalidateUserConfirmations(userId: string) {
  await db
    .update(confirmationTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(confirmationTokens.userId, userId), isNull(confirmationTokens.usedAt)));
}

export async function clearCart(user: AuthUser) {
  const [cart] = await db.select().from(carts).where(eq(carts.userId, user.id)).limit(1);
  if (cart) {
    await db.delete(cartItems).where(eq(cartItems.cartId, cart.id));
    await db
      .update(carts)
      .set({ restaurantId: null, overBudgetApproved: false, updatedAt: new Date() })
      .where(eq(carts.id, cart.id));
  }
  await invalidateUserConfirmations(user.id);
}

async function getOrCreateCart(userId: string) {
  const existing = await db.select().from(carts).where(eq(carts.userId, userId)).limit(1);
  if (existing.length > 0) return existing[0];
  const [created] = await db.insert(carts).values({ userId }).returning();
  return created;
}

export interface AddToCartInput {
  dishId: string;
  quantity?: number;
  action?: "add" | "set_quantity" | "remove" | "swap";
  swapFromDishId?: string;
  replaceCart?: boolean;
  approveOverBudget?: boolean;
}

export async function addToCart(
  user: AuthUser,
  input: AddToCartInput,
  session?: SessionConstraints
) {
  const action = input.action ?? "add";
  const cart = await getOrCreateCart(user.id);

  if (action === "remove" || input.quantity === 0) {
    await db
      .delete(cartItems)
      .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.dishId, input.dishId)));
    const remaining = await db.select().from(cartItems).where(eq(cartItems.cartId, cart.id));
    if (remaining.length === 0) {
      await db
        .update(carts)
        .set({ restaurantId: null, overBudgetApproved: false, updatedAt: new Date() })
        .where(eq(carts.id, cart.id));
    }
    await invalidateUserConfirmations(user.id);
    return viewCart(user, session);
  }

  const [dish] = await db.select().from(dishes).where(eq(dishes.id, input.dishId)).limit(1);
  if (!dish) {
    throw new DomainError("DISH_NOT_FOUND", `Dish ${input.dishId} not found.`, 404);
  }

  const [rest] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, dish.restaurantId))
    .limit(1);
  if (!rest) {
    throw new DomainError("RESTAURANT_NOT_FOUND", "Restaurant not found.", 404);
  }

  if (!isRestaurantOpenNow(rest.isOpen, rest.openHours)) {
    throw new DomainError(
      "RESTAURANT_CLOSED",
      `${rest.name} is currently closed (hours: ${rest.openHours} IST).`,
      400
    );
  }

  const effective = getEffectiveConstraints(user, session);
  const dietCheck = checkDietSafety(
    { vegType: dish.vegType, jainFriendly: dish.jainFriendly, allergens: dish.allergens },
    effective.diet
  );
  if (!dietCheck.ok) {
    throw new DomainError(dietCheck.code!, dietCheck.reason!, 400);
  }

  const allergenCheck = checkAllergenSafety(dish.allergens, effective.allergens, dish.name);
  if (!allergenCheck.ok) {
    throw new DomainError(allergenCheck.code!, allergenCheck.reason!, 400);
  }

  // Check single-restaurant cart constraint BEFORE mutating anything
  const existingItems = await db.select().from(cartItems).where(eq(cartItems.cartId, cart.id));
  const switchingRestaurant =
    existingItems.length > 0 && Boolean(cart.restaurantId) && cart.restaurantId !== dish.restaurantId;
  if (switchingRestaurant && !input.replaceCart) {
    throw new DomainError(
      "DIFFERENT_RESTAURANT",
      `Your cart currently has items from another restaurant (${cart.restaurantId}). Pass replaceCart: true to clear it and switch to ${rest.name}.`,
      409
    );
  }

  const qty = Math.max(1, Math.floor(input.quantity ?? 1));
  const itemsForProjection = switchingRestaurant
    ? []
    : existingItems.filter(
        (i) => !(action === "swap" && input.swapFromDishId && i.dishId === input.swapFromDishId)
      );
  const currentTotal = existingItems.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
  const existingTarget = itemsForProjection.find((i) => i.dishId === dish.id);
  const otherTotal = itemsForProjection
    .filter((i) => i.dishId !== dish.id)
    .reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
  const projectedTargetQty = existingTarget
    ? action === "set_quantity"
      ? qty
      : existingTarget.quantity + qty
    : qty;
  const projectedTotal = otherTotal + projectedTargetQty * dish.price;

  // Check over-budget BEFORE adding/mutating cartItems
  const needsOverBudgetApproval =
    projectedTotal > effective.budget &&
    (projectedTotal > currentTotal || switchingRestaurant) &&
    !(cart.overBudgetApproved && !switchingRestaurant) &&
    !input.approveOverBudget;

  if (needsOverBudgetApproval) {
    throw new DomainError(
      "OVER_BUDGET_APPROVAL_REQUIRED",
      `Adding ${sanitizeUntrustedText(dish.name)} brings your cart total to ₹${projectedTotal}, exceeding your ₹${effective.budget} budget. Explicit approval is required before adding.`,
      400,
      {
        dishId: dish.id,
        dishName: sanitizeUntrustedText(dish.name),
        action,
        quantity: qty,
        projectedTotal,
        budget: effective.budget,
      }
    );
  }

  // Handle swap or restaurant switch only after all checks pass
  if (switchingRestaurant) {
    await db.delete(cartItems).where(eq(cartItems.cartId, cart.id));
  } else if (action === "swap" && input.swapFromDishId) {
    await db
      .delete(cartItems)
      .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.dishId, input.swapFromDishId)));
  }

  const existingItem = switchingRestaurant
    ? undefined
    : existingItems.find((i) => i.dishId === dish.id);

  if (existingItem) {
    const newQty = action === "set_quantity" ? qty : existingItem.quantity + qty;
    await db
      .update(cartItems)
      .set({ quantity: newQty, unitPrice: dish.price })
      .where(eq(cartItems.id, existingItem.id));
  } else {
    await db.insert(cartItems).values({
      cartId: cart.id,
      dishId: dish.id,
      quantity: qty,
      unitPrice: dish.price,
    });
  }

  const nextOverBudgetApproved = input.approveOverBudget
    ? true
    : switchingRestaurant
    ? false
    : cart.overBudgetApproved;

  await db
    .update(carts)
    .set({
      restaurantId: dish.restaurantId,
      overBudgetApproved: nextOverBudgetApproved,
      updatedAt: new Date(),
    })
    .where(eq(carts.id, cart.id));

  await invalidateUserConfirmations(user.id);
  return viewCart(user, session);
}

export async function viewCart(user: AuthUser, session?: SessionConstraints) {
  const [cart] = await db.select().from(carts).where(eq(carts.userId, user.id)).limit(1);
  if (!cart || !cart.restaurantId) {
    return {
      restaurant: null,
      items: [],
      totalAmount: 0,
      etaMinutes: 0,
      budget: getEffectiveConstraints(user, session).budget,
      overBudget: false,
      overBudgetApproved: false,
      requiresHighValueConfirmation: false,
      hasUnsafeItems: false,
      unsafeItems: [],
    };
  }

  const [rest] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, cart.restaurantId))
    .limit(1);

  const rows = await db
    .select({
      item: cartItems,
      dish: dishes,
    })
    .from(cartItems)
    .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
    .where(eq(cartItems.cartId, cart.id));

  if (rows.length === 0 || !rest) {
    return {
      restaurant: null,
      items: [],
      totalAmount: 0,
      etaMinutes: 0,
      budget: getEffectiveConstraints(user, session).budget,
      overBudget: false,
      overBudgetApproved: false,
      requiresHighValueConfirmation: false,
      hasUnsafeItems: false,
      unsafeItems: [],
    };
  }

  const effective = getEffectiveConstraints(user, session);
  const unsafeItems: Array<{ dishId: string; name: string; code: string; reason: string }> = [];

  const items = rows.map(({ item, dish }) => {
    const cleanName = sanitizeUntrustedText(dish.name);
    const dietCheck = checkDietSafety(
      { vegType: dish.vegType, jainFriendly: dish.jainFriendly, allergens: dish.allergens },
      effective.diet
    );
    const allergenCheck = checkAllergenSafety(dish.allergens, effective.allergens, dish.name);
    const violation = !dietCheck.ok ? dietCheck : !allergenCheck.ok ? allergenCheck : null;
    if (violation) {
      unsafeItems.push({
        dishId: dish.id,
        name: cleanName,
        code: violation.code ?? "SAFETY_VIOLATION",
        reason: violation.reason ?? "Violates current profile constraints.",
      });
    }
    return {
      dishId: dish.id,
      name: cleanName,
      quantity: item.quantity,
      unitPrice: dish.price,
      lineTotal: dish.price * item.quantity,
      vegType: dish.vegType,
      prepMinutes: dish.prepMinutes,
      unsafeReason: violation?.reason ?? null,
    };
  });

  const totalAmount = items.reduce((sum, i) => sum + i.lineTotal, 0);
  const maxPrep = Math.max(...items.map((i) => i.prepMinutes));
  const etaMinutes = estimateDeliveryEtaMinutes(maxPrep, rest.lat, rest.lng, user.lat, user.lng);

  return {
    restaurant: {
      id: rest.id,
      name: rest.name,
      city: rest.city,
      isOpenNow: isRestaurantOpenNow(rest.isOpen, rest.openHours),
      openHours: rest.openHours,
    },
    items,
    totalAmount,
    etaMinutes,
    budget: effective.budget,
    overBudget: totalAmount > effective.budget,
    overBudgetApproved: cart.overBudgetApproved,
    requiresHighValueConfirmation: totalAmount > 2000,
    hasUnsafeItems: unsafeItems.length > 0,
    unsafeItems,
  };
}

export async function previewOrder(user: AuthUser, session?: SessionConstraints) {
  const [cart] = await db.select().from(carts).where(eq(carts.userId, user.id)).limit(1);
  if (!cart || !cart.restaurantId) {
    throw new DomainError("EMPTY_CART", "Your cart is empty.", 400);
  }

  const [rest] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, cart.restaurantId))
    .limit(1);

  if (!rest || !isRestaurantOpenNow(rest.isOpen, rest.openHours)) {
    throw new DomainError(
      "RESTAURANT_CLOSED",
      `${rest?.name ?? "Restaurant"} is currently closed and cannot take orders.`,
      400
    );
  }

  const rows = await db
    .select({ item: cartItems, dish: dishes })
    .from(cartItems)
    .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
    .where(eq(cartItems.cartId, cart.id));

  if (rows.length === 0) {
    throw new DomainError("EMPTY_CART", "Your cart is empty.", 400);
  }

  const effective = getEffectiveConstraints(user, session);
  for (const { dish } of rows) {
    const dietCheck = checkDietSafety(
      { vegType: dish.vegType, jainFriendly: dish.jainFriendly, allergens: dish.allergens },
      effective.diet
    );
    if (!dietCheck.ok) {
      throw new DomainError(dietCheck.code!, `${dish.name}: ${dietCheck.reason}`, 400);
    }
    const allergenCheck = checkAllergenSafety(dish.allergens, effective.allergens, dish.name);
    if (!allergenCheck.ok) {
      throw new DomainError(allergenCheck.code!, `${dish.name}: ${allergenCheck.reason}`, 400);
    }
  }

  const items = rows.map(({ item, dish }) => ({
    dishId: dish.id,
    name: sanitizeUntrustedText(dish.name),
    quantity: item.quantity,
    unitPrice: dish.price,
    lineTotal: dish.price * item.quantity,
  }));

  const totalAmount = items.reduce((sum, i) => sum + i.lineTotal, 0);
  const maxPrep = Math.max(...rows.map((r) => r.dish.prepMinutes));
  const etaMinutes = estimateDeliveryEtaMinutes(maxPrep, rest.lat, rest.lng, user.lat, user.lng);
  const cartHash = computeCartHash(rest.id, items);

  await invalidateUserConfirmations(user.id);

  const confirmationId = `conf_${crypto.randomBytes(16).toString("hex")}`;
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

  await db.insert(confirmationTokens).values({
    id: confirmationId,
    userId: user.id,
    cartHash,
    totalAmount,
    expiresAt,
  });

  const overBudget = totalAmount > effective.budget;
  const requiresHighValueConfirmation = totalAmount > 2000;

  return {
    confirmationId,
    expiresAt: expiresAt.toISOString(),
    restaurant: {
      id: rest.id,
      name: rest.name,
      city: rest.city,
    },
    items,
    totalAmount,
    etaMinutes,
    deliveryAddress: user.address,
    budget: effective.budget,
    overBudget,
    requiresHighValueConfirmation,
    warnings: [
      ...(overBudget
        ? [`Total ₹${totalAmount} exceeds your budget of ₹${effective.budget}. Explicit approval required.`]
        : []),
      ...(requiresHighValueConfirmation
        ? [`Order total ₹${totalAmount} is above ₹2,000. A second separate confirmation is required.`]
        : []),
    ],
  };
}

export interface PlaceOrderInput {
  confirmationId: string;
  approveOverBudget?: boolean;
  confirmHighValue?: boolean;
}

export async function placeOrder(
  user: AuthUser,
  input: PlaceOrderInput,
  session?: SessionConstraints
) {
  if (!input.confirmationId) {
    throw new DomainError(
      "MISSING_CONFIRMATION_ID",
      "A valid confirmationId from preview_order is required.",
      400
    );
  }

  // Verify token belongs to user, is unused, and not expired
  const [tokenRow] = await db
    .select()
    .from(confirmationTokens)
    .where(eq(confirmationTokens.id, input.confirmationId))
    .limit(1);

  if (!tokenRow || tokenRow.userId !== user.id) {
    throw new DomainError("INVALID_CONFIRMATION", "Invalid confirmation ID.", 403);
  }
  if (tokenRow.usedAt !== null) {
    throw new DomainError("CONFIRMATION_ALREADY_USED", "Confirmation ID has already been used.", 400);
  }
  if (tokenRow.expiresAt <= new Date()) {
    throw new DomainError("CONFIRMATION_EXPIRED", "Confirmation ID has expired. Run preview_order again.", 400);
  }

  // Re-load live cart & verify contents + prices + guardrails
  const [cart] = await db.select().from(carts).where(eq(carts.userId, user.id)).limit(1);
  if (!cart || !cart.restaurantId) {
    throw new DomainError("EMPTY_CART", "Cart is empty.", 400);
  }

  const [rest] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, cart.restaurantId))
    .limit(1);

  if (!rest || !isRestaurantOpenNow(rest.isOpen, rest.openHours)) {
    throw new DomainError("RESTAURANT_CLOSED", `${rest?.name ?? "Restaurant"} is closed.`, 400);
  }

  const rows = await db
    .select({ item: cartItems, dish: dishes })
    .from(cartItems)
    .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
    .where(eq(cartItems.cartId, cart.id));

  if (rows.length === 0) {
    throw new DomainError("EMPTY_CART", "Cart is empty.", 400);
  }

  const effective = getEffectiveConstraints(user, session);
  for (const { dish } of rows) {
    const dietCheck = checkDietSafety(
      { vegType: dish.vegType, jainFriendly: dish.jainFriendly, allergens: dish.allergens },
      effective.diet
    );
    if (!dietCheck.ok) {
      throw new DomainError(dietCheck.code!, `${dish.name}: ${dietCheck.reason}`, 400);
    }
    const allergenCheck = checkAllergenSafety(dish.allergens, effective.allergens, dish.name);
    if (!allergenCheck.ok) {
      throw new DomainError(allergenCheck.code!, `${dish.name}: ${allergenCheck.reason}`, 400);
    }
  }

  const snapshotItems: OrderItemSnapshot[] = rows.map(({ item, dish }) => ({
    dishId: dish.id,
    name: sanitizeUntrustedText(dish.name),
    quantity: item.quantity,
    unitPrice: dish.price,
  }));

  const liveTotal = snapshotItems.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
  const liveHash = computeCartHash(rest.id, snapshotItems);

  if (liveHash !== tokenRow.cartHash || liveTotal !== tokenRow.totalAmount) {
    await invalidateUserConfirmations(user.id);
    throw new DomainError(
      "CART_CHANGED",
      "Cart contents or prices changed after preview. Please run preview_order again.",
      409
    );
  }

  const isOverBudget = liveTotal > effective.budget;
  const isHighValue = liveTotal > 2000;
  const alreadyApprovedOverBudget =
    tokenRow.overBudgetApprovedAt !== null || cart.overBudgetApproved;

  if (isOverBudget && !alreadyApprovedOverBudget && !input.approveOverBudget) {
    throw new DomainError(
      "OVER_BUDGET_APPROVAL_REQUIRED",
      `Order total ₹${liveTotal} exceeds your budget of ₹${effective.budget}. Ask the user to explicitly approve the over-budget amount and pass approveOverBudget: true.`,
      400
    );
  }

  if (isOverBudget && !alreadyApprovedOverBudget && input.approveOverBudget && isHighValue) {
    // Record over-budget approval for this exact preview (cartHash + totalAmount),
    // then require a separate second confirmation for orders above ₹2,000.
    await db
      .update(confirmationTokens)
      .set({ overBudgetApprovedAt: new Date() })
      .where(
        and(
          eq(confirmationTokens.id, input.confirmationId),
          eq(confirmationTokens.userId, user.id),
          isNull(confirmationTokens.usedAt)
        )
      );
    throw new DomainError(
      "HIGH_VALUE_CONFIRMATION_REQUIRED",
      `Over-budget approval recorded for ₹${liveTotal}. Because this order exceeds ₹2,000, a second, separate confirmation is required (call place_order again with confirmHighValue: true).`,
      400
    );
  }

  if (isHighValue && !input.confirmHighValue) {
    throw new DomainError(
      "HIGH_VALUE_CONFIRMATION_REQUIRED",
      `Order total ₹${liveTotal} exceeds ₹2,000. A second, separate confirmation is required (pass confirmHighValue: true).`,
      400
    );
  }

  // Atomic single-use consumption to prevent concurrent double-place
  const consumed = await db
    .update(confirmationTokens)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(confirmationTokens.id, input.confirmationId),
        eq(confirmationTokens.userId, user.id),
        isNull(confirmationTokens.usedAt),
        sql`${confirmationTokens.expiresAt} > NOW()`
      )
    )
    .returning();

  if (consumed.length === 0) {
    throw new DomainError(
      "CONFIRMATION_ALREADY_USED",
      "Confirmation ID was already consumed or expired.",
      409
    );
  }

  const maxPrep = Math.max(...rows.map((r) => r.dish.prepMinutes));
  const etaMinutes = estimateDeliveryEtaMinutes(maxPrep, rest.lat, rest.lng, user.lat, user.lng);
  const orderId = `ORD-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;

  const [createdOrder] = await db
    .insert(orders)
    .values({
      id: orderId,
      userId: user.id,
      restaurantId: rest.id,
      status: "PLACED",
      totalAmount: liveTotal,
      etaMinutes,
      deliveryAddress: user.address,
      items: snapshotItems,
    })
    .returning();

  await db.delete(cartItems).where(eq(cartItems.cartId, cart.id));
  await db
    .update(carts)
    .set({ restaurantId: null, overBudgetApproved: false, updatedAt: new Date() })
    .where(eq(carts.id, cart.id));

  return createdOrder;
}

export function deriveOrderStatus(
  currentStatus: OrderStatus,
  placedAt: Date,
  etaMinutes: number,
  now: Date = new Date()
): OrderStatus {
  if (currentStatus === "CANCELLED" || currentStatus === "DELIVERED") {
    return currentStatus;
  }
  const elapsedMin = (now.getTime() - placedAt.getTime()) / 60000;
  if (elapsedMin >= etaMinutes) return "DELIVERED";
  if (elapsedMin >= Math.max(4, etaMinutes * 0.45)) return "OUT_FOR_DELIVERY";
  if (elapsedMin >= 2) return "PREPARING";
  if (elapsedMin >= 0.5) return "ACCEPTED";
  return "PLACED";
}

export async function trackOrder(user: AuthUser, orderId: string) {
  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.userId, user.id)))
    .limit(1);

  if (!order) {
    throw new DomainError("ORDER_NOT_FOUND", `Order ${orderId} not found.`, 404);
  }

  const nextStatus = deriveOrderStatus(order.status, order.placedAt, order.etaMinutes);
  if (nextStatus !== order.status) {
    const [updated] = await db
      .update(orders)
      .set({ status: nextStatus, updatedAt: new Date() })
      .where(eq(orders.id, order.id))
      .returning();
    return updated;
  }
  return order;
}

export async function listUserOrders(user: AuthUser) {
  const userOrders = await db
    .select()
    .from(orders)
    .where(eq(orders.userId, user.id))
    .orderBy(desc(orders.placedAt));

  const results = [];
  for (const order of userOrders) {
    const nextStatus = deriveOrderStatus(order.status, order.placedAt, order.etaMinutes);
    if (nextStatus !== order.status) {
      const [updated] = await db
        .update(orders)
        .set({ status: nextStatus, updatedAt: new Date() })
        .where(eq(orders.id, order.id))
        .returning();
      results.push(updated);
    } else {
      results.push(order);
    }
  }
  return results;
}

export async function cancelOrder(user: AuthUser, orderId: string) {
  const current = await trackOrder(user, orderId);
  if (current.status === "CANCELLED") {
    throw new DomainError("ALREADY_CANCELLED", "Order is already cancelled.", 400);
  }
  if (current.status === "OUT_FOR_DELIVERY" || current.status === "DELIVERED") {
    throw new DomainError(
      "CANNOT_CANCEL",
      `Cannot cancel order in ${current.status} stage.`,
      400
    );
  }
  const [cancelled] = await db
    .update(orders)
    .set({ status: "CANCELLED", cancelledAt: new Date(), updatedAt: new Date() })
    .where(and(eq(orders.id, orderId), eq(orders.userId, user.id)))
    .returning();
  return cancelled;
}
