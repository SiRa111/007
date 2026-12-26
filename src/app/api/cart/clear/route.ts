import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth";
import { clearCart } from "@/services/commerce";

export async function POST(req: Request) {
  const auth = await getAuthContext(req);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  await clearCart(auth.user);
  return NextResponse.json({ ok: true });
}
