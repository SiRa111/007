import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { chatSessions } from "@/db/schema";
import { getAuthContext } from "@/lib/auth";
import { clearCart } from "@/services/commerce";

export async function POST(req: Request) {
  const auth = await getAuthContext(req);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  await clearCart(auth.user);
  await db
    .update(chatSessions)
    .set({
      lastPreviewId: null,
      lastPreviewAt: null,
      budgetAcked: false,
      highValueAcked: false,
    })
    .where(eq(chatSessions.userId, auth.user.id));
  return NextResponse.json({ ok: true });
}
