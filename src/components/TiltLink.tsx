"use client";

import Link from "next/link";
import type { ComponentProps, PointerEvent } from "react";

function isReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function handleTiltPointerMove(e: PointerEvent<HTMLElement>) {
  if (isReducedMotion()) return;
  const card = e.currentTarget;
  card.classList.remove("rotate");
  const rect = card.getBoundingClientRect();
  const hw = rect.width / 2;
  const hh = rect.height / 2;
  if (!hw || !hh) return;
  const ratioX = Math.max(-1, Math.min(1, (e.clientX - (rect.x + hw)) / hw));
  const ratioY = Math.max(-1, Math.min(1, (e.clientY - (rect.y + hh)) / hh));
  card.style.setProperty("--ratio-x", ratioX.toFixed(4));
  card.style.setProperty("--ratio-y", ratioY.toFixed(4));
}

export function handleTiltPointerLeave(e: PointerEvent<HTMLElement>) {
  const card = e.currentTarget;
  card.style.setProperty("--ratio-x", "0");
  card.style.setProperty("--ratio-y", "0");
}

export const tiltHandlers = {
  onPointerMove: handleTiltPointerMove,
  onPointerLeave: handleTiltPointerLeave,
};

export function TiltLink({
  children,
  className = "",
  ...props
}: ComponentProps<typeof Link>) {
  return (
    <Link
      {...props}
      onPointerMove={handleTiltPointerMove}
      onPointerLeave={handleTiltPointerLeave}
      className={`tilt-card ${className}`}
    >
      {children}
    </Link>
  );
}

export function TiltPanel({
  children,
  className = "",
  ...props
}: ComponentProps<"div">) {
  return (
    <div
      {...props}
      onPointerMove={handleTiltPointerMove}
      onPointerLeave={handleTiltPointerLeave}
      className={`tilt-card tilt-panel ${className}`}
    >
      {children}
    </div>
  );
}
