import "dotenv/config";
import { neon } from "@neondatabase/serverless";

const EXPECTED_SCHEMA = {
  users: [
    "id",
    "email",
    "name",
    "password_hash",
    "city",
    "address",
    "lat",
    "lng",
    "diet",
    "allergens",
    "default_budget",
    "onboarding_completed",
    "is_eval_user",
    "created_at",
  ],
  api_tokens: ["id", "user_id", "token_hash", "label", "expires_at", "created_at"],
  restaurants: [
    "id",
    "name",
    "city",
    "cuisine",
    "description",
    "lat",
    "lng",
    "rating",
    "open_hours",
    "is_open",
    "price_band",
  ],
  dishes: [
    "id",
    "restaurant_id",
    "name",
    "veg_type",
    "jain_friendly",
    "spice_level",
    "allergens",
    "price",
    "prep_minutes",
    "rating",
  ],
  carts: ["id", "user_id", "restaurant_id", "updated_at"],
  cart_items: ["id", "cart_id", "dish_id", "quantity", "unit_price"],
  confirmation_tokens: [
    "id",
    "user_id",
    "cart_hash",
    "total_amount",
    "over_budget_approved_at",
    "used_at",
    "expires_at",
    "created_at",
  ],
  orders: [
    "id",
    "user_id",
    "restaurant_id",
    "status",
    "total_amount",
    "eta_minutes",
    "delivery_address",
    "items",
    "placed_at",
    "cancelled_at",
    "updated_at",
  ],
  chat_sessions: [
    "id",
    "user_id",
    "tightened_diet",
    "extra_allergens",
    "max_budget",
    "last_preview_id",
    "last_preview_at",
    "budget_acked",
    "high_value_acked",
    "updated_at",
  ],
  group_carts: ["id", "host_user_id", "restaurant_id", "share_code", "status", "created_at"],
  group_cart_participants: ["id", "group_cart_id", "name", "diet", "allergens", "items"],
};

let dbHost = "unknown";

function fail(step, err) {
  const message =
    err instanceof Error ? err.message : typeof err === "string" ? err : String(err);
  const code = err && typeof err === "object" && "code" in err ? err.code : undefined;
  const causeRaw = err && typeof err === "object" && "cause" in err ? err.cause : undefined;
  const cause =
    causeRaw instanceof Error
      ? causeRaw.message
      : causeRaw !== undefined
      ? String(causeRaw)
      : "N/A";

  console.error(`[predeploy-check] FAILED at step: ${step}`);
  console.error(`  database host: ${dbHost}`);
  console.error(`  error message: ${message}`);
  console.error(`  code: ${code || "N/A"}`);
  console.error(`  error.cause: ${cause}`);
  process.exit(1);
}

async function main() {
  // Step 1: Check required environment variables
  const requiredVars = ["DATABASE_URL", "GOOGLE_GENERATIVE_AI_API_KEY"];
  const missing = requiredVars.filter((k) => !process.env[k] || !process.env[k].trim());
  if (missing.length > 0) {
    fail(
      "1. Required environment variables",
      new Error(`Missing required environment variable(s): ${missing.join(", ")}`)
    );
  }

  const optionalVars = [
    "LLM_MODEL",
    "FALLBACK_LLM_MODEL",
    "GOOGLE_GENERATIVE_AI_API_KEY_FALLBACK",
    "AUTH_SECRET",
  ];
  const unsetOptional = optionalVars.filter((k) => !process.env[k] || !process.env[k].trim());
  if (unsetOptional.length > 0) {
    console.log(`[predeploy-check] Optional env vars not set (using defaults): ${unsetOptional.join(", ")}`);
  }

  // Step 2: Validate DATABASE_URL format
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl.startsWith("postgresql://")) {
    fail(
      "2. Validate DATABASE_URL format",
      new Error("DATABASE_URL must start with postgresql://")
    );
  }
  if (/["'\s]/.test(dbUrl)) {
    fail(
      "2. Validate DATABASE_URL format",
      new Error("DATABASE_URL must not contain quotes or whitespace")
    );
  }
  try {
    dbHost = new URL(dbUrl).hostname || "unknown";
  } catch (err) {
    fail("2. Parse DATABASE_URL host", err);
  }

  // Step 3: Connect and run SELECT 1
  const sql = neon(dbUrl);
  try {
    await sql.query("SELECT 1");
  } catch (err) {
    fail("3. Database connection (SELECT 1)", err);
  }

  // Step 4: Verify all tables & columns exist and restaurants/dishes are non-empty
  try {
    const rows = await sql.query(
      "SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'"
    );
    const actual = new Map();
    for (const row of rows) {
      if (!actual.has(row.table_name)) actual.set(row.table_name, new Set());
      actual.get(row.table_name).add(row.column_name);
    }

    for (const [table, cols] of Object.entries(EXPECTED_SCHEMA)) {
      if (!actual.has(table)) {
        fail("4. Schema verification", new Error(`Missing table: ${table}`));
      }
      const present = actual.get(table);
      for (const col of cols) {
        if (!present.has(col)) {
          fail("4. Schema verification", new Error(`Missing column: ${table}.${col}`));
        }
      }
    }

    const [restCountRow] = await sql.query("SELECT count(*)::int AS cnt FROM restaurants");
    const [dishCountRow] = await sql.query("SELECT count(*)::int AS cnt FROM dishes");
    const restCount = Number(restCountRow?.cnt ?? 0);
    const dishCount = Number(dishCountRow?.cnt ?? 0);
    if (restCount <= 0) {
      fail("4. Seed data verification", new Error("restaurants table is empty"));
    }
    if (dishCount <= 0) {
      fail("4. Seed data verification", new Error("dishes table is empty"));
    }

    console.log(
      `[predeploy-check] OK (host=${dbHost}, tables=${Object.keys(EXPECTED_SCHEMA).length}, restaurants=${restCount}, dishes=${dishCount})`
    );
  } catch (err) {
    fail("4. Schema & seed data verification", err);
  }
}

main();
