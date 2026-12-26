import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth";
import { DomainError, searchRestaurants } from "@/services/commerce";

export async function GET(req: Request) {
  const auth = await getAuthContext(req);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const url = new URL(req.url);
    const results = await searchRestaurants(auth.user, {
      city: url.searchParams.get("city") ?? undefined,
      cuisine: url.searchParams.get("cuisine") ?? undefined,
      vegOnly: url.searchParams.get("vegOnly") === "true",
      maxPrice: url.searchParams.get("maxPrice")
        ? Number(url.searchParams.get("maxPrice"))
        : undefined,
      minRating: url.searchParams.get("minRating")
        ? Number(url.searchParams.get("minRating"))
        : undefined,
      maxEtaMinutes: url.searchParams.get("maxEtaMinutes")
        ? Number(url.searchParams.get("maxEtaMinutes"))
        : undefined,
      query: url.searchParams.get("query") ?? undefined,
      onlyOpen: url.searchParams.get("onlyOpen") !== "false",
      limit: url.searchParams.get("limit") ? Number(url.searchParams.get("limit")) : undefined,
    });
    return NextResponse.json({ restaurants: results });
  } catch (err) {
    if (err instanceof DomainError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to search restaurants" },
      { status: 500 }
    );
  }
}
