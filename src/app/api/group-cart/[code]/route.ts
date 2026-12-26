import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { dishes, groupCarts, groupCartParticipants, restaurants } from "@/db/schema";
import { eq } from "drizzle-orm";
import { checkAllergenSafety, checkDietSafety, normalizeAllergenList, tightenDiet } from "@/lib/guardrails";
import type { DietType } from "@/db/schema";

const joinSchema = z.object({
  name: z.string().min(1).max(80),
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]).default("veg"),
  allergens: z.array(z.string()).default([]),
  dishId: z.string().optional(),
  quantity: z.number().int().min(1).max(20).default(1),
});

export async function GET(
  _req: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const [gc] = await db
    .select()
    .from(groupCarts)
    .where(eq(groupCarts.shareCode, code))
    .limit(1);
  if (!gc) {
    return NextResponse.json({ error: "Group cart not found" }, { status: 404 });
  }

  const participants = await db
    .select()
    .from(groupCartParticipants)
    .where(eq(groupCartParticipants.groupCartId, gc.id));

  // Combined strictest diet and union of all participants' allergens
  let combinedDiet: DietType = "nonveg";
  const combinedAllergens = new Set<string>();
  for (const p of participants) {
    combinedDiet = tightenDiet(combinedDiet, p.diet);
    for (const a of p.allergens) combinedAllergens.add(a);
  }

  const allDishes = await db.select().from(dishes);
  const dishMap = new Map(allDishes.map((d) => [d.id, d]));

  const items = participants.flatMap((p) =>
    p.items.map((item) => {
      const dish = dishMap.get(item.dishId);
      return {
        participantName: p.name,
        dishId: item.dishId,
        dishName: dish?.name ?? item.dishId,
        price: dish?.price ?? 0,
        quantity: item.quantity,
      };
    })
  );

  const totalAmount = items.reduce((s, i) => s + i.price * i.quantity, 0);

  return NextResponse.json({
    groupCart: gc,
    participants,
    combinedConstraints: {
      strictestDiet: combinedDiet,
      allergens: [...combinedAllergens],
    },
    items,
    totalAmount,
  });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const [gc] = await db
    .select()
    .from(groupCarts)
    .where(eq(groupCarts.shareCode, code))
    .limit(1);
  if (!gc) {
    return NextResponse.json({ error: "Group cart not found" }, { status: 404 });
  }
  if (gc.status !== "OPEN") {
    return NextResponse.json({ error: "Group cart is closed" }, { status: 400 });
  }

  try {
    const body = await req.json();
    const parsed = joinSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid input" }, { status: 400 });
    }

    const normalizedAllergens = normalizeAllergenList(parsed.data.allergens);
    const existingParticipants = await db
      .select()
      .from(groupCartParticipants)
      .where(eq(groupCartParticipants.groupCartId, gc.id));

    // Check against union of all participants' constraints if adding a dish
    let itemsToSave: Array<{ dishId: string; quantity: number }> = [];
    if (parsed.data.dishId) {
      const [dish] = await db
        .select()
        .from(dishes)
        .where(eq(dishes.id, parsed.data.dishId))
        .limit(1);
      if (!dish) {
        return NextResponse.json({ error: "Dish not found" }, { status: 404 });
      }
      const [rest] = await db
        .select()
        .from(restaurants)
        .where(eq(restaurants.id, dish.restaurantId))
        .limit(1);
      if (!rest || !rest.isOpen) {
        return NextResponse.json({ error: "Restaurant is closed" }, { status: 400 });
      }

      // Enforce EVERY participant's diet and allergens!
      const allParticipants = [
        ...existingParticipants,
        { diet: parsed.data.diet, allergens: normalizedAllergens },
      ];
      for (const p of allParticipants) {
        const dCheck = checkDietSafety(
          { vegType: dish.vegType, jainFriendly: dish.jainFriendly, allergens: dish.allergens },
          p.diet
        );
        if (!dCheck.ok) {
          return NextResponse.json(
            { error: `Dish violates a participant's diet (${p.diet}): ${dCheck.reason}` },
            { status: 400 }
          );
        }
        const aCheck = checkAllergenSafety(dish.allergens, p.allergens);
        if (!aCheck.ok) {
          return NextResponse.json(
            { error: `Dish violates a participant's allergen constraint: ${aCheck.reason}` },
            { status: 400 }
          );
        }
      }

      if (!gc.restaurantId) {
        await db
          .update(groupCarts)
          .set({ restaurantId: dish.restaurantId })
          .where(eq(groupCarts.id, gc.id));
      } else if (gc.restaurantId !== dish.restaurantId) {
        return NextResponse.json(
          { error: `Group cart is locked to restaurant ${gc.restaurantId}` },
          { status: 409 }
        );
      }

      itemsToSave = [{ dishId: dish.id, quantity: parsed.data.quantity }];
    }

    await db.insert(groupCartParticipants).values({
      groupCartId: gc.id,
      name: parsed.data.name.trim(),
      diet: parsed.data.diet,
      allergens: normalizedAllergens,
      items: itemsToSave,
    });

    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to join group cart" },
      { status: 500 }
    );
  }
}
