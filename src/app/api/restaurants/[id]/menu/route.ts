import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth";
import { DomainError, getMenu } from "@/services/commerce";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthContext(req);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const url = new URL(req.url);
    const menu = await getMenu(auth.user, id, {
      maxPrice: url.searchParams.get("maxPrice")
        ? Number(url.searchParams.get("maxPrice"))
        : undefined,
      minSpice: url.searchParams.get("minSpice")
        ? Number(url.searchParams.get("minSpice"))
        : undefined,
      maxSpice: url.searchParams.get("maxSpice")
        ? Number(url.searchParams.get("maxSpice"))
        : undefined,
      query: url.searchParams.get("query") ?? undefined,
    });
    return NextResponse.json(menu);
  } catch (err) {
    if (err instanceof DomainError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch menu" },
      { status: 500 }
    );
  }
}
