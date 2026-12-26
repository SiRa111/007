import Image from "next/image";
import Link from "next/link";
import { Reveal } from "@/components/Reveal";
import { ScrollPanels, type FeaturePanel } from "@/components/ScrollPanels";
import { ClearOnHome } from "@/components/ClearOnHome";
import { PinnedKitchenReveal } from "@/components/PinnedKitchenReveal";

const FEATURE_PANELS: FeaturePanel[] = [
  {
    eyebrow: "01 / CONVERSATIONAL",
    title: "Order by chatting",
    description:
      "Ask in English or Hinglish for spicy biryani under ₹300, swap dishes mid-chat, or speak directly with Gemini voice transcription.",
    image: "/images/panel-chat.png",
    alt: "Ordering food by chatting naturally with Twiggy Genie",
    surface: "bg-white border border-[#e5e7eb]",
  },
  {
    eyebrow: "02 / CODE-ENFORCED",
    title: "Safe for your diet and allergies",
    description:
      "Veg, Jain, Eggetarian, peanut/groundnut synonyms, and ₹2,000+ confirmations are enforced in TypeScript domain services—never left to prompts.",
    image: "/images/panel-safety.jpg",
    alt: "Strict dietary and allergen safety checks protecting every order",
    surface: "bg-[#eeece7]",
  },
  {
    eyebrow: "03 / REAL-TIME",
    title: "Live tracking",
    description:
      "Follow every stage from PLACED to DELIVERED over auto-reconnecting SSE streams, with transparent MCP tool traces at every step.",
    image: "/images/panel-tracking.png",
    alt: "Live order tracking from kitchen preparation to doorstep delivery",
    surface: "bg-[#003c33] text-white",
    dark: true,
  },
];

const CUISINE_CARDS = [
  { name: "South Indian", src: "/images/cuisine-south-indian.jpg", alt: "South Indian dosa and chutney" },
  { name: "Biryani", src: "/images/cuisine-biryani.jpg", alt: "Layered aromatic biryani" },
  { name: "North Indian", src: "/images/cuisine-north-indian.jpg", alt: "North Indian curry and naan" },
  { name: "Chinese", src: "/images/cuisine-chinese.jpg", alt: "Indo-Chinese noodles and wok dishes" },
  { name: "Street Food", src: "/images/cuisine-street-food.jpg", alt: "Indian street food chaat" },
  { name: "Healthy", src: "/images/cuisine-healthy.jpg", alt: "Fresh healthy salad and grain bowl" },
  { name: "Desserts", src: "/images/cuisine-desserts.jpg", alt: "Indian sweets and desserts" },
  { name: "Seafood", src: "/images/cuisine-seafood.jpg", alt: "Coastal spiced seafood" },
];

