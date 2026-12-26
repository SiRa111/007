"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Navbar } from "@/components/Navbar";

export default function SignupPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Signup failed");
        return;
      }
      router.push("/onboarding");
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#eeece7]/40">
      <Navbar />
      <main className="mx-auto max-w-md px-6 py-14">
        <div className="rounded-[22px] border border-[#e5e7eb] bg-white p-8">
          <p className="font-mono-label text-xs uppercase text-[#75758a]">STEP 0 / ACCOUNT</p>
          <h1 className="mt-2 font-display text-3xl text-[#17171c]">Create your account</h1>
          <p className="mt-2 text-sm text-[#616161]">
            Next, we&apos;ll set up your dietary preferences, delivery address, and allergens—we
            never assume your defaults.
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
              <label htmlFor="name" className="block text-sm font-medium">
                Full Name
              </label>
              <input
                id="name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 w-full rounded-[8px] border border-[#d9d9dd] px-3 py-2 text-sm focus:border-[#9b60aa] focus:outline-none"
                placeholder="Simran Rawat"
              />
            </div>
            <div>
              <label htmlFor="email" className="block text-sm font-medium">
                Email
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-[8px] border border-[#d9d9dd] px-3 py-2 text-sm focus:border-[#9b60aa] focus:outline-none"
                placeholder="simran@example.com"
              />
            </div>
            <div>
              <label htmlFor="password" className="block text-sm font-medium">
                Password (min 6 chars)
              </label>
              <input
                id="password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-[8px] border border-[#d9d9dd] px-3 py-2 text-sm focus:border-[#9b60aa] focus:outline-none"
              />
            </div>
            <button type="submit" disabled={loading} className="btn-primary w-full">
              {loading ? "Creating account..." : "Continue to Onboarding →"}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-[#616161]">
            Already have an account?{" "}
            <Link href="/login" className="text-[#1863dc] hover:underline">
              Log in
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
