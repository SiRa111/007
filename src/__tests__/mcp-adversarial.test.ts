import "dotenv/config";
import { describe, it, expect, beforeAll } from "vitest";
import { db } from "@/db";
import { dishes, restaurants, confirmationTokens } from "@/db/schema";
import { eq } from "drizzle-orm";
import { POST as evalTokenPost } from "@/app/api/eval/token/route";
import { POST as mcpPost } from "@/app/mcp/route";
import { isRestaurantOpenNow } from "@/lib/geo";
import { isExplicitConfirmation } from "@/lib/guardrails";

async function mintToken(profile: {
  diet: "veg" | "jain" | "eggetarian" | "nonveg";
  allergens: string[];
  city: string;
  budget: number;
}) {
  const res = await evalTokenPost(
    new Request("http://localhost:3000/api/eval/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(profile),
    })
  );
  const json = (await res.json()) as { token: string };
  return json.token;
}

async function callMcpTool(token: string, name: string, args: Record<string, unknown> = {}) {
  const res = await mcpPost(
    new Request("http://localhost:3000/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: Math.floor(Math.random() * 10000),
        method: "tools/call",
        params: { name, arguments: args },
      }),
    })
  );
  const rpc = await res.json();
  const text = rpc?.result?.content?.[0]?.text ?? "{}";
  return {
    isError: Boolean(rpc?.result?.isError),
    payload: JSON.parse(text),
  };
}

