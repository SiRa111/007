import { NextResponse } from "next/server";
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  type UIMessage,
} from "ai";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { chatSessions } from "@/db/schema";
import { getAuthContext } from "@/lib/auth";
import { runGenieTurnStreaming } from "@/lib/genie-agent";
import {
  DomainError,
  previewOrder,
  viewCart,
  type SessionConstraints,
} from "@/services/commerce";

export const maxDuration = 60;

function extractLatestUserText(messages: UIMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role !== "user") continue;
    const text = (m.parts ?? [])
      .filter((p): p is { type: "text"; text: string } => p.type === "text")
      .map((p) => p.text)
      .join(" ")
      .trim();
    if (text) return text;
  }
  return "";
}

function streamDirectReply(
  replyText: string,
  previewData?: Awaited<ReturnType<typeof previewOrder>>
) {
  const toolCallId = previewData ? `call_preview_${Date.now()}` : null;
  const stream = createUIMessageStream({
    execute: ({ writer }) => {
      writer.write({ type: "start" });
      writer.write({ type: "start-step" });
      if (toolCallId && previewData) {
        writer.write({
          type: "tool-input-available",
          toolCallId,
          toolName: "preview_order",
          input: {},
        });
        writer.write({
          type: "tool-output-available",
          toolCallId,
          output: { ok: true, data: previewData },
        });
      }
      writer.write({ type: "text-start", id: "0" });
      writer.write({ type: "text-delta", id: "0", delta: replyText });
      writer.write({ type: "text-end", id: "0" });
      writer.write({ type: "finish-step" });
      writer.write({ type: "finish", finishReason: "stop" });
    },
  });
  return createUIMessageStreamResponse({ stream });
}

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
    const latestText = extractLatestUserText(body.messages ?? []);

    // Direct "order" shortcut BEFORE any Gemini call: return cart preview immediately
    if (/^\s*order\s*$/i.test(latestText)) {
      const [sess] = await db
        .select()
        .from(chatSessions)
        .where(and(eq(chatSessions.id, sessionId), eq(chatSessions.userId, auth.user.id)))
        .limit(1);
      const sessionConstraints: SessionConstraints | undefined = sess
        ? {
            tightenedDiet: sess.tightenedDiet ?? undefined,
            extraAllergens: sess.extraAllergens ?? [],
            maxBudget: sess.maxBudget ?? undefined,
          }
        : undefined;

      const cart = await viewCart(auth.user, sessionConstraints);
      if (cart.items.length === 0) {
        return streamDirectReply(
          "Your cart is empty. Add a dish from Browse Menu or tell me what you're craving!"
        );
      }

      try {
        const preview = await previewOrder(auth.user, sessionConstraints);
        if (sess) {
          await db
            .update(chatSessions)
            .set({
              lastPreviewId: preview.confirmationId,
              lastPreviewAt: new Date(),
              highValueAcked: false,
              updatedAt: new Date(),
            })
            .where(and(eq(chatSessions.id, sessionId), eq(chatSessions.userId, auth.user.id)));
        } else {
          await db.insert(chatSessions).values({
            id: sessionId,
            userId: auth.user.id,
            lastPreviewId: preview.confirmationId,
            lastPreviewAt: new Date(),
            highValueAcked: false,
          });
        }

        const itemLines = preview.items
          .map((i) => `${i.quantity}x ${i.name} (₹${i.lineTotal})`)
          .join(", ");
        const notes = [
          preview.overBudget
            ? `Note: Total ₹${preview.totalAmount} exceeds your ₹${preview.budget} budget.`
            : null,
          preview.requiresHighValueConfirmation
            ? "Note: Orders above ₹2,000 require a second confirmation."
            : null,
          "Note: Ingredient allergens are listed, but kitchen cross-contamination cannot be ruled out.",
        ]
          .filter(Boolean)
          .join("\n");

        const reply = `Order Preview — ${preview.restaurant.name}\nItems: ${itemLines}\nTotal: ₹${preview.totalAmount} · Estimated delivery: ${preview.etaMinutes} min\n${notes}\nWould you like to place this order now? (Confirm with "Yes" or "Confirm")`;
        return streamDirectReply(reply, preview);
      } catch (err) {
        if (err instanceof DomainError) {
          return streamDirectReply(`Cannot preview order: ${err.message}`);
        }
        throw err;
      }
    }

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
        if (
          msg.toLowerCase().includes("timeout") ||
          msg.toLowerCase().includes("abort") ||
          msg.toLowerCase().includes("couldn't finish")
        ) {
          return "Couldn't finish, try again";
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
