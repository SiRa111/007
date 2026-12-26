import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthContext } from "@/lib/auth";
import { addToCart, DomainError, viewCart } from "@/services/commerce";

const cartSchema = z.object({
  dishId: z.string().min(1),
  quantity: z.number().int().min(0).max(50).optional(),
  action: z.enum(["add", "set_quantity", "remove", "swap"]).optional(),
  swapFromDishId: z.string().optional(),
  replaceCart: z.boolean().optional(),
});

export async function GET(req: Request) {
  const auth = await getAuthContext(req);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const cart = await viewCart(auth.user);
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
