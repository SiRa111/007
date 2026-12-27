import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { AuthUser } from "@/lib/auth";
import {
  addToCart,
  cancelOrder,
  DomainError,
  getMenu,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
  viewCart,
  type SessionConstraints,
} from "@/services/commerce";

function okResult(data: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify({ ok: true, data }) }],
  };
}

function errResult(err: unknown) {
  if (err instanceof DomainError) {
    return {
      isError: true,
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({ ok: false, code: err.code, error: err.message }),
        },
      ],
    };
  }
  return {
    isError: true,
    content: [
      {
        type: "text" as const,
        text: JSON.stringify({
          ok: false,
          code: "INTERNAL_ERROR",
          error: err instanceof Error ? err.message : "Unknown error",
        }),
      },
    ],
  };
}

export function createTwiggyMcpServer(
  user: AuthUser,
  session?: SessionConstraints
): McpServer {
  const server = new McpServer({
    name: "twiggy-genie-mcp",
    version: "1.0.0",
  });

  server.registerTool(
    "search_restaurants",
    {
      description:
        "Search open restaurants in the user's city (or specified city) filtered by cuisine, veg-only, max dish price, rating, delivery ETA, and query. Automatically enforces user diet and allergen guardrails.",
      inputSchema: {
        city: z.string().optional().describe("City name (defaults to user profile city)"),
        cuisine: z.string().optional().describe("Cuisine filter, e.g. South Indian, Biryani, Chinese"),
        vegOnly: z.boolean().optional().describe("Restrict to strictly vegetarian dishes"),
        maxPrice: z.number().int().positive().optional().describe("Maximum dish price in INR"),
        minRating: z.number().min(0).max(5).optional().describe("Minimum restaurant rating"),
        maxEtaMinutes: z.number().int().positive().optional().describe("Maximum delivery ETA in minutes"),
        query: z.string().optional().describe("Search term for restaurant name, cuisine, or dish"),
        onlyOpen: z.boolean().optional().describe("Filter out closed restaurants (default true)"),
      },
    },
    async (args) => {
      try {
        const restaurants = await searchRestaurants(user, args, session);
        return okResult({ restaurants });
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.registerTool(
    "get_menu",
    {
      description:
        "Get a restaurant's details and safe menu dishes (automatically filtered for the user's diet and allergens). Supports filtering by price, spice level (1-5), or dish name query.",
      inputSchema: {
        restaurantId: z.string().min(1).describe("Restaurant ID (e.g. R001)"),
        maxPrice: z.number().int().positive().optional().describe("Maximum dish price in INR"),
        minSpice: z.number().int().min(1).max(5).optional().describe("Minimum spice level (1-5)"),
        maxSpice: z.number().int().min(1).max(5).optional().describe("Maximum spice level (1-5)"),
        query: z.string().optional().describe("Filter dishes by name"),
      },
    },
    async ({ restaurantId, ...opts }) => {
      try {
        const menu = await getMenu(user, restaurantId, opts, session);
        return okResult(menu);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.registerTool(
    "add_to_cart",
    {
      description:
        "Add a dish to the cart, change quantity, remove a dish, or swap one dish for another. Enforces open-hours, diet, and allergen guardrails in code.",
      inputSchema: {
        dishId: z.string().min(1).describe("Dish ID to add, update, remove, or swap into (e.g. D0001)"),
        quantity: z
          .number()
          .int()
          .min(0)
          .max(50)
          .optional()
          .describe("Quantity (default 1; 0 removes the dish)"),
        action: z
          .enum(["add", "set_quantity", "remove", "swap"])
          .optional()
          .describe("Cart operation (default 'add')"),
        swapFromDishId: z
          .string()
          .optional()
          .describe("Existing dish ID to remove when action is 'swap'"),
        replaceCart: z
          .boolean()
          .optional()
          .describe("Set true to clear items from another restaurant and switch"),
        approveOverBudget: z
          .boolean()
          .optional()
          .describe("Must be true if adding this item exceeds user budget and user approved it"),
      },
    },
    async (args) => {
      try {
        const cart = await addToCart(user, args, session);
        return okResult(cart);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.registerTool(
    "view_cart",
    {
      description: "View the current user's cart items, total amount, ETA, and budget/high-value flags.",
      inputSchema: {},
    },
    async () => {
      try {
        const cart = await viewCart(user, session);
        return okResult(cart);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.registerTool(
    "preview_order",
    {
      description:
        "Re-validate restaurant hours, diet, allergens, budget, and live prices, then generate a short-lived single-use confirmationId required by place_order.",
      inputSchema: {},
    },
    async () => {
      try {
        const preview = await previewOrder(user, session);
        return okResult(preview);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.registerTool(
    "place_order",
    {
      description:
        "Place an order using a valid single-use confirmationId from preview_order. Requires approveOverBudget=true if over budget, and confirmHighValue=true for orders above ₹2,000.",
      inputSchema: {
        confirmationId: z.string().min(1).describe("Confirmation ID returned by preview_order"),
        approveOverBudget: z
          .boolean()
          .optional()
          .describe("Must be true if total exceeds user budget and user approved it"),
        confirmHighValue: z
          .boolean()
          .optional()
          .describe("Must be true as a second separate confirmation when total > ₹2,000"),
      },
    },
    async (args) => {
      try {
        const order = await placeOrder(user, args, session);
        return okResult({ order });
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.registerTool(
    "track_order",
    {
      description: "Track an order's live status (PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED) and ETA.",
      inputSchema: {
        orderId: z.string().min(1).describe("Order ID (e.g. ORD-XXXXXXXX)"),
      },
    },
    async ({ orderId }) => {
      try {
        const order = await trackOrder(user, orderId);
        return okResult({ order });
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.registerTool(
    "cancel_order",
    {
      description: "Cancel an order owned by the current user if it has not yet gone out for delivery.",
      inputSchema: {
        orderId: z.string().min(1).describe("Order ID to cancel"),
      },
    },
    async ({ orderId }) => {
      try {
        const order = await cancelOrder(user, orderId);
        return okResult({ order });
      } catch (err) {
        return errResult(err);
      }
    }
  );

  return server;
}
