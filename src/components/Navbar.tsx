"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Menu, X } from "lucide-react";

export function Navbar({ userEmail: propEmail }: { userEmail?: string | null }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [fetchedEmail, setFetchedEmail] = useState<string | null>(null);

  useEffect(() => {
    if (propEmail !== undefined) return;
    let cancelled = false;
    fetch("/api/profile")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled) {
          setFetchedEmail(d?.user?.email ?? null);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [pathname, propEmail]);

  if (pathname === "/") return null;

  const userEmail = propEmail !== undefined ? propEmail : fetchedEmail;

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setFetchedEmail(null);
    router.push("/login");
    router.refresh();
  }

  const navLinks = [
    { href: "/genie", label: "Genie Chat" },
    { href: "/orders", label: "Orders" },
    { href: "/mcp-connect", label: "Connect MCP" },
    { href: "/profile", label: "Profile" },
  ];

  return (
    <header className="site-header-vt sticky top-0 z-30 border-b border-[#e5e7eb] bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
        <Link href="/" className="font-display text-lg tracking-tight text-[#17171c]">
          Twiggy Genie
        </Link>

        <nav className="hidden items-center gap-6 text-sm md:flex">
          {navLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={
                pathname === link.href
                  ? "font-medium text-[#17171c] underline underline-offset-4"
                  : "text-[#616161] hover:text-[#17171c]"
              }
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="hidden min-w-[160px] items-center justify-end gap-3 md:flex">
          {userEmail ? (
            <>
              <span className="truncate text-xs text-[#75758a]">{userEmail}</span>
              <button onClick={handleLogout} className="btn-pill-outline text-xs">
                Log out
              </button>
            </>
          ) : (
            <>
              <Link href="/login" className="text-sm text-[#212121] hover:underline">
                Log in
              </Link>
              <Link href="/signup" className="btn-primary py-2 text-xs">
                Sign up
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          className="flex h-11 w-11 touch-manipulation items-center justify-center rounded-[10px] border border-[#d9d9dd] text-[#17171c] transition-[transform,border-color] duration-150 active:scale-95 md:hidden"
          aria-label="Toggle navigation menu"
          aria-expanded={mobileOpen}
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="cart-item-enter border-t border-[#e5e7eb] bg-white px-4 py-4 md:hidden">
          <nav className="flex flex-col gap-1 text-sm">
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setMobileOpen(false)}
                className={
                  pathname === link.href
                    ? "rounded-[8px] py-2.5 font-medium text-[#17171c]"
                    : "rounded-[8px] py-2.5 text-[#616161]"
                }
              >
                {link.label}
              </Link>
            ))}
          </nav>
          <div className="mt-4 flex items-center gap-3 border-t border-[#e5e7eb] pt-4">
            {userEmail ? (
              <button onClick={handleLogout} className="btn-pill-outline text-xs">
                Log out ({userEmail})
              </button>
            ) : (
              <>
                <Link
                  href="/login"
                  onClick={() => setMobileOpen(false)}
                  className="text-sm text-[#212121]"
                >
                  Log in
                </Link>
                <Link
                  href="/signup"
                  onClick={() => setMobileOpen(false)}
                  className="btn-primary py-2 text-xs"
                >
                  Sign up
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
