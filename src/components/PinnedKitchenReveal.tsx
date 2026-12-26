"use client";

import { useEffect, useRef, type ReactNode } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { KitchenPlateStage } from "@/components/KitchenPlateStage";

gsap.registerPlugin(ScrollTrigger);

export function PinnedKitchenReveal({
  cravingsContent,
}: {
  cravingsContent: ReactNode;
}) {
  const pinRef = useRef<HTMLDivElement | null>(null);
  const dishLayerRef = useRef<HTMLDivElement | null>(null);
  const vignetteRef = useRef<HTMLDivElement | null>(null);
  const revealRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const pinEl = pinRef.current;
    const dishEl = dishLayerRef.current;
    const vignetteEl = vignetteRef.current;
    const revealEl = revealRef.current;
    if (!pinEl || !dishEl || !vignetteEl || !revealEl) return;

    const mm = gsap.matchMedia();

    const setupTimeline = (maxBlur: number, reducedMotion: boolean) => {
      // Initial state before any scroll
      if (reducedMotion) {
        gsap.set(dishEl, { opacity: 1 });
        gsap.set(vignetteEl, { opacity: 0 });
        gsap.set(revealEl, { opacity: 0, scale: 1, filter: "none" });
      } else {
        gsap.set(dishEl, { opacity: 1 });
        gsap.set(vignetteEl, {
          opacity: 1,
          background:
            "radial-gradient(circle at 50% 50%, rgba(255,255,255,0) 115%, rgba(255,255,255,1) 145%)",
        });
        gsap.set(revealEl, {
          opacity: 0,
          scale: 1.06,
          filter: `blur(${maxBlur}px)`,
        });
      }

      const tl = gsap.timeline({
        scrollTrigger: {
          trigger: pinEl,
          start: 0,
          end: () => Math.round(window.innerHeight * 1.85),
          pin: true,
          scrub: 0.6,
          anticipatePin: 1,
          invalidateOnRefresh: true,
          onUpdate: (self) => {
            const p = self.progress;
            dishEl.style.pointerEvents = p > 0.05 ? "none" : "auto";
            revealEl.style.pointerEvents = p > 0.5 ? "auto" : "none";
          },
        },
      });

      if (reducedMotion) {
        // Simple crossfade for prefers-reduced-motion, then hold sharp
        tl.to(
          dishEl,
          { opacity: 0, duration: 0.35, ease: "none" },
          0
        )
          .to(
            revealEl,
            { opacity: 1, duration: 0.35, ease: "none" },
            0.35
          )
          .to({}, { duration: 0.3 }, 0.7);
      } else {
        // 0 -> 0.36: white vignette closes in from edges to center
        const vignetteState = { t: 0 };
        tl.to(
          vignetteState,
          {
            t: 1,
            duration: 0.36,
            ease: "power1.inOut",
            onUpdate: () => {
              const inner = 115 - vignetteState.t * 140; // 115% -> -25%
              const outer = 145 - vignetteState.t * 145; // 145% -> 0%
              vignetteEl.style.background = `radial-gradient(circle at 50% 50%, rgba(255,255,255,0) ${inner.toFixed(1)}%, rgba(255,255,255,1) ${outer.toFixed(1)}%)`;
            },
          },
          0
        )
          // Fade dish layer out cleanly at the end of the vignette
          .to(dishEl, { opacity: 0, duration: 0.1, ease: "none" }, 0.28)
          // 0.30 -> 0.72: Cravings understood emerges from blur -> sharp
          .fromTo(
            revealEl,
            {
              opacity: 0,
              scale: 1.06,
              filter: `blur(${maxBlur}px)`,
            },
            {
              opacity: 1,
              scale: 1,
              filter: "blur(0px)",
              duration: 0.42,
              ease: "power2.out",
            },
            0.3
          )
          // 0.72 -> 1.00: hold crisp and readable for ~2 scrolls before unpinning
          .to({}, { duration: 0.28 }, 0.72);
      }

      return () => {
        tl.scrollTrigger?.kill();
        tl.kill();
      };
    };

    mm.add(
      {
        isDesktop: "(min-width: 768px)",
        isMobile: "(max-width: 767px)",
        reduceMotion: "(prefers-reduced-motion: reduce)",
      },
      (context) => {
        const { isMobile, reduceMotion } = context.conditions ?? {};
        const maxBlur = isMobile ? 12 : 24;
        return setupTimeline(maxBlur, Boolean(reduceMotion));
      }
    );

    return () => {
      mm.revert();
    };
  }, []);

  return (
    <div
      ref={pinRef}
      className="relative h-[calc(100svh-105px)] min-h-[520px] w-full overflow-hidden bg-white"
    >
      {/* Layer 1: Rotating Wooden Plate Dish Slider */}
      <div ref={dishLayerRef} className="absolute inset-0 z-10 h-full w-full">
        <KitchenPlateStage />
      </div>

      {/* Layer 2: Radial-Gradient White Vignette Overlay */}
      <div
        ref={vignetteRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-20"
      />

      {/* Layer 3: "Cravings understood" Hero Reveal */}
      <div
        ref={revealRef}
        className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center px-4 sm:px-6 will-change-[filter,opacity,transform]"
      >
        {cravingsContent}
      </div>
    </div>
  );
}
