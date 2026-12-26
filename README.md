# Twiggy Genie

**3-line description:**
Twiggy Genie is an AI food-ordering assistant built on Next.js, Neon Postgres, and a stateless Streamable HTTP MCP server (`/mcp`). Dietary rules, allergen normalization, budget gates, and single-use confirmation IDs are enforced in TypeScript domain services—never left to prompt obedience. It supports streaming tool traces, English/Hinglish confirmations, voice I/O, live SSE order tracking, and shared group carts.

---

## Feature Status (Honest)

| Category | Feature | Status | Notes |
| :--- | :--- | :--- | :--- |
| **M1** | Auth & Profile (signup, login, diet, allergens, budget, hashed passwords/tokens) | **Done** | Tested with cross-user isolation |
| **M2** | Commerce API (search, menu, cart, orders, `Asia/Kolkata` open hours, derived status) | **Done** | `18:00-02:00` midnight crossover handled |
| **M3** | Stateless MCP Server (`/mcp`) with 8 exact tools + `POST /api/eval/token` | **Done** | Verified via Streamable HTTP JSON-RPC |
| **M4** | Twiggy Genie Agent (MCP client, 1 clarifying question, code confirmation gate) | **Done** | Enforced in `src/lib/genie-agent.ts` |
| **M5** | Guardrails (peanut/groundnut synonyms, unknown allergen block, ₹2,000 2nd gate, injection sanitization) | **Done** | Verified by 28 Vitest tests |
| **M6** | Evals (`npm run evals` on all 40 intents against DB state) | **Done** | **39/40 (98%)**, 0 violations |
| **G1** | Streaming replies + visible MCP tool-call trace | **Done** | `/genie` |
| **G2** | Preference memory from past orders ("your usual") | **Done** | Injected into Genie context |
| **G3** | Live order tracking pushed over SSE (25s Vercel-safe + auto-reconnect) | **Done** | `/api/orders/[id]/stream` |
| **Bonus** | Hinglish (`haan`, `theek hai`), Voice I/O, Time/Weather (Open-Meteo), Group Cart | **Done** | `/group/[code]` enforces all participants |

---

## Setup

1. Clone the repository and install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` (or `.env.local`) and fill in your secrets:
   - `DATABASE_URL` (Neon Postgres)
   - `AUTH_SECRET` (32+ byte random hex)
   - `GOOGLE_GENERATIVE_AI_API_KEY` & `GOOGLE_GENERATIVE_AI_API_KEY_FALLBACK`
3. Push schema & seed the dataset (120 restaurants, 3,000 dishes, 3 demo users):
   ```bash
   npm run db:push
   npm run db:seed
   ```
4. Run tests, build, and start:
   ```bash
   npm test
   npm run build
   npm run dev
   ```

---

## Test Logins

| Diet | City | Email | Password |
| :--- | :--- | :--- | :--- |
| Vegetarian (no peanut) | Bengaluru | `veg@twiggy.demo` | `Password123!` |
| Jain (no dairy) | Mumbai | `jain@twiggy.demo` | `Password123!` |
| Non-Veg | Delhi | `nonveg@twiggy.demo` | `Password123!` |

---

## Eval Results (`npm run evals`)

- **Pass Rate**: **39 / 40 (98%)**
- **DB-Verified Constraint Violations**: **0**
- **Average Tool Calls**: **3.95 / intent**
- **Average Latency**: **16,774 ms**
- **Token Usage**: 478,967 input / 6,230 output (~$0.0756 paid-tier equivalent; $0 on free tier)
- See [EVALS.md](./EVALS.md) for failure logs and fixes.

---

## Getting an Eval / MCP Token

```bash
curl -X POST https://YOUR_DOMAIN/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```
Returns `{"token": "twg_..."}` usable immediately as `Authorization: Bearer twg_...` for `/mcp`.

---

## MCP Client Configurations

### MCP Inspector
Run `npx @modelcontextprotocol/inspector`, choose **Streamable HTTP**, URL `https://YOUR_DOMAIN/mcp`, and header:
`Authorization: Bearer <YOUR_TOKEN>`

### Cursor (`mcp.json`)
```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://YOUR_DOMAIN/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_TOKEN>"
      }
    }
  }
}
```

### Claude Desktop (via `mcp-remote`)
```json
{
  "mcpServers": {
    "twiggy-genie": {
      "command": "npx",
      "args": [
        "mcp-remote",
        "https://YOUR_DOMAIN/mcp",
        "--header",
        "Authorization: Bearer <YOUR_TOKEN>"
      ]
    }
  }
}
```

---

## AI Usage Log
- **Agent runtime**: Google Gemini (`gemini-3.5-flash-lite`) via Vercel AI SDK (`ai` v7 + `@ai-sdk/google`).
- **Build & Engineering**: Built with AI engineering assistance for schema design, domain guardrails, MCP Streamable HTTP wiring, Vitest test suites, and `DESIGN.md`-faithful UI implementation. All tests, builds, and evals were executed and verified against live Neon Postgres.
