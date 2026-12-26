"use client";

import Image from "next/image";
import Link from "next/link";

export interface FeaturePanel {
  eyebrow: string;
  title: string;
  description: string;
  image: string;
  alt: string;
  surface: string;
  dark?: boolean;
}

const STICKY_TOP_CLASSES = ["md:top-16", "md:top-32", "md:top-48"];

export function ScrollPanels({ panels }: { panels: FeaturePanel[] }) {
  return (
    <div className="relative space-y-12 pb-16">
      {panels.map((panel, idx) => {
        const isDark = Boolean(panel.dark);
        const stickyTop = STICKY_TOP_CLASSES[idx] ?? "md:top-48";

        return (
          <article
            key={panel.title}
            style={{ zIndex: idx + 1 }}
            className={`group relative grid overflow-hidden rounded-[22px] shadow-sm transition-transform duration-300 md:sticky md:min-h-[76vh] md:grid-cols-12 ${stickyTop} ${panel.surface}`}
          >
            {/* Left column: separate text panel with high top-left heading */}
            <div className="relative z-10 flex flex-col justify-between px-8 pb-10 pt-5 sm:px-12 sm:pb-14 sm:pt-6 md:col-span-5 lg:px-14">
              <div>
                <p
                  className={`text-xs font-medium tracking-tight sm:text-sm ${
                    isDark ? "text-white/90" : "text-[#17171c]/80"
                  }`}
                >
                  {panel.title}
                </p>

                <h3 className="mt-12 font-display text-4xl leading-[1.08] tracking-[-0.5px] sm:text-5xl">
                  {panel.title}
                </h3>
                <p
                  className={`mt-5 max-w-md text-base leading-relaxed sm:text-lg ${
                    isDark ? "text-[#edfce9]/85" : "text-[#616161]"
                  }`}
                >
                  {panel.description}
                </p>
              </div>

              <div className="mt-10">
                <Link
                  href="/genie"
                  className={`inline-block rounded-full px-7 py-3 text-sm font-medium transition-opacity hover:opacity-90 ${
                    isDark
                      ? "bg-white text-[#17171c]"
                      : "bg-[#17171c] text-white"
                  }`}
                >
                  Try in Genie →
                </Link>
              </div>
            </div>

            {/* Right column: crisp dividing line between text panel and image, no blur */}
            <div
              className={`relative aspect-[16/10] w-full overflow-hidden border-t md:col-span-7 md:aspect-auto md:min-h-[76vh] md:border-l md:border-t-0 ${
                isDark ? "border-white/15" : "border-[#e5e7eb]"
              }`}
            >
              <Image
                src={panel.image}
                alt={panel.alt}
                fill
                loading="lazy"
                sizes="(max-width: 768px) 100vw, 840px"
                className="card-img-zoom object-cover"
              />
            </div>
          </article>
        );
      })}
    </div>
  );
}
