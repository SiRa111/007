import { getAuthContext } from "@/lib/auth";
import { trackOrder } from "@/services/commerce";

export const maxDuration = 60;

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthContext(req);
  if (!auth) {
    return new Response("Unauthorized", { status: 401 });
  }

  const { id } = await context.params;
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const sendEvent = (data: unknown) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
      };

      const startTime = Date.now();
      // Keep SSE connection under 25s so Vercel Hobby limits are never hit; client EventSource auto-reconnects
      while (Date.now() - startTime < 25000) {
        try {
          const order = await trackOrder(auth.user, id);
          sendEvent({ ok: true, order });
          if (order.status === "DELIVERED" || order.status === "CANCELLED") {
            break;
          }
        } catch (err) {
          sendEvent({
            ok: false,
            error: err instanceof Error ? err.message : "Tracking error",
          });
          break;
        }
        await new Promise((r) => setTimeout(r, 4000));
      }
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
