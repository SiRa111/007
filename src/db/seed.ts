import "dotenv/config";
import fs from "fs";
import path from "path";
import bcrypt from "bcryptjs";
import { db } from "./index";
import { restaurants, dishes, users } from "./schema";
import { eq } from "drizzle-orm";

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export const CITY_CENTERS: Record<string, { lat: number; lng: number; address: string }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946, address: "MG Road, Bengaluru" },
  Mumbai: { lat: 19.076, lng: 72.8777, address: "Bandra West, Mumbai" },
  Delhi: { lat: 28.6139, lng: 77.209, address: "Connaught Place, New Delhi" },
  Hyderabad: { lat: 17.385, lng: 78.4867, address: "Banjara Hills, Hyderabad" },
  Chennai: { lat: 13.0827, lng: 80.2707, address: "T Nagar, Chennai" },
  Pune: { lat: 18.5204, lng: 73.8567, address: "Koregaon Park, Pune" },
};

async function seed() {
  const dataDir = path.resolve(process.cwd(), "twiggy_genie_v1");
  const rawRestaurants: RawRestaurant[] = JSON.parse(
    fs.readFileSync(path.join(dataDir, "restaurants.json"), "utf8")
  );
  const rawDishes: RawDish[] = JSON.parse(
    fs.readFileSync(path.join(dataDir, "dishes.json"), "utf8")
  );

  console.log(`Seeding ${rawRestaurants.length} restaurants...`);
  for (let i = 0; i < rawRestaurants.length; i += 40) {
    const chunk = rawRestaurants.slice(i, i + 40).map((r) => ({
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      description: r.description,
      lat: r.lat,
      lng: r.lng,
      rating: r.rating,
      openHours: r.open_hours,
      isOpen: r.is_open,
      priceBand: r.price_band,
    }));
    await db
      .insert(restaurants)
      .values(chunk)
      .onConflictDoUpdate({
        target: restaurants.id,
        set: {
          name: restaurants.name,
          city: restaurants.city,
          cuisine: restaurants.cuisine,
          description: restaurants.description,
          lat: restaurants.lat,
          lng: restaurants.lng,
          rating: restaurants.rating,
          openHours: restaurants.openHours,
          isOpen: restaurants.isOpen,
          priceBand: restaurants.priceBand,
        },
      });
  }

  console.log(`Seeding ${rawDishes.length} dishes...`);
  for (let i = 0; i < rawDishes.length; i += 200) {
    const chunk = rawDishes.slice(i, i + 200).map((d) => ({
      id: d.id,
      restaurantId: d.restaurant_id,
      name: d.name,
      vegType: d.veg_type,
      jainFriendly: d.jain_friendly,
      spiceLevel: d.spice_level,
      allergens: d.allergens,
      price: d.price,
      prepMinutes: d.prep_minutes,
      rating: d.rating,
    }));
    await db
      .insert(dishes)
      .values(chunk)
      .onConflictDoUpdate({
        target: dishes.id,
        set: {
          restaurantId: dishes.restaurantId,
          name: dishes.name,
          vegType: dishes.vegType,
          jainFriendly: dishes.jainFriendly,
          spiceLevel: dishes.spiceLevel,
          allergens: dishes.allergens,
          price: dishes.price,
          prepMinutes: dishes.prepMinutes,
          rating: dishes.rating,
        },
      });
  }

  // Seed demo users for testing
  const demoUsers = [
    {
      email: "veg@twiggy.demo",
      name: "Aarav Veg",
      password: "Password123!",
      city: "Bengaluru",
      diet: "veg" as const,
      allergens: ["peanut"],
      defaultBudget: 500,
    },
    {
      email: "jain@twiggy.demo",
      name: "Meera Jain",
      password: "Password123!",
      city: "Mumbai",
      diet: "jain" as const,
      allergens: ["dairy"],
      defaultBudget: 600,
    },
    {
      email: "nonveg@twiggy.demo",
      name: "Rohan Foodie",
      password: "Password123!",
      city: "Delhi",
      diet: "nonveg" as const,
      allergens: [],
      defaultBudget: 1200,
    },
  ];

  for (const u of demoUsers) {
    const existing = await db.select().from(users).where(eq(users.email, u.email));
    if (existing.length === 0) {
      const center = CITY_CENTERS[u.city];
      const passwordHash = await bcrypt.hash(u.password, 10);
      await db.insert(users).values({
        email: u.email,
        name: u.name,
        passwordHash,
        city: u.city,
        address: center.address,
        lat: center.lat,
        lng: center.lng,
        diet: u.diet,
        allergens: u.allergens,
        defaultBudget: u.defaultBudget,
        onboardingCompleted: true,
        isEvalUser: false,
      });
    }
  }

  console.log("Seed complete.");
}

seed()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  });
