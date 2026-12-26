"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Navbar } from "@/components/Navbar";

export function NavigationTransitionProvider({
  children,
}: {
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();

  const [progress, setProgress] = useState(0);
  const [barVisible, setBarVisible] = useState(false);

  const prefetchedRef = useRef<Set<string>>(new Set());
  const pendingResolveRef = useRef<(() => void) | null>(null);
  const safetyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const delayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tricklerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearProgressTimers = () => {
    if (delayTimerRef.current) {
      clearTimeout(delayTimerRef.current);
      delayTimerRef.current = null;
    }
    if (tricklerRef.current) {
      clearInterval(tricklerRef.current);
      tricklerRef.current = null;
    }
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  };

  const startProgress = () => {
    clearProgressTimers();
    delayTimerRef.current = setTimeout(() => {
      setProgress(16);
      setBarVisible(true);
      tricklerRef.current = setInterval(() => {
        setProgress((prev) => {
          if (prev >= 86) return prev;
          return prev + Math.max(1.5, (88 - prev) * 0.12);
        });
      }, 120);
    }, 300);
  };

  const finishProgress = () => {
    clearProgressTimers();
    setBarVisible((currentlyVisible) => {
      if (!currentlyVisible) {
        setProgress(0);
        return false;
      }
      setProgress(100);
      hideTimerRef.current = setTimeout(() => {
        setBarVisible(false);
        setProgress(0);
      }, 240);
      return true;
    });
  };

  const resolvePendingTransition = () => {
    if (safetyTimerRef.current) {
      clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }
    if (pendingResolveRef.current) {
      const resolve = pendingResolveRef.current;
      pendingResolveRef.current = null;
      resolve();
    }
  };

  // Resolve any active view transition and finish progress bar when pathname commits
  useEffect(() => {
    resolvePendingTransition();
    finishProgress();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  // Global 3D tilt listener for all .tilt-card elements (including dynamic & post-navigation cards)
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const card = (e.target as Element | null)?.closest?.(".tilt-card") as HTMLElement | null;
      document.querySelectorAll<HTMLElement>(".tilt-card").forEach((c) => {
        if (c !== card) {
          c.style.setProperty("--ratio-x", "0");
          c.style.setProperty("--ratio-y", "0");
        }
      });
      if (!card) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty("--ratio-x", String(((e.clientX - r.x) / r.width) * 2 - 1));
      card.style.setProperty("--ratio-y", String(((e.clientY - r.y) / r.height) * 2 - 1));
    };

    document.addEventListener("pointermove", move);
    document.addEventListener("pointerdown", move);
    return () => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerdown", move);
    };
  }, []);

  // View Transitions + Link Hover Preload + Popstate (Back/Forward)
  useEffect(() => {
    const reducedMotion = () =>
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const canUseViewTransition = () =>
      typeof document.startViewTransition === "function" && !reducedMotion();

    if (typeof document.startViewTransition === "function") {
      document.documentElement.dataset.vtSupported = "true";
    }

    const beginViewTransition = (triggerNav?: () => void) => {
      if (!canUseViewTransition()) {
        triggerNav?.();
        return;
      }

      // Finish any stale pending transition before starting a new one
      resolvePendingTransition();

      const root = document.documentElement;
      root.classList.add("vt-active");

      try {
        const vt = document.startViewTransition!(() => {
          return new Promise<void>((resolve) => {
            pendingResolveRef.current = resolve;
            triggerNav?.();
            safetyTimerRef.current = setTimeout(() => {
              resolvePendingTransition();
            }, 3500);
          });
        });

        vt.finished
          .catch(() => {})
          .finally(() => {
            root.classList.remove("vt-active");
          });
      } catch {
        root.classList.remove("vt-active");
        triggerNav?.();
      }
    };

    const getInternalHref = (anchor: HTMLAnchorElement): string | null => {
      const rawHref = anchor.getAttribute("href");
      if (!rawHref || rawHref.startsWith("#")) return null;
      if (anchor.hasAttribute("download")) return null;
      if (anchor.target && anchor.target !== "_self") return null;
      try {
        const url = new URL(anchor.href, window.location.href);
        if (url.origin !== window.location.origin) return null;
        return url.pathname + url.search + url.hash;
      } catch {
        return null;
      }
    };

    // Preload next page on link hover / focus
    const onPreloadEvent = (e: Event) => {
      const target = e.target as Element | null;
      const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      const href = getInternalHref(anchor);
      if (!href) return;
      const routeOnly = href.split("#")[0];
      if (!routeOnly || prefetchedRef.current.has(routeOnly)) return;
      prefetchedRef.current.add(routeOnly);
      router.prefetch(routeOnly);
    };

    // Intercept internal link clicks for View Transition + >300ms progress bar
    const onDocumentClick = (e: MouseEvent) => {
      if (e.defaultPrevented) return;
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
        return;
      }
      const target = e.target as Element | null;
      const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;

      const href = getInternalHref(anchor);
      if (!href) return;

      const currentUrl =
        window.location.pathname + window.location.search + window.location.hash;
      if (href === currentUrl) return;

      // Same-page hash navigation
      const [targetPath] = href.split("#");
      if (targetPath === window.location.pathname + window.location.search) {
        return;
      }

      if (!canUseViewTransition()) {
        startProgress();
        return;
      }

      e.preventDefault();
      startProgress();
      beginViewTransition(() => {
        router.push(href);
      });
    };

    // Animate browser Back / Forward buttons too
    const onPopState = () => {
      startProgress();
      if (canUseViewTransition() && !pendingResolveRef.current) {
        beginViewTransition();
      }
    };

    document.addEventListener("pointerover", onPreloadEvent, { passive: true });
    document.addEventListener("focusin", onPreloadEvent, { passive: true });
    document.addEventListener("click", onDocumentClick, { capture: true });
    window.addEventListener("popstate", onPopState, { capture: true });

    return () => {
      document.removeEventListener("pointerover", onPreloadEvent);
      document.removeEventListener("focusin", onPreloadEvent);
      document.removeEventListener("click", onDocumentClick, { capture: true });
      window.removeEventListener("popstate", onPopState, { capture: true });
      clearProgressTimers();
      resolvePendingTransition();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  // Fade images in smoothly once loaded (skips already-cached images & opted-out images)
  useEffect(() => {
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    if (reduced) return;

    const attachFade = (img: HTMLImageElement) => {
      if (img.dataset.noImgFade === "true") return;
      if (img.dataset.imgFadeBound === "true") return;
      img.dataset.imgFadeBound = "true";

      if (img.complete && img.naturalWidth > 0) {
        img.dataset.imgLoaded = "true";
        return;
      }

      img.dataset.imgLoading = "true";

      const markLoaded = () => {
        img.removeAttribute("data-img-loading");
        img.dataset.imgLoaded = "true";
      };

      img.addEventListener("load", markLoaded, { once: true });
      img.addEventListener("error", markLoaded, { once: true });
    };

    document.querySelectorAll("img").forEach((img) => attachFade(img));

    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (node instanceof HTMLImageElement) {
            attachFade(node);
          } else if (node instanceof Element) {
            node.querySelectorAll("img").forEach((img) => attachFade(img));
          }
        }
      }
    });

    observer.observe(document.body, { childList: true, subtree: true });

    return () => {
      observer.disconnect();
    };
  }, [pathname]);

  return (
    <>
      {/* Thin >300ms route loading progress bar */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed left-0 right-0 top-0 z-[100] h-[2.5px] overflow-hidden transition-opacity duration-200"
        style={{ opacity: barVisible ? 1 : 0 }}
      >
        <div
          className="h-full bg-[#17171c] transition-[width] duration-200 ease-out"
          style={{ width: `${progress}%` }}
        />
      </div>
      <Navbar />
      {children}
    </>
  );
}
