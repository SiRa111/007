"use client";

import Link from "next/link";
import type { ComponentProps } from "react";

export function TiltLink({
  children,
  className = "",
  ...props
}: ComponentProps<typeof Link>) {
  return (
    <Link {...props} className={`tilt-card block ${className}`}>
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
    <div {...props} className={`tilt-card tilt-panel ${className}`}>
      {children}
    </div>
  );
}
