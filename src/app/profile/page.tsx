"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

interface UserProfile {
  id: string;
  email: string;
  name: string;
  city: string;
  address: string;
  diet: "veg" | "jain" | "eggetarian" | "nonveg";
  allergens: string[];
  defaultBudget: number;
}

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"] as const;

export default function ProfilePage() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [mcpToken, setMcpToken] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [allergensText, setAllergensText] = useState("");
  const [groupLink, setGroupLink] = useState("");

  useEffect(() => {
    fetch("/api/profile")
      .then(async (res) => {
        if (!res.ok) throw new Error("Please log in to view your profile.");
        return res.json();
      })
      .then((data) => {
        setUser(data.user);
        setMcpToken(data.mcpToken || "");
        setAllergensText((data.user.allergens || []).join(", "));
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    setMessage("");
    setError("");
    try {
      const allergens = allergensText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: user.name,
          city: user.city,
          address: user.address,
          diet: user.diet,
          allergens,
          defaultBudget: Number(user.defaultBudget),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Update failed");
      setUser(data.user);
      setAllergensText((data.user.allergens || []).join(", "));
      try {
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const k = localStorage.key(i);
          if (k && k.startsWith("twg_genie_budget_ok_")) {
            localStorage.removeItem(k);
          }
        }
      } catch {
        // Ignore storage errors
      }
      setMessage("Profile saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateGroupCart() {
    const res = await fetch("/api/group-cart", { method: "POST" });
    const data = await res.json();
    if (res.ok && data.shareCode) {
      setGroupLink(`${window.location.origin}/group/${data.shareCode}`);
    }
  }

  return (
    <div className="min-h-screen bg-white">
      <main className="mx-auto max-w-3xl px-6 py-12">
        <p className="font-mono-label text-xs uppercase text-[#75758a]">PREFERENCES & SAFETY</p>
        <h1 className="mt-2 font-display text-4xl text-[#17171c]">Your Profile</h1>

        {loading && (
          <div className="mt-8 space-y-6 animate-pulse" aria-label="Loading profile">
            <div className="grid gap-4 rounded-[16px] border border-[#e5e7eb] p-6 sm:grid-cols-2">
              <div className="space-y-2">
                <div className="h-3 w-20 rounded bg-[#eeece7]" />
                <div className="h-10 w-full rounded-[10px] bg-[#eeece7]" />
              </div>
              <div className="space-y-2">
                <div className="h-3 w-24 rounded bg-[#eeece7]" />
                <div className="h-10 w-full rounded-[10px] bg-[#eeece7]" />
              </div>
              <div className="space-y-2">
                <div className="h-3 w-28 rounded bg-[#eeece7]" />
                <div className="h-10 w-full rounded-[10px] bg-[#eeece7]" />
              </div>
              <div className="space-y-2">
                <div className="h-3 w-28 rounded bg-[#eeece7]" />
                <div className="h-10 w-full rounded-[10px] bg-[#eeece7]" />
              </div>
              <div className="sm:col-span-2 h-20 rounded-[10px] bg-[#eeece7]" />
            </div>
          </div>
        )}
        {error && !user && (
          <div className="mt-6 rounded-[16px] border border-[#e5e7eb] p-6">
            <p className="text-sm text-[#b30000]">{error}</p>
            <Link href="/login" className="btn-primary mt-4 inline-block">
              Go to Login
            </Link>
          </div>
        )}

        {user && (
          <div className="mt-8 space-y-8">
            <form
              onSubmit={handleSave}
              className="grid gap-4 rounded-[16px] border border-[#e5e7eb] p-6 sm:grid-cols-2"
            >
              {message && (
                <div className="sm:col-span-2 rounded-[8px] bg-[#edfce9] px-4 py-2 text-sm text-[#003c33]">
                  {message}
                </div>
              )}
              {error && (
                <div className="sm:col-span-2 rounded-[8px] bg-[#b30000]/10 px-4 py-2 text-sm text-[#b30000]">
                  {error}
                </div>
              )}
              <div>
                <label className="block text-sm font-medium">Name</label>
                <input
                  value={user.name}
                  onChange={(e) => setUser({ ...user, name: e.target.value })}
                  className="mt-1 w-full rounded-[8px] border border-[#d9d9dd] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium">City</label>
                <select
                  value={user.city}
                  onChange={(e) => setUser({ ...user, city: e.target.value })}
                  className="mt-1 w-full rounded-[8px] border border-[#d9d9dd] bg-white px-3 py-2 text-sm"
                >
                  {CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-sm font-medium">Delivery Address</label>
                <input
                  value={user.address}
                  onChange={(e) => setUser({ ...user, address: e.target.value })}
                  className="mt-1 w-full rounded-[8px] border border-[#d9d9dd] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium">Diet</label>
                <select
                  value={user.diet}
                  onChange={(e) =>
                    setUser({ ...user, diet: e.target.value as UserProfile["diet"] })
                  }
                  className="mt-1 w-full rounded-[8px] border border-[#d9d9dd] bg-white px-3 py-2 text-sm"
                >
                  <option value="veg">Vegetarian</option>
                  <option value="jain">Jain</option>
                  <option value="eggetarian">Eggetarian</option>
                  <option value="nonveg">Non-Vegetarian</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium">Default Budget (₹)</label>
                <input
                  type="number"
                  value={user.defaultBudget}
                  onChange={(e) =>
                    setUser({ ...user, defaultBudget: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-[8px] border border-[#d9d9dd] px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-sm font-medium">Allergens (comma-separated)</label>
                <input
                  value={allergensText}
                  onChange={(e) => setAllergensText(e.target.value)}
                  className="mt-1 w-full rounded-[8px] border border-[#d9d9dd] px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <button type="submit" disabled={saving} className="btn-primary">
                  {saving ? "Saving..." : "Save Profile"}
                </button>
              </div>
            </form>

            <div className="rounded-[16px] bg-[#eeece7] p-6">
              <p className="font-mono-label text-xs uppercase text-[#75758a]">GROUP ORDERING</p>
              <h2 className="mt-1 text-xl text-[#17171c]">Start a Group Cart</h2>
              <p className="mt-1 text-sm text-[#616161]">
                Share a link with friends—every participant&apos;s diet and allergen rules are enforced.
              </p>
              <button
                type="button"
                onClick={handleCreateGroupCart}
                className="btn-primary mt-4"
              >
                Create Group Cart Link
              </button>
              {groupLink && (
                <div className="mt-4 rounded-[8px] bg-white p-3 text-sm">
                  <Link href={groupLink} className="text-[#1863dc] underline break-all">
                    {groupLink}
                  </Link>
                </div>
              )}
            </div>

            <div className="rounded-[16px] bg-[#17171c] p-6 text-white">
              <p className="font-mono-label text-xs uppercase text-[#93939f]">MCP BEARER TOKEN</p>
              <p className="mt-2 break-all font-mono text-xs text-[#edfce9]">{mcpToken}</p>
              <Link href="/mcp-connect" className="mt-4 inline-block text-xs text-[#ffad9b] underline">
                View MCP Inspector &amp; Cursor setup →
              </Link>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
