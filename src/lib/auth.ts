import crypto from "crypto";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { db } from "@/db";
import { apiTokens, users, type DietType } from "@/db/schema";
import { eq, and, gt, isNull, or } from "drizzle-orm";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  diet: DietType;
  allergens: string[];
  defaultBudget: number;
  onboardingCompleted: boolean;
  isEvalUser: boolean;
}

export const SESSION_COOKIE_NAME = "twg_token";

export function hashToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export function generateRawToken(): string {
  return `twg_${crypto.randomBytes(24).toString("hex")}`;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function createBearerTokenForUser(
  userId: string,
  label = "session",
  ttlDays = 30
): Promise<string> {
  const rawToken = generateRawToken();
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);
  await db.insert(apiTokens).values({
    userId,
    tokenHash,
    label,
    expiresAt,
  });
  return rawToken;
}

const tokenCache = new Map<string, { user: AuthUser; cachedAt: number }>();

export function invalidateUserTokenCache(userId: string) {
  for (const [k, v] of tokenCache.entries()) {
    if (v.user.id === userId) tokenCache.delete(k);
  }
}

export async function resolveUserFromToken(rawToken: string): Promise<AuthUser | null> {
  if (!rawToken || !rawToken.startsWith("twg_")) return null;
  const tokenHash = hashToken(rawToken);
  const cached = tokenCache.get(tokenHash);
  if (cached && Date.now() - cached.cachedAt < 30_000) {
    return cached.user;
  }
  const now = new Date();
  const rows = await db
    .select({
      user: users,
    })
    .from(apiTokens)
    .innerJoin(users, eq(apiTokens.userId, users.id))
    .where(
      and(
        eq(apiTokens.tokenHash, tokenHash),
        or(isNull(apiTokens.expiresAt), gt(apiTokens.expiresAt, now))
      )
    )
    .limit(1);

  if (rows.length === 0) return null;
  const u = rows[0].user;
  const authUser: AuthUser = {
    id: u.id,
    email: u.email,
    name: u.name,
    city: u.city,
    address: u.address,
    lat: u.lat,
    lng: u.lng,
    diet: u.diet,
    allergens: u.allergens,
    defaultBudget: u.defaultBudget,
    onboardingCompleted: u.onboardingCompleted,
    isEvalUser: u.isEvalUser,
  };
  tokenCache.set(tokenHash, { user: authUser, cachedAt: Date.now() });
  return authUser;
}

export async function getAuthContext(req?: Request): Promise<{
  user: AuthUser;
  rawToken: string;
} | null> {
  // 1. Check Authorization: Bearer <token>
  if (req) {
    const authHeader = req.headers.get("authorization");
    if (authHeader?.toLowerCase().startsWith("bearer ")) {
      const rawToken = authHeader.slice(7).trim();
      const user = await resolveUserFromToken(rawToken);
      if (user) return { user, rawToken };
      return null;
    }
  }

  // 2. Fall back to httpOnly cookie
  try {
    const cookieStore = await cookies();
    const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (!rawToken) return null;
    const user = await resolveUserFromToken(rawToken);
    if (!user) return null;
    return { user, rawToken };
  } catch {
    return null;
  }
}
