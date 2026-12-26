"use client";

import { useEffect } from "react";

export function ClearOnHome() {
  useEffect(() => {
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (key && (key.startsWith("twg_genie_msgs_") || key.startsWith("twg_genie_sess_"))) {
          localStorage.removeItem(key);
        }
      }
    } catch {
      // ignore storage errors
    }
    fetch("/api/cart/clear", { method: "POST" }).catch(() => {});
  }, []);

  return null;
}
