import { NextResponse } from "next/server";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { chatSessions } from "@/db/schema";
import { getAuthContext } from "@/lib/auth";
import { addToCart, DomainError, viewCart, type SessionConstraints } from "@/services/commerce";

const cartSchema = z.object({
  dishId: z.string().min(1),
  quantity: z.number().int().min(0).max(50).optional(),
  action: z.enum(["add", "set_quantity", "remove", "swap"]).optional(),
  swapFromDishId: z.string().optional(),
  replaceCart: z.boolean().optional(),
  sessionId: z.string().optional(),
});

export async function GET(req: Request) {
  const auth = await getAuthContext(req);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const url = new URL(req.url);
  const sessionId = url.searchParams.get("sessionId");
  const resetBudget = url.searchParams.get("resetBudget") === "1";
  let sessionConstraints: SessionConstraints | undefined;
  if (sessionId) {
    if (resetBudget) {
      await db
        .update(chatSessions)
        .set({ maxBudget: null })
        .where(and(eq(chatSessions.id, sessionId), eq(chatSessions.userId, auth.user.id)));
    }
    const [sess] = await db
      .select()
      .from(chatSessions)
      .where(and(eq(chatSessions.id, sessionId), eq(chatSessions.userId, auth.user.id)))
      .limit(1);
    if (sess) {
      sessionConstraints = {
        tightenedDiet: sess.tightenedDiet ?? undefined,
        extraAllergens: sess.extraAllergens ?? [],
        maxBudget: sess.maxBudget ?? undefined,
      };
    }
  }
  const cart = await viewCart(auth.user, sessionConstraints);
  return NextResponse.json(cart);
}

export async function POST(req: Request) {
  const auth = await getAuthContext(req);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const parsed = cartSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }
    const cart = await addToCart(auth.user, parsed.data);
    // Any cart change invalidates old order previews and resets budget approval.
    await db
      .update(chatSessions)
      .set({
        lastPreviewId: null,
        lastPreviewAt: null,
        budgetAcked: false,
        highValueAcked: false,
      })
      .where(eq(chatSessions.userId, auth.user.id));

    if (parsed.data.sessionId) {
      const [sess] = await db
        .select()
        .from(chatSessions)
        .where(
          and(
            eq(chatSessions.id, parsed.data.sessionId),
            eq(chatSessions.userId, auth.user.id)
          )
        )
        .limit(1);
      if (sess) {
        const effectiveCart = await viewCart(auth.user, {
          tightenedDiet: sess.tightenedDiet ?? undefined,
          extraAllergens: sess.extraAllergens ?? [],
          maxBudget: sess.maxBudget ?? undefined,
        });
        return NextResponse.json(effectiveCart);
      }
    }
    return NextResponse.json(cart);
  } catch (err) {
    if (err instanceof DomainError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update cart" },
      { status: 500 }
    );
  }
}
