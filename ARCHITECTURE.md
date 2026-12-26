# Twiggy Genie — Architecture

## System Overview

Twiggy Genie is a single-deployment Next.js (App Router) application backed by Neon Postgres and Drizzle ORM. All business logic and safety guardrails live in a shared domain services layer (`src/services/commerce.ts`), which is consumed by both the REST Commerce API (`/api/*`) and the stateless Streamable HTTP MCP server (`/mcp`).

```mermaid
flowchart LR
  User["Web User / Voice / Hinglish"] --> UI["Next.js App Router UI (/genie, /orders, /profile)"]
  UI --> ChatAPI["/api/chat (Vercel AI SDK + Code Confirmation Gate)"]
  ChatAPI -->|"MCP Client (Bearer Token + Session ID)"| MCP["/mcp (Stateless Streamable HTTP MCP Server)"]
  ExtMCP["External MCP Clients (Inspector, Cursor, Claude)"] -->|"Authorization: Bearer <token>"| MCP
  UI --> RestAPI["/api/restaurants, /api/cart, /api/orders, /api/group-cart"]
  MCP --> Domain["Domain Services (src/services/commerce.ts)"]
  RestAPI --> Domain
  Domain --> Guardrails["Code Guardrails (src/lib/guardrails.ts, src/lib/geo.ts)"]
  Domain --> DB[("Neon Postgres + Drizzle ORM")]
  ChatAPI --> Weather["Open-Meteo Weather API"]
```

## Data Model (Neon Postgres + Drizzle)

- `users`: profile, city, address, `lat`/`lng`, `diet` (`veg | jain | eggetarian | nonveg`), `allergens` (jsonb), `defaultBudget`, `passwordHash`, `isEvalUser`.
- `api_tokens`: SHA-256 hashed bearer tokens bound to `userId` with optional expiry.
- `restaurants`: 120 restaurants (`R001`–`R120`), `city`, `cuisine`, `description`, `lat`/`lng`, `openHours`, `isOpen`, `rating`, `priceBand`.
- `dishes`: 3,000 dishes (`D0001`–`D3000`), `vegType` (`veg | egg | nonveg`), `jainFriendly`, `spiceLevel`, `allergens` (nullable jsonb — null/unknown triggers block), `price`, `prepMinutes`.
- `carts` & `cart_items`: single-restaurant per-user cart.
- `confirmation_tokens`: random `conf_...` IDs, 10-minute TTL, bound to `userId`, `cartHash` (SHA-256 of sorted items & prices), and `totalAmount`. Consumed atomically via `UPDATE ... WHERE used_at IS NULL AND expires_at > NOW()`.
- `orders`: immutable item snapshot, `totalAmount`, `etaMinutes`, `status`, `placedAt`. Status transitions (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`) are derived from elapsed time and persisted on read.
- `chat_sessions`: server-side tightened constraints (`tightenedDiet`, `extraAllergens`, `maxBudget`) and confirmation gate state (`lastPreviewId`, `budgetAcked`, `highValueAcked`).
- `group_carts` & `group_cart_participants`: shared-link group ordering enforcing the strictest diet and union of all participants' allergens.

## Key Trade-offs

1. **Stateless MCP (`/mcp`) vs. Stateful Sessions**: Using `WebStandardStreamableHTTPServerTransport` with `sessionIdGenerator: undefined` makes `/mcp` 100% compatible with Vercel serverless functions without sticky sessions or Redis.
2. **Derived Order Lifecycle vs. Background Workers**: Serverless functions have no long-lived cron worker, so `trackOrder` computes the current stage from `placedAt` and `etaMinutes` and persists transitions on read; `/api/orders/[id]/stream` streams updates over SSE for up to 25 seconds per connection so Hobby function limits are never exceeded, while `EventSource` auto-reconnects.
3. **Code-Enforced Confirmation Gate vs. Prompt-Only Rules**: `place_order` is blocked in `src/lib/genie-agent.ts` unless `preview_order` ran and the user's *subsequent* message is an explicit confirmation (English or Hinglish). Over MCP directly, `place_order` still requires a valid single-use `confirmationId` and explicit `confirmHighValue: true` (> ₹2,000) / `approveOverBudget: true` flags, though an external MCP server cannot cryptographically prove an external client actually prompted its end user.
4. **In-Memory Eval Rate Limiter**: `/api/eval/token` uses a per-instance sliding window (150 req/min/IP) for zero-latency automated testing without external Redis overhead.
