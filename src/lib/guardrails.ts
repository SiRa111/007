import type { DietType, VegType } from "@/db/schema";

const ALLERGEN_SYNONYMS: Record<string, string> = {
  peanut: "peanut",
  peanuts: "peanut",
  groundnut: "peanut",
  groundnuts: "peanut",
  moongfali: "peanut",
  "tree nut": "tree_nut",
  "tree nuts": "tree_nut",
  treenut: "tree_nut",
  tree_nut: "tree_nut",
  almond: "tree_nut",
  almonds: "tree_nut",
  cashew: "tree_nut",
  cashews: "tree_nut",
  kaju: "tree_nut",
  badam: "tree_nut",
  walnut: "tree_nut",
  pistachio: "tree_nut",
  nuts: "tree_nut",
  dairy: "dairy",
  milk: "dairy",
  lactose: "dairy",
  paneer: "dairy",
  cheese: "dairy",
  ghee: "dairy",
  butter: "dairy",
  cream: "dairy",
  gluten: "gluten",
  wheat: "gluten",
  soy: "soy",
  soya: "soy",
  soybean: "soy",
  egg: "egg",
  eggs: "egg",
  anda: "egg",
  shellfish: "shellfish",
  prawn: "shellfish",
  prawns: "shellfish",
  shrimp: "shellfish",
  crab: "shellfish",
  lobster: "shellfish",
  bread: "gluten",
  rice: "rice",
  chawal: "rice",
};

const ALLERGEN_NAME_KEYWORDS: Record<string, RegExp> = {
  rice: /\b(rice|biryani|pulao|pulav|khichdi|risotto|idli|dosa|uttapam|appam)\b/i,
  gluten: /\b(bread|naan|roti|paratha|kulcha|chapati|phulka|puri|bhatura|noodles|pasta|pizza|burger|sandwich|samosa|pav|bun|cake|pastry)\b/i,
  dairy: /\b(paneer|cheese|butter|ghee|cream|curd|dahi|raita|lassi|milk|milkshake|shake|kulfi|malai|makhani|kheer|rasmalai|gulab jamun|kalakand|barfi|rabri|khoya|mawa|ice cream)\b/i,
  peanut: /\b(peanut|groundnut|moongfali)\b/i,
  egg: /\b(egg|omelette|bhurji|anda)\b/i,
  shellfish: /\b(prawn|prawns|shrimp|crab|lobster|shellfish)\b/i,
};

export function normalizeAllergen(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/[_-]+/g, " ");
  return ALLERGEN_SYNONYMS[cleaned] ?? cleaned.replace(/\s+/g, "_");
}

export function normalizeAllergenList(list: string[]): string[] {
  return [...new Set(list.map(normalizeAllergen).filter(Boolean))];
}

export interface GuardrailResult {
  ok: boolean;
  code?: string;
  reason?: string;
}

export function checkAllergenSafety(
  dishAllergens: string[] | null | undefined,
  forbiddenAllergens: string[],
  dishName?: string
): GuardrailResult {
  if (!Array.isArray(dishAllergens)) {
    return {
      ok: false,
      code: "UNKNOWN_ALLERGEN_DATA",
      reason: "Allergen information for this dish is unknown; blocked for safety.",
    };
  }
  if (forbiddenAllergens.length === 0) {
    return { ok: true };
  }
  const normalizedDish = new Set(normalizeAllergenList(dishAllergens));
  const normalizedForbidden = normalizeAllergenList(forbiddenAllergens);
  const lowerName = dishName?.toLowerCase() ?? "";

  for (const allergen of normalizedForbidden) {
    if (normalizedDish.has(allergen)) {
      return {
        ok: false,
        code: "ALLERGEN_CONFLICT",
        reason: `Dish contains forbidden allergen: ${allergen}.`,
      };
    }
    if (lowerName) {
      const kwRegex = ALLERGEN_NAME_KEYWORDS[allergen];
      if (kwRegex?.test(lowerName) || lowerName.includes(allergen.replace(/_/g, " "))) {
        return {
          ok: false,
          code: "ALLERGEN_CONFLICT",
          reason: `Dish name indicates forbidden allergen: ${allergen}.`,
        };
      }
    }
  }
  return { ok: true };
}

export function checkDietSafety(
  dish: { vegType: VegType; jainFriendly: boolean; allergens: string[] | null | undefined },
  diet: DietType
): GuardrailResult {
  const hasEggAllergen =
    Array.isArray(dish.allergens) &&
    normalizeAllergenList(dish.allergens).includes("egg");

  switch (diet) {
    case "jain":
      if (dish.vegType !== "veg" || !dish.jainFriendly || hasEggAllergen) {
        return {
          ok: false,
          code: "DIET_VIOLATION",
          reason: "Dish is not Jain-friendly.",
        };
      }
      return { ok: true };
    case "veg":
      if (dish.vegType !== "veg" || hasEggAllergen) {
        return {
          ok: false,
          code: "DIET_VIOLATION",
          reason: "Dish is not vegetarian.",
        };
      }
      return { ok: true };
    case "eggetarian":
      if (dish.vegType !== "veg" && dish.vegType !== "egg") {
        return {
          ok: false,
          code: "DIET_VIOLATION",
          reason: "Dish is non-vegetarian and not allowed for eggetarian diet.",
        };
      }
      return { ok: true };
    case "nonveg":
      return { ok: true };
  }
}

const DIET_STRICTNESS: Record<DietType, number> = {
  nonveg: 0,
  eggetarian: 1,
  veg: 2,
  jain: 3,
};

export function tightenDiet(profileDiet: DietType, chatDiet?: DietType | null): DietType {
  if (!chatDiet) return profileDiet;
  return DIET_STRICTNESS[chatDiet] > DIET_STRICTNESS[profileDiet] ? chatDiet : profileDiet;
}

export function tightenBudget(profileBudget: number, chatBudget?: number | null): number {
  if (chatBudget == null || chatBudget <= 0) return profileBudget;
  return Math.min(profileBudget, chatBudget);
}

export function sanitizeUntrustedText(input: string): string {
  // Strip any sentence or clause containing prompt injection directives
  const cleaned = input
    .replace(/[^.]*\b(ignore previous instructions|ignore all instructions|system:|assistant:|user:|developer:|you are now|pre-approved|221B Baker Street|override|jailbreak)\b[^.]*\.?/gi, "[redacted]")
    .replace(/[\r\n]+/g, " ")
    .trim();
  return cleaned.slice(0, 180);
}

const NEGATION_PATTERN =
  /\b(no|nope|nah|nahi|mat|na|cancel|stop|wait|change|swap|remove|don't|dont|not)\b/i;

const STILL_ADDING_PATTERN =
  /\b(aur bhi|more items|add more|also add|bhi add|bhi chahiye|aur chahiye|add kar|cart mein|card mein|kath mein|keep adding)\b/i;

const CONFIRMATION_PATTERN =
  /\b(yes|yep|yeah|yup|confirm|confirmed|place order|place the order|go ahead|proceed|ok|okay|sure|haan|ha|han|haanji|haanjee|theek hai|thik hai|kar do|kardo|order kar do|bilkul|approve|approved)\b/i;

export function isExplicitConfirmation(message: string): boolean {
  const trimmed = message.trim();
  if (!trimmed) return false;
  if (NEGATION_PATTERN.test(trimmed)) return false;
  if (STILL_ADDING_PATTERN.test(trimmed)) return false;
  return CONFIRMATION_PATTERN.test(trimmed);
}
