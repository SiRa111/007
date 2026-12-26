"use client";

import { useEffect, useState, use } from "react";
import { Navbar } from "@/components/Navbar";

interface GroupCartData {
  groupCart: { id: string; shareCode: string; restaurantId: string | null; status: string };
  participants: Array<{ id: string; name: string; diet: string; allergens: string[] }>;
  combinedConstraints: { strictestDiet: string; allergens: string[] };
  items: Array<{ participantName: string; dishId: string; dishName: string; price: number; quantity: number }>;
  totalAmount: number;
}

export default function GroupCartPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const [data, setData] = useState<GroupCartData | null>(null);
  const [name, setName] = useState("");
  const [diet, setDiet] = useState<"veg" | "jain" | "eggetarian" | "nonveg">("veg");
  const [allergensText, setAllergensText] = useState("");
  const [dishId, setDishId] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  async function load() {
    const res = await fetch(`/api/group-cart/${code}`);
    if (res.ok) {
      setData(await res.json());
    } else {
      setError("Group cart not found.");
    }
  }

  useEffect(() => {
    load();
  }, [code]);

  async function handleJoin(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMsg("");
    const allergens = allergensText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const res = await fetch(`/api/group-cart/${code}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        diet,
        allergens,
        dishId: dishId.trim() || undefined,
        quantity: Number(quantity),
      }),
    });
    const out = await res.json();
    if (!res.ok) {
      setError(out.error || "Could not add to group cart");
      return;
    }
    setMsg("Joined group cart!");
    setDishId("");
    await load();
  }

  return (
    <div className="min-h-screen bg-white">
      <Navbar />
      <main className="mx-auto max-w-3xl px-6 py-12">
        <p className="font-mono-label text-xs uppercase text-[#75758a]">SHARED GROUP CART · {code}</p>
        <h1 className="mt-2 font-display text-4xl text-[#17171c]">Group Order</h1>

        {error && (
          <div className="mt-4 rounded-[8px] bg-[#b30000]/10 px-4 py-3 text-sm text-[#b30000]">
            {error}
          </div>
        )}
        {msg && (
          <div className="mt-4 rounded-[8px] bg-[#edfce9] px-4 py-3 text-sm text-[#003c33]">
            {msg}
          </div>
        )}

        {data && (
          <div className="mt-8 space-y-6">
            <div className="rounded-[16px] bg-[#003c33] p-6 text-white">
              <p className="font-mono-label text-xs uppercase text-[#edfce9]">
                COMBINED SAFETY CONSTRAINTS
              </p>
              <p className="mt-2 text-sm">
                Strictest Diet: <strong>{data.combinedConstraints.strictestDiet}</strong> · Forbidden
                Allergens:{" "}
                <strong>{data.combinedConstraints.allergens.join(", ") || "none"}</strong>
              </p>
              <p className="mt-1 text-xs text-[#edfce9]/80">
                Participants: {data.participants.map((p) => `${p.name} (${p.diet})`).join(", ")}
              </p>
            </div>

            <form
              onSubmit={handleJoin}
              className="grid gap-4 rounded-[16px] border border-[#e5e7eb] p-6 sm:grid-cols-2"
            >
              <div>
                <label className="block text-sm font-medium">Your Name</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1 w-full rounded-[8px] border border-[#d9d9dd] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium">Your Diet</label>
                <select
                  value={diet}
                  onChange={(e) => setDiet(e.target.value as typeof diet)}
                  className="mt-1 w-full rounded-[8px] border border-[#d9d9dd] bg-white px-3 py-2 text-sm"
                >
                  <option value="veg">Vegetarian</option>
                  <option value="jain">Jain</option>
                  <option value="eggetarian">Eggetarian</option>
                  <option value="nonveg">Non-Vegetarian</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium">Allergens (comma-separated)</label>
                <input
                  value={allergensText}
                  onChange={(e) => setAllergensText(e.target.value)}
                  className="mt-1 w-full rounded-[8px] border border-[#d9d9dd] px-3 py-2 text-sm"
                  placeholder="peanut, dairy"
                />
              </div>
              <div>
                <label className="block text-sm font-medium">Dish ID (optional, e.g. D0001)</label>
                <input
                  value={dishId}
                  onChange={(e) => setDishId(e.target.value)}
                  className="mt-1 w-full rounded-[8px] border border-[#d9d9dd] px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <button type="submit" className="btn-primary">
                  Join &amp; Add to Group Cart
                </button>
              </div>
            </form>

            <div className="rounded-[16px] border border-[#e5e7eb] p-6">
              <h2 className="text-lg font-medium text-[#17171c]">
                Items ({data.items.length}) — Total ₹{data.totalAmount}
              </h2>
              {data.items.length === 0 ? (
                <p className="mt-2 text-sm text-[#616161]">No dishes added yet.</p>
              ) : (
                <ul className="mt-3 space-y-2 text-sm">
                  {data.items.map((i, idx) => (
                    <li key={idx} className="flex justify-between">
                      <span>
                        {i.quantity}× {i.dishName} <span className="text-[#75758a]">({i.participantName})</span>
                      </span>
                      <span>₹{i.price * i.quantity}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
