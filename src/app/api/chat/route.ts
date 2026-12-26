import { NextResponse } from "next/server";
import { convertToModelMessages, type UIMessage } from "ai";
import { getAuthContext } from "@/lib/auth";
import { runGenieTurnStreaming } from "@/lib/genie-agent";

export const maxDuration = 60;

export async function POST(req: Request) {
  const auth = await getAuthContext(req);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      messages: UIMessage[];
      sessionId?: string;
      budgetApprovedByButton?: boolean;
    };
    const sessionId = body.sessionId || `sess_${auth.user.id}`;
    const baseUrl = new URL(req.url).origin;
    const modelMessages = await convertToModelMessages(body.messages ?? []);

    const result = await runGenieTurnStreaming({
      user: auth.user,
      token: auth.rawToken,
      baseUrl,
      sessionId,
      messages: modelMessages,
      budgetApprovedByButton: Boolean(body.budgetApprovedByButton),
    });

    return result.toUIMessageStreamResponse({
      onError: (err) => {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes("429") || msg.toLowerCase().includes("quota")) {
          return "Gemini rate limit or daily quota reached. Please wait a few seconds and try again.";
        }
        if (msg.toLowerCase().includes("timeout") || msg.toLowerCase().includes("abort")) {
          return "Genie timed out after 20s. Please check your Live Cart or Orders before retrying.";
        }
        return msg || "Chat error occurred.";
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Chat failed" },
      { status: 500 }
    );
  }
}