export default function HomePage() {
  return (
    <div className="min-h-screen bg-white text-[#212121]">
      <ClearOnHome />
      <div className="sticky top-0 z-40 bg-white">
        <div className="flex h-9 items-center justify-center bg-[#000000] px-4 text-xs text-white">
          <span>
            Open MCP Commerce Server live at <code className="underline">/mcp</code>
          </span>
        </div>

        <header className="site-header-vt mx-auto flex max-w-6xl items-center justify-between border-b border-[#e5e7eb] px-4 py-5 sm:px-6">
        <Link href="/" className="font-display text-xl tracking-tight text-[#17171c]">
          Twiggy Genie
        </Link>
        <nav className="hidden items-center gap-8 text-sm md:flex">
          <Link href="/genie" className="hover:text-[#000000]">
            Genie Chat
          </Link>
          <Link href="/orders" className="hover:text-[#000000]">
            Orders
          </Link>
          <Link href="/mcp-connect" className="hover:text-[#000000]">
            Connect MCP
          </Link>
          <Link href="/profile" className="hover:text-[#000000]">
            Profile
          </Link>
        </nav>
        <div className="flex items-center gap-3 sm:gap-4">
          <Link href="/login" className="text-sm text-[#212121] underline-offset-4 hover:underline">
            Log in
          </Link>
          <Link href="/genie" className="btn-primary py-2 text-xs sm:py-3 sm:text-sm">
            Open Genie
          </Link>
        </div>
      </header>
      </div>

      <main>
        {/* Pinned Dish Slider -> White Vignette -> "Cravings understood" Reveal */}
        <PinnedKitchenReveal
          cravingsContent={
            <div className="mx-auto max-w-3xl text-center">
              <p className="font-mono-label mb-4 text-xs uppercase text-[#75758a]">
                AI FOOD ORDERING WITH HARD GUARDRAILS
              </p>
              <h2 className="font-display text-5xl leading-[1.02] tracking-[-1.2px] text-[#17171c] sm:text-7xl">
                Cravings understood. Allergies respected.
              </h2>
              <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-[#616161] sm:text-lg">
                Tell Twiggy Genie what you feel like eating in English or Hinglish. Every dish is
                filtered against your diet, allergens, and budget in code before it ever reaches your
                cart.
              </p>
              <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
                <Link href="/genie" className="btn-primary">
                  Open Twiggy Genie
                </Link>
                <Link href="/signup" className="btn-pill-outline">
                  Set Your Profile
                </Link>
              </div>
            </div>
          }
        />

        {/* Hero App Preview */}
        <section className="mx-auto max-w-[1440px] px-4 pb-16 pt-4 sm:px-6 sm:pt-8">
          <Reveal>
            <div className="mx-auto w-full max-w-[1100px] overflow-hidden rounded-[22px] border border-[#e5e7eb] bg-[#eeece7] select-none">
              <Image
                src="/images/hero_image.png?v=1822"
                alt="Twiggy Genie app preview"
                width={1920}
                height={791}
                unoptimized
                priority
                draggable={false}
                className="block h-auto w-full select-none"
              />
            </div>
          </Reveal>
        </section>

        {/* Three Feature Panels */}
        <section className="mx-auto max-w-[1440px] px-4 py-16 sm:px-6">
          <div className="mx-auto mb-10 flex max-w-6xl flex-wrap items-end justify-between gap-4">
            <div>
              <p className="font-mono-label text-xs uppercase text-[#ff7759]">HOW IT WORKS</p>
              <h2 className="mt-2 font-display text-3xl text-[#17171c] sm:text-5xl">
                Built for speed, safety, and clarity.
              </h2>
            </div>
            <Link href="/genie" className="text-sm text-[#1863dc] hover:underline">
              Try Genie now →
            </Link>
          </div>

          <ScrollPanels panels={FEATURE_PANELS} />
        </section>

        {/* Explore Cuisines Gallery */}
        <section className="bg-[#eeece7] py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="font-mono-label text-xs uppercase text-[#75758a]">
                  120 RESTAURANTS · 3,000 DISHES
                </p>
                <h2 className="mt-2 font-display text-3xl text-[#17171c] sm:text-4xl">
                  Eight cuisines across six cities
                </h2>
              </div>
              <Link href="/genie" className="btn-primary">
                Order with Genie
              </Link>
            </div>

            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:gap-6">
              {CUISINE_CARDS.map((c, idx) => (
                <div key={c.name} className="tilt-card rounded-[16px]">
                  <Reveal delayMs={idx * 40}>
                    <Link
                      href="/genie"
                      className="group relative block aspect-[4/5] w-full overflow-hidden rounded-[16px] border border-white/25 hover:border-white/60"
                    >
                      <Image
                        src={c.src}
                        alt={c.alt}
                        fill
                        loading="lazy"
                        sizes="(max-width: 640px) 50vw, 260px"
                        className="card-img-zoom object-cover"
                      />
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/80 via-black/35 to-transparent transition-opacity duration-300 group-hover:opacity-0" />
                      <div className="pointer-events-none absolute inset-x-3 bottom-3 transition-opacity duration-300 group-hover:opacity-0">
                        <p className="text-sm font-medium text-white drop-shadow-sm">{c.name}</p>
                      </div>
                      <div className="glass-hover-panel pointer-events-none absolute inset-x-2.5 bottom-2.5 rounded-[12px] px-3 py-2.5 text-white opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100">
                        <p className="text-xs font-semibold">{c.name}</p>
                        <p className="mt-0.5 text-[11px] text-white/85">Explore dishes →</p>
                      </div>
                    </Link>
                  </Reveal>
                  <span className="card-shine" aria-hidden="true" />
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Bottom CTA Band */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <Reveal>
            <div className="rounded-[22px] bg-[#003c33] px-6 py-14 text-center text-white sm:px-12">
              <p className="font-mono-label text-xs uppercase text-[#edfce9]">
                READY IN 30 SECONDS
              </p>
              <h2 className="mx-auto mt-3 max-w-2xl font-display text-4xl leading-tight sm:text-5xl">
                Tell Genie what you&apos;re craving tonight.
              </h2>
              <div className="mt-8 flex flex-wrap justify-center gap-4">
                <Link
                  href="/genie"
                  className="rounded-[32px] bg-white px-7 py-3 text-sm font-medium text-[#17171c] transition-opacity hover:opacity-90"
                >
                  Open Genie Chat
                </Link>
                <Link
                  href="/mcp-connect"
                  className="rounded-[32px] border border-white/30 px-7 py-3 text-sm font-medium text-white transition-colors hover:border-white"
                >
                  Connect MCP Client
                </Link>
              </div>
            </div>
          </Reveal>
        </section>
      </main>
    </div>
  );
}
