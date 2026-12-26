import { NextResponse } from "next/server";
import crypto from "crypto";
import { z } from "zod";
import { db } from "@/db";
import { groupCarts, groupCartParticipants } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getAuthContext } from "@/lib/auth";

const createSchema = z.object({
  restaurantId: z.string().optional(),
});

export async function POST(req: Request) {
  const auth = await getAuthContext(req);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid input" }, { status: 400 });
    }

    const id = `grp_${crypto.randomBytes(6).toString("hex")}`;
    const shareCode = crypto.randomBytes(4).toString("hex");

    const [created] = await db
      .insert(groupCarts)
      .values({
        id,
        hostUserId: auth.user.id,
        restaurantId: parsed.data.restaurantId ?? null,
        shareCode,
        status: "OPEN",
      })
      .returning();

    await db.insert(groupCartParticipants).values({
      groupCartId: created.id,
      name: auth.user.name,
      diet: auth.user.diet,
      allergens: auth.user.allergens,
      items: [],
    });

    return NextResponse.json({ groupCart: created, shareCode }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create group cart" },
      { status: 500 }
    );
  }
}

export async function GET(req: Request) {
  const auth = await getAuthContext(req);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const rows = await db
    .select()
    .from(groupCarts)
    .where(eq(groupCarts.hostUserId, auth.user.id));
  return NextResponse.json({ groupCarts: rows });
}
