import { NextResponse } from "next/server";
import { db } from "@/db";
import { restaurants } from "@/db/schema";
import { sql } from "drizzle-orm";

export async function GET() {
  try {
    const [{ count }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(restaurants);
    return NextResponse.json({ ok: true, restaurants: count });
  } catch (error) {
    const cause =
      error && typeof error === "object" && "cause" in error
        ? (error.cause as { code?: string; message?: string } | undefined)
        : undefined;
    let host = "missing or invalid URL";
    try {
      host = new URL(process.env.DATABASE_URL || "").hostname;
    } catch {}
    return Response.json(
      {
        ok: false,
        code: cause?.code ?? null,
        reason: String(cause?.message ?? cause ?? "unknown").replace(
          /postgres(ql)?:\/\/\S+/g,
          "[hidden]"
        ),
        host,
      },
      { status: 500 }
    );
  }
}
