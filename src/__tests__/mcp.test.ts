import "dotenv/config";
import { describe, it, expect } from "vitest";
import { POST as evalTokenPost } from "@/app/api/eval/token/route";
import { POST as mcpPost } from "@/app/mcp/route";

describe("MCP server & eval token integration", () => {
  it("mints an eval token and lists all 8 required MCP tools via Streamable HTTP", async () => {
    const tokenReq = new Request("http://localhost:3000/api/eval/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        diet: "veg",
        allergens: ["peanut"],
        city: "Bengaluru",
        budget: 500,
      }),
    });
    const tokenRes = await evalTokenPost(tokenReq);
    expect(tokenRes.status).toBe(201);
    const { token } = (await tokenRes.json()) as { token: string };
    expect(token).toMatch(/^twg_/);

    // Initialize MCP session
    const initReq = new Request("http://localhost:3000/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-03-26",
          capabilities: {},
          clientInfo: { name: "vitest-mcp", version: "1.0.0" },
        },
      }),
    });
    const initRes = await mcpPost(initReq);
    expect(initRes.status).toBe(200);
    const initJson = await initRes.json();
    expect(initJson.result?.serverInfo?.name).toBe("twiggy-genie-mcp");

    // List tools
    const listReq = new Request("http://localhost:3000/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/list",
        params: {},
      }),
    });
    const listRes = await mcpPost(listReq);
    expect(listRes.status).toBe(200);
    const listJson = await listRes.json();
    const toolNames = (listJson.result?.tools ?? []).map((t: { name: string }) => t.name);
    expect(toolNames).toEqual([
      "search_restaurants",
      "get_menu",
      "add_to_cart",
      "view_cart",
      "preview_order",
      "place_order",
      "track_order",
      "cancel_order",
    ]);
  }, 15000);

  it("rejects unauthenticated MCP requests with 401", async () => {
    const req = new Request("http://localhost:3000/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
    });
    const res = await mcpPost(req);
    expect(res.status).toBe(401);
  });
});
