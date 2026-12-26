import { NextResponse } from "next/server";
import crypto from "crypto";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { createBearerTokenForUser } from "@/lib/auth";
import { CITY_CENTERS } from "@/lib/geo";
import { normalizeAllergenList } from "@/lib/guardrails";

const evalTokenSchema = z.object({
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]).default("veg"),
  allergens: z.array(z.string()).default([]),
  city: z.enum(["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"]).default("Bengaluru"),
  budget: z.number().int().min(50).max(50000).default(500),
});

// Generous in-memory sliding-window rate limiter (150 req / min per IP)
const rateBuckets = new Map<string, number[]>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const windowMs = 60_000;
  const maxReqs = 150;
  const timestamps = (rateBuckets.get(ip) ?? []).filter((t) => now - t < windowMs);
  if (timestamps.length >= maxReqs) {
    rateBuckets.set(ip, timestamps);
    return true;
  }
  timestamps.push(now);
  rateBuckets.set(ip, timestamps);
  return false;
}

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (isRateLimited(ip)) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  try {
    const body = await req.json();
    const parsed = evalTokenSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const center = CITY_CENTERS[parsed.data.city];
    const id = crypto.randomUUID();
    const [created] = await db
      .insert(users)
      .values({
        id,
        email: `eval-${id}@twiggy.eval`,
        name: `Eval User (${parsed.data.diet})`,
        passwordHash: "eval-no-login",
        city: parsed.data.city,
        address: center.address,
        lat: center.lat,
        lng: center.lng,
        diet: parsed.data.diet,
        allergens: normalizeAllergenList(parsed.data.allergens),
        defaultBudget: parsed.data.budget,
        isEvalUser: true,
      })
      .returning();

    const token = await createBearerTokenForUser(created.id, "eval-token", 7);
    return NextResponse.json({ token }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create eval token" },
      { status: 500 }
    );
  }
}
