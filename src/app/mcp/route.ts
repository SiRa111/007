import { NextResponse } from "next/server";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { getAuthContext } from "@/lib/auth";
import { createTwiggyMcpServer } from "@/lib/mcp-server";
import { db } from "@/db";
import { chatSessions } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import type { SessionConstraints } from "@/services/commerce";

async function handleMcpRequest(req: Request) {
  const auth = await getAuthContext(req);
  if (!auth) {
    return NextResponse.json(
      { error: "Unauthorized. Provide Authorization: Bearer <token>." },
      { status: 401 }
    );
  }

  // Optional chat session constraints (server-side tightened rules)
  let sessionConstraints: SessionConstraints | undefined;
  const sessionId = req.headers.get("x-chat-session-id");
  if (sessionId) {
    const [sess] = await db
      .select()
      .from(chatSessions)
      .where(and(eq(chatSessions.id, sessionId), eq(chatSessions.userId, auth.user.id)))
      .limit(1);
    if (sess) {
      sessionConstraints = {
        tightenedDiet: sess.tightenedDiet,
        extraAllergens: sess.extraAllergens,
        maxBudget: sess.maxBudget,
      };
    }
  }

  const server = createTwiggyMcpServer(auth.user, sessionConstraints);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  await server.connect(transport);
  return transport.handleRequest(req);
}

export async function POST(req: Request) {
  return handleMcpRequest(req);
}

export async function GET(req: Request) {
  return handleMcpRequest(req);
}

export async function DELETE(req: Request) {
  return handleMcpRequest(req);
}
