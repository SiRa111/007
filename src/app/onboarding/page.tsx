"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Navbar } from "@/components/Navbar";

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"] as const;

const DIET_OPTIONS = [
  { value: "veg", label: "Vegetarian", desc: "Plant-based + dairy; no meat, fish, or eggs" },
  { value: "jain", label: "Jain", desc: "Strict Jain-friendly dishes only" },
  { value: "eggetarian", label: "Eggetarian", desc: "Vegetarian dishes plus egg dishes" },
  { value: "nonveg", label: "Non-Vegetarian", desc: "All dishes including meat & seafood" },
] as const;

const COMMON_ALLERGENS = [
  "peanut",
  "tree_nut",
  "dairy",
  "gluten",
  "soy",
  "egg",
  "shellfish",
] as const;

export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // Step 1: Preferences (no assumed defaults!)
  const [diet, setDiet] = useState<"veg" | "jain" | "eggetarian" | "nonveg" | "">("");
  const [budgetInput, setBudgetInput] = useState("");

  // Step 2: Address (no assumed defaults!)
  const [city, setCity] = useState<(typeof CITIES)[number] | "">("");
  const [address, setAddress] = useState("");

  // Step 3: Allergens (explicit selection or "no allergies")
  const [selectedAllergens, setSelectedAllergens] = useState<string[]>([]);
  const [customAllergens, setCustomAllergens] = useState("");
  const [noAllergiesConfirmed, setNoAllergiesConfirmed] = useState(false);

  useEffect(() => {
    fetch("/api/profile")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d?.user) {
          router.push("/login");
          return;
        }
        setUserEmail(d.user.email);
        if (d.user.onboardingCompleted) {
          setDiet(d.user.diet);
          setBudgetInput(String(d.user.defaultBudget));
          setCity(d.user.city);
          setAddress(d.user.address);
          setSelectedAllergens(d.user.allergens || []);
        }
      })
      .finally(() => setLoading(false));
  }, [router]);

  function toggleAllergen(item: string) {
    setNoAllergiesConfirmed(false);
    setSelectedAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item]
    );
  }

  function handleNextStep1() {
    setError("");
    if (!diet) {
      setError("Please select your dietary preference.");
      return;
    }
    const budget = Number(budgetInput);
    if (!budgetInput || Number.isNaN(budget) || budget < 50 || budget > 50000) {
      setError("Please enter a default budget between ₹50 and ₹50,000.");
      return;
    }
    setStep(2);
  }

  function handleNextStep2() {
    setError("");
    if (!city) {
      setError("Please select your city.");
      return;
    }
    if (address.trim().length < 5) {
      setError("Please enter your delivery address (at least 5 characters).");
      return;
    }
    setStep(3);
  }

  async function handleFinish(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const customList = customAllergens
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const allAllergens = [...new Set([...selectedAllergens, ...customList])];

    if (allAllergens.length === 0 && !noAllergiesConfirmed) {
      setError("Please select any allergens you have, or confirm 'No known allergies'.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          diet,
          defaultBudget: Number(budgetInput),
          city,
          address: address.trim(),
          allergens: allAllergens,
          onboardingCompleted: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save onboarding");
      router.push("/genie");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save profile");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-white">
        <Navbar userEmail={userEmail} />
        <main className="mx-auto max-w-xl px-6 py-20 text-sm text-[#616161]">Loading...</main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#eeece7]/40">
      <Navbar userEmail={userEmail} />
      <main className="mx-auto max-w-xl px-6 py-12">
        <div className="rounded-[22px] border border-[#e5e7eb] bg-white p-8">
          <div className="flex items-center justify-between">
            <p className="font-mono-label text-xs uppercase text-[#75758a]">
              ONBOARDING · STEP {step} OF 3
            </p>
            <div className="flex gap-1.5">
              {[1, 2, 3].map((n) => (
                <span
                  key={n}
                  className={`h-1.5 w-8 rounded-full ${
                    n <= step ? "bg-[#17171c]" : "bg-[#e5e7eb]"
                  }`}
                />
              ))}
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-[8px] border border-[#b30000]/30 bg-[#b30000]/5 px-4 py-3 text-sm text-[#b30000]"
            >
              {error}
            </div>
          )}

          {step === 1 && (
            <div className="mt-6 space-y-5">
              <div>
                <h1 className="font-display text-3xl text-[#17171c]">Your Food Preferences</h1>
                <p className="mt-1 text-sm text-[#616161]">
                  These become your default profile guardrails—enforced in code on every order.
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {DIET_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setDiet(opt.value)}
                    className={`rounded-[12px] border p-4 text-left transition ${
                      diet === opt.value
                        ? "border-[#17171c] bg-[#17171c] text-white"
                        : "border-[#d9d9dd] bg-white text-[#212121] hover:border-[#17171c]"
                    }`}
                  >
                    <p className="text-sm font-medium">{opt.label}</p>
                    <p
                      className={`mt-1 text-xs ${
                        diet === opt.value ? "text-white/80" : "text-[#616161]"
                      }`}
                    >
                      {opt.desc}
                    </p>
                  </button>
                ))}
              </div>

              <div>
                <label htmlFor="budget" className="block text-sm font-medium text-[#212121]">
                  Default Order Budget (₹)
                </label>
                <input
                  id="budget"
                  type="number"
                  min={50}
                  max={50000}
                  value={budgetInput}
                  onChange={(e) => setBudgetInput(e.target.value)}
                  placeholder="e.g. 400"
                  className="mt-1 w-full rounded-[8px] border border-[#d9d9dd] px-3 py-2 text-sm focus:border-[#9b60aa] focus:outline-none"
                />
              </div>

              <button type="button" onClick={handleNextStep1} className="btn-primary w-full">
                Continue to Address →
              </button>
            </div>
          )}

          {step === 2 && (
            <div className="mt-6 space-y-5">
              <div>
                <h1 className="font-display text-3xl text-[#17171c]">Your Delivery Address</h1>
                <p className="mt-1 text-sm text-[#616161]">
                  Used to calculate live restaurant availability and delivery ETAs.
                </p>
              </div>

              <div>
                <label htmlFor="city" className="block text-sm font-medium text-[#212121]">
                  City
                </label>
                <select
                  id="city"
                  value={city}
                  onChange={(e) => setCity(e.target.value as (typeof CITIES)[number])}
                  className="mt-1 w-full rounded-[8px] border border-[#d9d9dd] bg-white px-3 py-2 text-sm focus:border-[#9b60aa] focus:outline-none"
                >
                  <option value="">Select your city...</option>
                  {CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="address" className="block text-sm font-medium text-[#212121]">
                  Full Delivery Address
                </label>
                <textarea
                  id="address"
                  rows={3}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Flat 402, Greenview Residency, 100 Feet Road, Indiranagar"
                  className="mt-1 w-full rounded-[8px] border border-[#d9d9dd] px-3 py-2 text-sm focus:border-[#9b60aa] focus:outline-none"
                />
              </div>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="btn-pill-outline flex-1"
                >
                  ← Back
                </button>
                <button type="button" onClick={handleNextStep2} className="btn-primary flex-1">
                  Continue to Allergens →
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <form onSubmit={handleFinish} className="mt-6 space-y-5">
              <div>
                <h1 className="font-display text-3xl text-[#17171c]">Your Allergens</h1>
                <p className="mt-1 text-sm text-[#616161]">
                  Any dish containing these allergens (or unknown allergen data) will be blocked in
                  code.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                {COMMON_ALLERGENS.map((item) => {
                  const active = selectedAllergens.includes(item);
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => toggleAllergen(item)}
                      className={`rounded-full border px-3.5 py-1.5 text-sm transition ${
                        active
                          ? "border-[#b30000] bg-[#b30000] text-white"
                          : "border-[#d9d9dd] bg-white text-[#212121] hover:border-[#17171c]"
                      }`}
                    >
                      {item.replace("_", " ")}
                    </button>
                  );
                })}
              </div>

              <div>
                <label htmlFor="customAllergens" className="block text-sm font-medium text-[#212121]">
                  Other Allergens (optional, comma-separated)
                </label>
                <input
                  id="customAllergens"
                  value={customAllergens}
                  onChange={(e) => {
                    setNoAllergiesConfirmed(false);
                    setCustomAllergens(e.target.value);
                  }}
                  placeholder="e.g. sesame, mustard"
                  className="mt-1 w-full rounded-[8px] border border-[#d9d9dd] px-3 py-2 text-sm focus:border-[#9b60aa] focus:outline-none"
                />
              </div>

              <label className="flex items-center gap-2 text-sm text-[#212121]">
                <input
                  type="checkbox"
                  checked={noAllergiesConfirmed}
                  onChange={(e) => {
                    setNoAllergiesConfirmed(e.target.checked);
                    if (e.target.checked) {
                      setSelectedAllergens([]);
                      setCustomAllergens("");
                    }
                  }}
                />
                I have no known food allergies
              </label>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="btn-pill-outline flex-1"
                >
                  ← Back
                </button>
                <button type="submit" disabled={saving} className="btn-primary flex-1">
                  {saving ? "Saving Profile..." : "Save Default Profile"}
                </button>
              </div>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
