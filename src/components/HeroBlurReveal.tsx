"use client";

import { useEffect, useRef, type ReactNode } from "react";

export function HeroBlurReveal({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    if (reduced) {
      el.style.opacity = "1";
      el.style.filter = "none";
      el.style.transform = "none";
      return;
    }

    let rafId = 0;

    const update = () => {
      rafId = 0;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 800;

      // Starts emerging from blur as it enters from the bottom (0.95 * vh)
      // and becomes completely sharp/clear by the time it reaches 0.28 * vh.
      const start = vh * 0.95;
      const end = vh * 0.28;
      const raw = (start - rect.top) / Math.max(1, start - end);
      const t = Math.min(1, Math.max(0, raw));
      // Smooth cubic ease-out for silky clarity progression
      const clarity = 1 - Math.pow(1 - t, 3);

      const blurPx = (1 - clarity) * 16;
      const opacity = 0.22 + clarity * 0.78;
      const translateY = (1 - clarity) * 22;
      const scale = 0.975 + clarity * 0.025;

      if (clarity >= 0.998) {
        el.style.filter = "none";
        el.style.opacity = "1";
        el.style.transform = "none";
      } else {
        el.style.filter = `blur(${blurPx.toFixed(2)}px)`;
        el.style.opacity = opacity.toFixed(3);
        el.style.transform = `translate3d(0, ${translateY.toFixed(1)}px, 0) scale(${scale.toFixed(4)})`;
      }
    };

    const schedule = () => {
      if (!rafId) {
        rafId = requestAnimationFrame(update);
      }
    };

    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, []);

  return (
    <div
      ref={ref}
      className="will-change-[filter,opacity,transform]"
    >
      {children}
    </div>
  );
}
