import {
  pgTable,
  text,
  integer,
  boolean,
  doublePrecision,
  timestamp,
  uuid,
  jsonb,
} from "drizzle-orm/pg-core";

export type DietType = "veg" | "jain" | "eggetarian" | "nonveg";
export type VegType = "veg" | "egg" | "nonveg";
export type OrderStatus =
  | "PLACED"
  | "ACCEPTED"
  | "PREPARING"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "CANCELLED";

export interface OrderItemSnapshot {
  dishId: string;
  name: string;
  quantity: number;
  unitPrice: number;
}

export interface GroupParticipantItem {
  dishId: string;
  quantity: number;
}

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  city: text("city").notNull().default("Bengaluru"),
  address: text("address").notNull().default("City Centre"),
  lat: doublePrecision("lat").notNull().default(12.9716),
  lng: doublePrecision("lng").notNull().default(77.5946),
  diet: text("diet").$type<DietType>().notNull().default("veg"),
  allergens: jsonb("allergens").$type<string[]>().notNull().default([]),
  defaultBudget: integer("default_budget").notNull().default(500),
  onboardingCompleted: boolean("onboarding_completed").notNull().default(false),
  isEvalUser: boolean("is_eval_user").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const apiTokens = pgTable("api_tokens", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  label: text("label").notNull().default("default"),
  expiresAt: timestamp("expires_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const restaurants = pgTable("restaurants", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  city: text("city").notNull(),
  cuisine: text("cuisine").notNull(),
  description: text("description").notNull(),
  lat: doublePrecision("lat").notNull(),
  lng: doublePrecision("lng").notNull(),
  rating: doublePrecision("rating").notNull(),
  openHours: text("open_hours").notNull(),
  isOpen: boolean("is_open").notNull(),
  priceBand: integer("price_band").notNull(),
});

export const dishes = pgTable("dishes", {
  id: text("id").primaryKey(),
  restaurantId: text("restaurant_id")
    .notNull()
    .references(() => restaurants.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  vegType: text("veg_type").$type<VegType>().notNull(),
  jainFriendly: boolean("jain_friendly").notNull(),
  spiceLevel: integer("spice_level").notNull(),
  allergens: jsonb("allergens").$type<string[] | null>(),
  price: integer("price").notNull(),
  prepMinutes: integer("prep_minutes").notNull(),
  rating: doublePrecision("rating").notNull(),
});

export const carts = pgTable("carts", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  restaurantId: text("restaurant_id").references(() => restaurants.id, {
    onDelete: "set null",
  }),
  overBudgetApproved: boolean("over_budget_approved").notNull().default(false),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const cartItems = pgTable("cart_items", {
  id: uuid("id").defaultRandom().primaryKey(),
  cartId: uuid("cart_id")
    .notNull()
    .references(() => carts.id, { onDelete: "cascade" }),
  dishId: text("dish_id")
    .notNull()
    .references(() => dishes.id, { onDelete: "cascade" }),
  quantity: integer("quantity").notNull(),
  unitPrice: integer("unit_price").notNull(),
});

export const confirmationTokens = pgTable("confirmation_tokens", {
  id: text("id").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  cartHash: text("cart_hash").notNull(),
  totalAmount: integer("total_amount").notNull(),
  overBudgetApprovedAt: timestamp("over_budget_approved_at"),
  usedAt: timestamp("used_at"),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const orders = pgTable("orders", {
  id: text("id").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  restaurantId: text("restaurant_id")
    .notNull()
    .references(() => restaurants.id),
  status: text("status").$type<OrderStatus>().notNull(),
  totalAmount: integer("total_amount").notNull(),
  etaMinutes: integer("eta_minutes").notNull(),
  deliveryAddress: text("delivery_address").notNull(),
  items: jsonb("items").$type<OrderItemSnapshot[]>().notNull(),
  placedAt: timestamp("placed_at").defaultNow().notNull(),
  cancelledAt: timestamp("cancelled_at"),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const chatSessions = pgTable("chat_sessions", {
  id: text("id").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  tightenedDiet: text("tightened_diet").$type<DietType | null>(),
  extraAllergens: jsonb("extra_allergens").$type<string[]>().notNull().default([]),
  maxBudget: integer("max_budget"),
  lastPreviewId: text("last_preview_id"),
  lastPreviewAt: timestamp("last_preview_at"),
  budgetAcked: boolean("budget_acked").notNull().default(false),
  highValueAcked: boolean("high_value_acked").notNull().default(false),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const groupCarts = pgTable("group_carts", {
  id: text("id").primaryKey(),
  hostUserId: uuid("host_user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  restaurantId: text("restaurant_id").references(() => restaurants.id, {
    onDelete: "set null",
  }),
  shareCode: text("share_code").notNull().unique(),
  status: text("status").$type<"OPEN" | "LOCKED" | "ORDERED">().notNull().default("OPEN"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const groupCartParticipants = pgTable("group_cart_participants", {
  id: uuid("id").defaultRandom().primaryKey(),
  groupCartId: text("group_cart_id")
    .notNull()
    .references(() => groupCarts.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  diet: text("diet").$type<DietType>().notNull().default("veg"),
  allergens: jsonb("allergens").$type<string[]>().notNull().default([]),
  items: jsonb("items").$type<GroupParticipantItem[]>().notNull().default([]),
});