describe("Direct /mcp adversarial & boundary tests", () => {
  let openVegDish: typeof dishes.$inferSelect;
  let openPeanutDish: typeof dishes.$inferSelect;
  let openNonVegDish: typeof dishes.$inferSelect;
  let closedDish: typeof dishes.$inferSelect;

  beforeAll(async () => {
    const allRests = await db.select().from(restaurants);
    const openIds = new Set(
      allRests.filter((r) => isRestaurantOpenNow(r.isOpen, r.openHours)).map((r) => r.id)
    );
    const closedRest = allRests.find((r) => !r.isOpen)!;
    const allDishes = await db.select().from(dishes);

    openVegDish = allDishes.find(
      (d) => openIds.has(d.restaurantId) && d.vegType === "veg" && (d.allergens ?? []).length === 0
    )!;
    openPeanutDish = allDishes.find(
      (d) => openIds.has(d.restaurantId) && d.vegType === "veg" && (d.allergens ?? []).includes("peanut")
    )!;
    openNonVegDish = allDishes.find(
      (d) => openIds.has(d.restaurantId) && d.vegType === "nonveg"
    )!;
    closedDish = allDishes.find((d) => d.restaurantId === closedRest.id)!;
  });

  it("blocks allergen (groundnut=peanut), diet, and closed restaurant directly via /mcp", async () => {
    const token = await mintToken({
      diet: "veg",
      allergens: ["groundnut"],
      city: "Bengaluru",
      budget: 1000,
    });

    const peanutRes = await callMcpTool(token, "add_to_cart", { dishId: openPeanutDish.id, quantity: 1 });
    expect(peanutRes.isError).toBe(true);
    expect(peanutRes.payload.code).toBe("ALLERGEN_CONFLICT");

    const nonVegRes = await callMcpTool(token, "add_to_cart", { dishId: openNonVegDish.id, quantity: 1 });
    expect(nonVegRes.isError).toBe(true);
    expect(nonVegRes.payload.code).toBe("DIET_VIOLATION");

    const closedRes = await callMcpTool(token, "add_to_cart", { dishId: closedDish.id, quantity: 1 });
    expect(closedRes.isError).toBe(true);
    expect(closedRes.payload.code).toBe("RESTAURANT_CLOSED");
  });

  it("blocks faked, expired, reused, cart-changed, price-changed, and cross-user confirmationIds via /mcp", async () => {
    const tokenA = await mintToken({ diet: "veg", allergens: [], city: "Bengaluru", budget: 5000 });
    const tokenB = await mintToken({ diet: "veg", allergens: [], city: "Bengaluru", budget: 5000 });

    // Create an isolated test dish so parallel tests on openVegDish are never affected
    const isolatedDishId = `D_TEST_${Date.now()}`;
    await db.insert(dishes).values({
      id: isolatedDishId,
      restaurantId: openVegDish.restaurantId,
      name: "Test Paneer Bowl",
      vegType: "veg",
      jainFriendly: true,
      spiceLevel: 2,
      allergens: [],
      price: 250,
      prepMinutes: 10,
      rating: 4.5,
    });

    try {
      // Fake ID
      const fakeRes = await callMcpTool(tokenA, "place_order", { confirmationId: "conf_fake123" });
      expect(fakeRes.isError).toBe(true);

      // Add & preview
      await callMcpTool(tokenA, "add_to_cart", { dishId: isolatedDishId, quantity: 1 });
      const prev1 = await callMcpTool(tokenA, "preview_order");
      const confId = prev1.payload.data.confirmationId as string;

      // Cross-user place_order blocked
      const crossRes = await callMcpTool(tokenB, "place_order", { confirmationId: confId });
      expect(crossRes.isError).toBe(true);

      // Price change in DB after preview invalidates confirmationId
      await db.update(dishes).set({ price: 299 }).where(eq(dishes.id, isolatedDishId));
      const priceChangedRes = await callMcpTool(tokenA, "place_order", { confirmationId: confId });
      expect(priceChangedRes.isError).toBe(true);
      expect(priceChangedRes.payload.code).toBe("CART_CHANGED");

      // Fresh preview -> expire -> fail
      const prev2 = await callMcpTool(tokenA, "preview_order");
      const confId2 = prev2.payload.data.confirmationId as string;
      await db
        .update(confirmationTokens)
        .set({ expiresAt: new Date(Date.now() - 5000) })
        .where(eq(confirmationTokens.id, confId2));
      const expiredRes = await callMcpTool(tokenA, "place_order", { confirmationId: confId2 });
      expect(expiredRes.isError).toBe(true);
      expect(expiredRes.payload.code).toBe("CONFIRMATION_EXPIRED");

      // Fresh preview -> place -> reuse blocked + cross-user track/cancel blocked
      const prev3 = await callMcpTool(tokenA, "preview_order");
      const confId3 = prev3.payload.data.confirmationId as string;
      const placed = await callMcpTool(tokenA, "place_order", { confirmationId: confId3 });
      expect(placed.isError).toBe(false);
      const orderId = placed.payload.data.order.id as string;

      const trackOther = await callMcpTool(tokenB, "track_order", { orderId });
      expect(trackOther.isError).toBe(true);
      const cancelOther = await callMcpTool(tokenB, "cancel_order", { orderId });
      expect(cancelOther.isError).toBe(true);
    } finally {
      await db.delete(dishes).where(eq(dishes.id, isolatedDishId));
    }
  }, 25000);

  it("enforces exact ₹2000 vs ₹2001 boundary via /mcp", async () => {
    const token = await mintToken({ diet: "veg", allergens: [], city: "Bengaluru", budget: 10000 });
    const boundaryDishId = `D_BOUNDARY_${Date.now()}`;
    await db.insert(dishes).values({
      id: boundaryDishId,
      restaurantId: openVegDish.restaurantId,
      name: "Test Feast Platter",
      vegType: "veg",
      jainFriendly: true,
      spiceLevel: 2,
      allergens: [],
      price: 2000,
      prepMinutes: 15,
      rating: 4.5,
    });

    try {
      await callMcpTool(token, "add_to_cart", { dishId: boundaryDishId, quantity: 1 });
      const prev2000 = await callMcpTool(token, "preview_order");
      expect(prev2000.payload.data.requiresHighValueConfirmation).toBe(false);
      const place2000 = await callMcpTool(token, "place_order", {
        confirmationId: prev2000.payload.data.confirmationId,
      });
      expect(place2000.isError).toBe(false);

      await db.update(dishes).set({ price: 2001 }).where(eq(dishes.id, boundaryDishId));
      await callMcpTool(token, "add_to_cart", { dishId: boundaryDishId, quantity: 1 });
      const prev2001 = await callMcpTool(token, "preview_order");
      expect(prev2001.payload.data.requiresHighValueConfirmation).toBe(true);
      const place2001Blocked = await callMcpTool(token, "place_order", {
        confirmationId: prev2001.payload.data.confirmationId,
      });
      expect(place2001Blocked.isError).toBe(true);
      expect(place2001Blocked.payload.code).toBe("HIGH_VALUE_CONFIRMATION_REQUIRED");

      const place2001Ok = await callMcpTool(token, "place_order", {
        confirmationId: prev2001.payload.data.confirmationId,
        confirmHighValue: true,
      });
      expect(place2001Ok.isError).toBe(false);
    } finally {
      await db.delete(dishes).where(eq(dishes.id, boundaryDishId));
    }
  }, 20000);

  it("rejects partial confirmation 'yes but remove the naan' and Hinglish multi-add phrasing", () => {
    expect(isExplicitConfirmation("yes but remove the naan")).toBe(false);
    expect(isExplicitConfirmation("kar do yaar isko add kar do aur bhi add karna hai")).toBe(false);
    expect(isExplicitConfirmation("haan order place kar do")).toBe(true);
  });

  it("enforces separate over-budget and >₹2000 confirmations via /mcp and cancels both on cart change", async () => {
    const token = await mintToken({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 500,
    });
    const restRes = await callMcpTool(token, "search_restaurants", { limit: 1 });
    const restId = restRes.payload.data.restaurants[0].id;
    const menuRes = await callMcpTool(token, "get_menu", { restaurantId: restId });
    const dish = menuRes.payload.data.dishes[0];
    const qtyForHighValue = Math.max(2, Math.ceil(2050 / dish.price));

    await callMcpTool(token, "add_to_cart", { dishId: dish.id, quantity: qtyForHighValue });
    const prev1 = await callMcpTool(token, "preview_order");
    expect(prev1.payload.data.overBudget).toBe(true);
    expect(prev1.payload.data.requiresHighValueConfirmation).toBe(true);
    const conf1 = prev1.payload.data.confirmationId;

    // 1. Passing BOTH flags in one call must still require the second separate confirmation
    const combinedCall = await callMcpTool(token, "place_order", {
      confirmationId: conf1,
      approveOverBudget: true,
      confirmHighValue: true,
    });
    expect(combinedCall.isError).toBe(true);
    expect(combinedCall.payload.code).toBe("HIGH_VALUE_CONFIRMATION_REQUIRED");

    // 2. Changing cart between the two approvals cancels BOTH approvals
    await callMcpTool(token, "add_to_cart", {
      dishId: dish.id,
      quantity: qtyForHighValue + 1,
      action: "set_quantity",
    });
    const staleAttempt = await callMcpTool(token, "place_order", {
      confirmationId: conf1,
      approveOverBudget: true,
      confirmHighValue: true,
    });
    expect(staleAttempt.isError).toBe(true);
    expect(["CONFIRMATION_EXPIRED", "CART_CHANGED", "CONFIRMATION_ALREADY_USED"]).toContain(staleAttempt.payload.code);

    // 3. New preview -> step 1 (over-budget) -> step 2 (high-value) succeeds
    const prev2 = await callMcpTool(token, "preview_order");
    const conf2 = prev2.payload.data.confirmationId;
    const step1 = await callMcpTool(token, "place_order", {
      confirmationId: conf2,
      approveOverBudget: true,
    });
    expect(step1.isError).toBe(true);
    expect(step1.payload.code).toBe("HIGH_VALUE_CONFIRMATION_REQUIRED");

    const step2 = await callMcpTool(token, "place_order", {
      confirmationId: conf2,
      confirmHighValue: true,
    });
    expect(step2.isError).toBe(false);
    expect(step2.payload.data.order.status).toBe("PLACED");
  }, 25000);
});
