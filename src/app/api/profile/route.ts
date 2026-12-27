import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { carts, chatSessions, users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { createBearerTokenForUser, getAuthContext, invalidateUserTokenCache } from "@/lib/auth";
import { CITY_CENTERS } from "@/lib/geo";
import { normalizeAllergenList } from "@/lib/guardrails";
import { invalidateUserPromptCache } from "@/lib/genie-agent";
import { invalidateUserConfirmations, warmCatalogCache } from "@/services/commerce";

const patchSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  city: z.enum(["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"]).optional(),
  address: z.string().min(2).max(300).optional(),
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]).optional(),
  allergens: z.array(z.string()).optional(),
  defaultBudget: z.number().int().min(50).max(50000).optional(),
  onboardingCompleted: z.boolean().optional(),
  mintMcpToken: z.boolean().optional(),
});

export async function GET(req: Request) {
  const auth = await getAuthContext(req);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  void warmCatalogCache();
  return NextResponse.json({
    user: auth.user,
    mcpToken: auth.rawToken,
  });
}

export async function PATCH(req: Request) {
  const auth = await getAuthContext(req);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const updates: Record<string, unknown> = {};
    if (parsed.data.name !== undefined) updates.name = parsed.data.name.trim();
    if (parsed.data.city !== undefined) {
      updates.city = parsed.data.city;
      const center = CITY_CENTERS[parsed.data.city];
      updates.lat = center.lat;
      updates.lng = center.lng;
      if (parsed.data.address === undefined) {
        updates.address = center.address;
      }
    }
    if (parsed.data.address !== undefined) updates.address = parsed.data.address.trim();
    if (parsed.data.diet !== undefined) updates.diet = parsed.data.diet;
    if (parsed.data.allergens !== undefined) {
      updates.allergens = normalizeAllergenList(parsed.data.allergens);
    }
    if (parsed.data.defaultBudget !== undefined) {
      updates.defaultBudget = parsed.data.defaultBudget;
    }
    if (parsed.data.onboardingCompleted !== undefined) {
      updates.onboardingCompleted = parsed.data.onboardingCompleted;
    }

    let updatedUser = auth.user;
    if (Object.keys(updates).length > 0) {
      const [row] = await db
        .update(users)
        .set(updates)
        .where(eq(users.id, auth.user.id))
        .returning();
      updatedUser = {
        id: row.id,
        email: row.email,
        name: row.name,
        city: row.city,
        address: row.address,
        lat: row.lat,
        lng: row.lng,
        diet: row.diet,
        allergens: row.allergens,
        defaultBudget: row.defaultBudget,
        onboardingCompleted: row.onboardingCompleted,
        isEvalUser: row.isEvalUser,
      };
      invalidateUserTokenCache(auth.user.id);
      invalidateUserPromptCache(auth.user.id);

      const sessionReset: Partial<typeof chatSessions.$inferInsert> = {
        lastPreviewId: null,
        lastPreviewAt: null,
        budgetAcked: false,
        highValueAcked: false,
        updatedAt: new Date(),
      };
      if (parsed.data.diet !== undefined) sessionReset.tightenedDiet = null;
      if (parsed.data.allergens !== undefined) sessionReset.extraAllergens = [];
      if (parsed.data.defaultBudget !== undefined) {
        sessionReset.maxBudget = null;
        await db
          .update(carts)
          .set({ overBudgetApproved: false, updatedAt: new Date() })
          .where(eq(carts.userId, auth.user.id));
      }

      await db
        .update(chatSessions)
        .set(sessionReset)
        .where(eq(chatSessions.userId, auth.user.id));

      if (
        parsed.data.diet !== undefined ||
        parsed.data.allergens !== undefined ||
        parsed.data.city !== undefined ||
        parsed.data.address !== undefined ||
        parsed.data.defaultBudget !== undefined
      ) {
        await invalidateUserConfirmations(auth.user.id);
      }
    }

    const newToken = parsed.data.mintMcpToken
      ? await createBearerTokenForUser(auth.user.id, "mcp-client")
      : auth.rawToken;

    return NextResponse.json({ user: updatedUser, mcpToken: newToken });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Update failed" },
      { status: 500 }
    );
  }
}
