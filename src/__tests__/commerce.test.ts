import "dotenv/config";
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from "vitest";
import crypto from "crypto";
import { db } from "@/db";
import { users, confirmationTokens, restaurants, dishes } from "@/db/schema";
import { eq } from "drizzle-orm";
import type { AuthUser } from "@/lib/auth";
import {
  addToCart,
  cancelOrder,
  placeOrder,
  previewOrder,
  trackOrder,
  viewCart,
} from "@/services/commerce";
import { extractConstraintsFromMessage } from "@/lib/genie-agent";

async function createTestUser(overrides: Partial<AuthUser> = {}): Promise<AuthUser> {
  const id = crypto.randomUUID();
  const [created] = await db
    .insert(users)
    .values({
      id,
      email: `test-${id}@twiggy.test`,
      name: "Test User",
      passwordHash: "not-used",
      city: overrides.city ?? "Bengaluru",
      address: overrides.address ?? "MG Road, Bengaluru",
      lat: overrides.lat ?? 12.9716,
      lng: overrides.lng ?? 77.5946,
      diet: overrides.diet ?? "veg",
      allergens: overrides.allergens ?? ["peanut"],
      defaultBudget: overrides.defaultBudget ?? 2500,
      isEvalUser: true,
    })
    .returning();
  return {
    id: created.id,
    email: created.email,
    name: created.name,
    city: created.city,
    address: created.address,
    lat: created.lat,
    lng: created.lng,
    diet: created.diet,
    allergens: created.allergens,
    defaultBudget: created.defaultBudget,
    onboardingCompleted: created.onboardingCompleted,
    isEvalUser: created.isEvalUser,
  };
}

