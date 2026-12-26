"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Navbar } from "@/components/Navbar";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Login failed");
        return;
      }
      router.push("/genie");
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  function fillDemo(demoEmail: string) {
    setEmail(demoEmail);
    setPassword("Password123!");
  }

  return (
    <div className="min-h-screen bg-[#eeece7]/40">
      <Navbar />
      <main className="mx-auto max-w-md px-6 py-16">
        <div className="rounded-[22px] border border-[#e5e7eb] bg-white p-8">
          <p className="font-mono-label text-xs uppercase text-[#75758a]">ACCOUNT ACCESS</p>
          <h1 className="mt-2 font-display text-3xl text-[#17171c]">Log in to Twiggy Genie</h1>
          <p className="mt-2 text-sm text-[#616161]">
            Access your dietary profile, live cart, and personal MCP token.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-[8px] border border-[#b30000]/30 bg-[#b30000]/5 px-4 py-3 text-sm text-[#b30000]"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-[#212121]">
                Email
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-[8px] border border-[#d9d9dd] px-3 py-2 text-sm focus:border-[#9b60aa] focus:outline-none"
                placeholder="you@example.com"
              />
            </div>
            <div>
              <label htmlFor="password" className="block text-sm font-medium text-[#212121]">
                Password
              </label>
              <input
                id="password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-[8px] border border-[#d9d9dd] px-3 py-2 text-sm focus:border-[#9b60aa] focus:outline-none"
                placeholder="••••••••"
              />
            </div>
            <button type="submit" disabled={loading} className="btn-primary w-full">
              {loading ? "Signing in..." : "Log in"}
            </button>
          </form>

          <div className="mt-6 border-t border-[#e5e7eb] pt-5">
            <p className="font-mono-label text-xs uppercase text-[#75758a]">DEMO ACCOUNTS</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => fillDemo("veg@twiggy.demo")}
                className="btn-pill-outline text-xs"
              >
                Veg (Bengaluru)
              </button>
              <button
                type="button"
                onClick={() => fillDemo("jain@twiggy.demo")}
                className="btn-pill-outline text-xs"
              >
                Jain (Mumbai)
              </button>
              <button
                type="button"
                onClick={() => fillDemo("nonveg@twiggy.demo")}
                className="btn-pill-outline text-xs"
              >
                Non-veg (Delhi)
              </button>
            </div>
          </div>

          <p className="mt-6 text-center text-sm text-[#616161]">
            New to Twiggy Genie?{" "}
            <Link href="/signup" className="text-[#1863dc] hover:underline">
              Create an account
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
