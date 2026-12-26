import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import {
  createBearerTokenForUser,
  hashPassword,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";
import { CITY_CENTERS } from "@/lib/geo";
import { normalizeAllergenList } from "@/lib/guardrails";

const signupSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(100),
  password: z.string().min(6).max(100),
  city: z.enum(["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"]).optional(),
  address: z.string().min(2).max(300).optional(),
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]).optional(),
  allergens: z.array(z.string()).optional(),
  defaultBudget: z.number().int().min(50).max(50000).optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = signupSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const email = parsed.data.email.toLowerCase().trim();
    const existing = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (existing.length > 0) {
      return NextResponse.json({ error: "Email already registered" }, { status: 409 });
    }

    const hasExplicitOnboarding = Boolean(
      parsed.data.city && parsed.data.address && parsed.data.diet
    );
    const city = parsed.data.city ?? "Bengaluru";
    const center = CITY_CENTERS[city];
    const passwordHash = await hashPassword(parsed.data.password);
    const [created] = await db
      .insert(users)
      .values({
        email,
        name: parsed.data.name.trim(),
        passwordHash,
        city,
        address: parsed.data.address?.trim() || center.address,
        lat: center.lat,
        lng: center.lng,
        diet: parsed.data.diet ?? "veg",
        allergens: normalizeAllergenList(parsed.data.allergens ?? []),
        defaultBudget: parsed.data.defaultBudget ?? 500,
        onboardingCompleted: hasExplicitOnboarding,
        isEvalUser: false,
      })
      .returning();

    const token = await createBearerTokenForUser(created.id, "web-session");
    const res = NextResponse.json(
      {
        user: {
          id: created.id,
          email: created.email,
          name: created.name,
          city: created.city,
          address: created.address,
          diet: created.diet,
          allergens: created.allergens,
          defaultBudget: created.defaultBudget,
          onboardingCompleted: created.onboardingCompleted,
        },
        token,
      },
      { status: 201 }
    );

    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 30 * 24 * 60 * 60,
    });
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Signup failed" },
      { status: 500 }
    );
  }
}