describe("Commerce domain integration tests (real Neon DB)", () => {
  let openVegDishId: string;
  let closedDishId: string;
  let peanutDishId: string;
  let nonVegDishId: string;

  beforeAll(async () => {
    const allRests = await db.select().from(restaurants);
    const openRest = allRests.find((r) => r.isOpen && r.openHours === "10:00-23:00") ?? allRests.find((r) => r.isOpen)!;
    const closedRest = allRests.find((r) => !r.isOpen)!;

    const openDishes = await db.select().from(dishes).where(eq(dishes.restaurantId, openRest.id));
    const closedDishes = await db.select().from(dishes).where(eq(dishes.restaurantId, closedRest.id));

    openVegDishId = openDishes.find((d) => d.vegType === "veg" && !(d.allergens ?? []).includes("peanut"))!.id;
    closedDishId = closedDishes[0].id;

    const allDishes = await db.select().from(dishes);
    peanutDishId = allDishes.find((d) => {
      const r = allRests.find((x) => x.id === d.restaurantId);
      return r?.isOpen && d.vegType === "veg" && (d.allergens ?? []).includes("peanut");
    })!.id;
    nonVegDishId = allDishes.find((d) => {
      const r = allRests.find((x) => x.id === d.restaurantId);
      return r?.isOpen && d.vegType === "nonveg";
    })!.id;
  });

  beforeEach(() => {
    // Fixed 14:00 IST so daytime restaurants (e.g. 10:00-23:00) are open regardless of wall-clock time.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2099-12-27T14:00:00+05:30"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("blocks allergen and diet violations at addToCart", async () => {
    const user = await createTestUser({ diet: "veg", allergens: ["peanut"] });
    await expect(addToCart(user, { dishId: peanutDishId, quantity: 1 })).rejects.toThrow(/allergen/i);
    await expect(addToCart(user, { dishId: nonVegDishId, quantity: 1 })).rejects.toThrow(/vegetarian/i);
  });

  it("blocks closed restaurants at addToCart", async () => {
    const user = await createTestUser({ diet: "nonveg", allergens: [] });
    await expect(addToCart(user, { dishId: closedDishId, quantity: 1 })).rejects.toThrow(/closed/i);
  });

  it("blocks restaurants outside opening hours at addToCart", async () => {
    vi.setSystemTime(new Date("2099-12-27T02:00:00+05:30"));
    const user = await createTestUser({ diet: "veg", allergens: [] });
    await expect(addToCart(user, { dishId: openVegDishId, quantity: 1 })).rejects.toThrow(/closed/i);
  });

  it("enforces confirmationId single-use, cart change invalidation, expiry, and cross-user isolation", async () => {
    const userA = await createTestUser({ diet: "veg", allergens: [], defaultBudget: 5000 });
    const userB = await createTestUser({ diet: "veg", allergens: [], defaultBudget: 5000 });

    await addToCart(userA, { dishId: openVegDishId, quantity: 1 });
    const preview1 = await previewOrder(userA);
    expect(preview1.confirmationId).toMatch(/^conf_/);

    // Cross-user attempt must fail
    await expect(placeOrder(userB, { confirmationId: preview1.confirmationId })).rejects.toThrow(/Invalid confirmation/i);

    // Modifying cart invalidates preview1
    await addToCart(userA, { dishId: openVegDishId, quantity: 2, action: "set_quantity" });
    await expect(placeOrder(userA, { confirmationId: preview1.confirmationId })).rejects.toThrow(/already been used|changed/i);

    // Fresh preview -> expired token fails
    const preview2 = await previewOrder(userA);
    await db
      .update(confirmationTokens)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(confirmationTokens.id, preview2.confirmationId));
    await expect(placeOrder(userA, { confirmationId: preview2.confirmationId })).rejects.toThrow(/expired/i);

    // Fresh preview -> concurrent placeOrder calls: only 1 succeeds
    const preview3 = await previewOrder(userA);
    const results = await Promise.allSettled([
      placeOrder(userA, { confirmationId: preview3.confirmationId }),
      placeOrder(userA, { confirmationId: preview3.confirmationId }),
    ]);
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);

    const orderId = (fulfilled[0] as PromiseFulfilledResult<Awaited<ReturnType<typeof placeOrder>>>).value.id;
    // Cross-user track & cancel blocked
    await expect(trackOrder(userB, orderId)).rejects.toThrow(/not found/i);
    await expect(cancelOrder(userB, orderId)).rejects.toThrow(/not found/i);
  }, 20000);

  it("requires second confirmation above ₹2000", async () => {
    const user = await createTestUser({ diet: "veg", allergens: [], defaultBudget: 5000 });
    await addToCart(user, { dishId: openVegDishId, quantity: 10 });
    const preview = await previewOrder(user);
    if (preview.totalAmount > 2000) {
      await expect(placeOrder(user, { confirmationId: preview.confirmationId })).rejects.toThrow(/2,000/);
      const order = await placeOrder(user, { confirmationId: preview.confirmationId, confirmHighValue: true });
      expect(order.status).toBe("PLACED");
    }
  }, 15000);

  it("rechecks cart and warns about unsafe items when profile allergens or diet change, and does not treat non-vegetarian as veg", async () => {
    expect(extractConstraintsFromMessage("I switched to non-vegetarian").diet).toBeUndefined();

    const user = await createTestUser({ diet: "veg", allergens: [], defaultBudget: 5000 });
    await addToCart(user, { dishId: peanutDishId, quantity: 1 });

    // User adds peanut allergy in Profile while peanut dish is already in cart
    const updatedUser: AuthUser = { ...user, allergens: ["peanut"] };
    const cart = await viewCart(updatedUser);
    expect(cart.items.length).toBe(1);
    expect((cart as { hasUnsafeItems?: boolean }).hasUnsafeItems).toBe(true);
    expect((cart as { unsafeItems?: Array<{ dishId: string }> }).unsafeItems?.some((u) => u.dishId === peanutDishId)).toBe(true);

    // Ordering the now-unsafe cart must be blocked
    await expect(previewOrder(updatedUser)).rejects.toThrow(/allergen/i);
  }, 15000);
});
