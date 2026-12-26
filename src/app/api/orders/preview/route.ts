import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth";
import { DomainError, previewOrder } from "@/services/commerce";

export async function POST(req: Request) {
  const auth = await getAuthContext(req);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const preview = await previewOrder(auth.user);
    return NextResponse.json(preview);
  } catch (err) {
    if (err instanceof DomainError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 400 });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to preview order" },
      { status: 500 }
    );
  }
}
