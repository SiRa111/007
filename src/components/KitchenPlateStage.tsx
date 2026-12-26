"use client";

import { useEffect, useRef, useState } from "react";

interface KitchenDish {
  name: string;
  title: string;
  text: string;
  color: string;
  img: string;
}

const DISHES: KitchenDish[] = [
  {
    name: "Vegetarian",
    title: "Roasted vegetable bowl",
    text: "Charred vegetables, quinoa, avocado and fresh greens.",
    color: "#4d8b31",
    img: "/images/kitchen-veg.webp",
  },
  {
    name: "Chinese",
    title: "Spicy noodle bowl",
    text: "Springy noodles in a chilli broth with sliced meat and egg.",
    color: "#c8321f",
    img: "/images/kitchen-chinese.webp",
  },
  {
    name: "South Indian",
    title: "Crisp dosa platter",
    text: "Golden dosa with chutney, podi and potato on banana leaf.",
    color: "#d08a12",
    img: "/images/kitchen-south-indian.webp",
  },
  {
    name: "Non-veg",
    title: "Spiced meat curry",
    text: "Tender pieces simmered in a rich gravy with fresh coriander.",
    color: "#a8431b",
    img: "/images/kitchen-nonveg.webp",
  },
];

function buildWoodPlateDataUrl(): string {
  let seed = 7;
  const rand = (a = 0, b = 1) => {
    seed = (seed * 16807) % 2147483647;
    return a + (seed / 2147483647) * (b - a);
  };
  const rings = Array.from({ length: 38 }, (_, i) => {
    const cx = rand(-8, 8).toFixed(2);
    const cy = rand(-8, 8).toFixed(2);
    const rx = (i * 5 + rand(0, 4)).toFixed(2);
    const ry = (i * 5 + rand(0, 4)).toFixed(2);
    const op = rand(0.1, 0.3).toFixed(3);
    const sw = rand(0.6, 2).toFixed(2);
    return `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="none" stroke="#7a461d" stroke-opacity="${op}" stroke-width="${sw}"/>`;
  }).join("");

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-200 -200 400 400" width="900" height="900"><defs><radialGradient id="w"><stop offset=".6" stop-color="#d6a266"/><stop offset=".85" stop-color="#b77c42"/><stop offset="1" stop-color="#8a5529"/></radialGradient></defs><circle cx="0" cy="0" r="198" fill="url(#w)"/>${rings}<circle cx="0" cy="0" r="176" fill="none" stroke="#7a461d" stroke-width="4" stroke-opacity=".55"/></svg>`;
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}

const WOOD_URL = buildWoodPlateDataUrl();
const DURATION = 820;

// Smooth quintic-sine ease for an unhurried, fluid 180-degree plate turn
function smoothEase(t: number): number {
  const sine = -(Math.cos(Math.PI * t) - 1) / 2;
  const quint =
    t < 0.5 ? 16 * t * t * t * t * t : 1 - Math.pow(-2 * t + 2, 5) / 2;
  return sine * 0.45 + quint * 0.55;
}

function clamp01(x: number): number {
  return Math.min(1, Math.max(0, x));
}

export function KitchenPlateStage() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const plateRefs = useRef<(HTMLDivElement | null)[]>([]);
  const labelRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const animRef = useRef({
    idx: 0,
    from: 0,
    cur: 0,
    t0: 0,
    shown: 0,
    still: false,
    busy: false,
    quietTimer: null as ReturnType<typeof setTimeout> | null,
    startY: null as number | null,
  });

  const [activeIdx, setActiveIdx] = useState(0);
  const [copyVisible, setCopyVisible] = useState(true);

  const go = (next: number) => {
    const clamped = Math.max(0, Math.min(DISHES.length - 1, next));
    const state = animRef.current;
    if (clamped !== state.idx) {
      state.from = state.cur;
      state.t0 = performance.now();
      state.idx = clamped;
      setCopyVisible(false);
    }
  };

  useEffect(() => {
    const state = animRef.current;
    state.still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // Pre-decode all dish images so the first 180-degree rotation has zero stutter
    const stage = stageRef.current;
    if (stage) {
      stage.querySelectorAll("img").forEach((img) => {
        if (typeof img.decode === "function") {
          img.decode().catch(() => {});
        }
      });
    }

    const canStep = (d: number) =>
      d > 0 ? state.idx < DISHES.length - 1 : state.idx > 0;

    const onWheel = (e: WheelEvent) => {
      const d = Math.sign(e.deltaY);
      if (!d) return;

      // If scrolling up while the page is scrolled into the ScrollTrigger transition,
      // let the page reverse the transition first before stepping dishes back.
      if (d < 0 && window.scrollY > 4) {
        return;
      }

      if (!canStep(d)) {
        // Only swallow leftover momentum from the gesture that just landed on Non-veg
        if (state.busy) {
          e.preventDefault();
        }
        return;
      }

      e.preventDefault();
      if (!state.busy) {
        go(state.idx + d);
        state.busy = true;
        if (state.quietTimer) clearTimeout(state.quietTimer);
        state.quietTimer = setTimeout(() => {
          state.busy = false;
        }, 280);
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      state.startY = e.touches[0]?.clientY ?? null;
      state.busy = false;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (state.startY === null) return;
      const currentY = e.touches[0]?.clientY ?? state.startY;
      const dy = state.startY - currentY;
      const d = Math.sign(dy);
      if (!d) return;

      if (d < 0 && window.scrollY > 4) return;

      if (!canStep(d)) {
        if (state.busy) e.preventDefault();
        return;
      }

      e.preventDefault();
      if (!state.busy && Math.abs(dy) > 28) {
        go(state.idx + d);
        state.busy = true;
        if (state.quietTimer) clearTimeout(state.quietTimer);
        state.quietTimer = setTimeout(() => {
          state.busy = false;
        }, 320);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      const inView = rect.bottom > 120 && rect.top < window.innerHeight - 120;
      if (!inView) return;
      const map: Record<string, number> = {
        ArrowDown: 1,
        ArrowRight: 1,
        PageDown: 1,
        ArrowUp: -1,
        ArrowLeft: -1,
        PageUp: -1,
      };
      const d = map[e.key];
      if (d && canStep(d)) {
        e.preventDefault();
        go(state.idx + d);
      }
    };

    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("keydown", onKeyDown);

    let rafId = 0;
    const frame = () => {
      const now = performance.now();
      const progress = clamp01((now - state.t0) / DURATION);
      state.cur = state.still
        ? state.idx
        : state.from + (state.idx - state.from) * smoothEase(progress);

      const p = state.cur;
      if (stage) {
        const W = stage.clientWidth;
        const H = stage.clientHeight;
        const D = Math.min(W * 0.92, H * 1.04);

        plateRefs.current.forEach((el, i) => {
          if (!el) return;
          const o = i - p;
          const absO = Math.abs(o);
          const angle = state.still ? 0 : o * 180;
          const opacity = state.still
            ? clamp01(1 - absO)
            : absO >= 1
              ? 0
              : clamp01((1 - absO) * 6);

          el.style.width = `${D}px`;
          el.style.height = `${D}px`;
          el.style.left = `${(W - D) / 2}px`;
          el.style.top = `${H - D / 2}px`;
          el.style.transform = `rotate(${angle}deg)`;
          el.style.opacity = `${opacity}`;
          el.style.visibility = absO < 1 ? "visible" : "hidden";
        });

        labelRefs.current.forEach((btn, i) => {
          if (!btn) return;
          const a = ((i - 1.5) * 27 * Math.PI) / 180;
          const r = D / 2 + 34;
          const x = W / 2 + Math.sin(a) * r;
          const y = H - Math.cos(a) * r;
          btn.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) rotate(${a}rad)`;
        });
      }

      const k = Math.round(p);
      if (k !== state.shown) {
        state.shown = k;
        setActiveIdx(k);
        setCopyVisible(true);
      } else if (progress > 0.35) {
        setCopyVisible(true);
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      if (state.quietTimer) clearTimeout(state.quietTimer);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const currentDish = DISHES[activeIdx] ?? DISHES[0];

  return (
    <section
      ref={sectionRef}
      aria-label="Our kitchen showcase"
      className="relative h-full w-full overflow-hidden bg-white text-[#2b2118]"
    >
      <div
        ref={stageRef}
        className="relative mx-auto h-full min-h-[500px] w-full origin-center overflow-hidden bg-white"
      >
        {/* Dish Title & Description */}
        <div
          aria-live="polite"
          className={`pointer-events-none absolute left-1/2 top-[6vh] z-10 w-[min(560px,78vw)] -translate-x-1/2 text-center transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            copyVisible ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"
          }`}
        >
          <p className="font-mono-label mb-2 text-[11px] uppercase tracking-[0.14em] text-[#8a7a6a]">
            {currentDish.name}
          </p>
          <h1 className="font-display text-[clamp(30px,4.5vw,56px)] font-bold leading-[1.06] tracking-[-0.02em] text-[#2b2118]">
            {currentDish.title}
          </h1>
          <p className="mt-2.5 text-[clamp(14px,1.3vw,17px)] leading-relaxed text-[#6b5d50]">
            {currentDish.text}
          </p>
        </div>

        {/* Rotating Wooden Plates */}
        {DISHES.map((dish, i) => (
          <div
            key={dish.name}
            ref={(el) => {
              plateRefs.current[i] = el;
            }}
            className="pointer-events-none absolute will-change-transform"
            style={{
              clipPath: "inset(-10% -10% 50% -10%)",
              filter: "drop-shadow(0 8px 26px rgba(90, 54, 15, 0.25))",
              visibility: i === 0 ? "visible" : "hidden",
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={WOOD_URL}
              alt=""
              data-no-img-fade="true"
              className="absolute inset-0 block h-full w-full select-none"
              draggable={false}
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={dish.img}
              alt={dish.title}
              data-no-img-fade="true"
              className="absolute left-[7.5%] top-[7.5%] block h-[85%] w-[85%] select-none rounded-full object-cover"
              draggable={false}
            />
          </div>
        ))}

        {/* Arc Cuisine Labels */}
        <div className="pointer-events-none absolute inset-0 z-10">
          {DISHES.map((dish, i) => {
            const isActive = i === activeIdx;
            return (
              <button
                key={dish.name}
                ref={(el) => {
                  labelRefs.current[i] = el;
                }}
                type="button"
                onClick={() => go(i)}
                aria-current={isActive ? "true" : undefined}
                className={`font-mono-label pointer-events-auto absolute left-0 top-0 cursor-pointer whitespace-nowrap border-0 bg-transparent px-2 py-1.5 text-[clamp(12px,1.35vw,17px)] transition-colors duration-300 focus-visible:outline-2 focus-visible:outline-[#2b2118] ${
                  isActive
                    ? "font-medium text-[#2b2118]"
                    : "text-[#8a7a6a] hover:text-[#2b2118]"
                }`}
              >
                {dish.name}
                <span
                  className={`mx-auto mt-1 block h-2 w-2 rounded-full transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    isActive ? "scale-100 opacity-100" : "scale-0 opacity-0"
                  }`}
                  style={{ backgroundColor: dish.color }}
                />
              </button>
            );
          })}
        </div>

        {/* Step Counter & Scroll Cue */}
        <div className="pointer-events-none absolute bottom-5 left-1/2 z-20 -translate-x-1/2">
          <span className="font-mono-label inline-flex items-center gap-2 rounded-full border border-[#ecebe9] bg-white/90 px-3.5 py-1.5 text-[11px] uppercase tracking-[0.12em] text-[#6b5d50] shadow-xs backdrop-blur-xs">
            <span>0{activeIdx + 1} / 0{DISHES.length}</span>
            <span aria-hidden="true" className="text-[#c5bdb3]">·</span>
            <span>
              {activeIdx === DISHES.length - 1
                ? "Scroll down to continue"
                : "Scroll or use ‹ ›"}
            </span>
          </span>
        </div>

        {/* Prev / Next Controls */}
        <button
          type="button"
          onClick={() => go(activeIdx - 1)}
          disabled={activeIdx === 0}
          aria-label="Previous dish"
          className="absolute bottom-4 left-4 z-20 flex h-12 w-12 touch-manipulation cursor-pointer items-center justify-center rounded-full border border-[#ecebe9] bg-white text-2xl text-[#2b2118] shadow-[0_2px_12px_rgba(0,0,0,0.12)] transition-[transform,opacity,box-shadow] duration-150 hover:scale-105 active:scale-95 disabled:cursor-default disabled:opacity-30 disabled:hover:scale-100"
        >
          ‹
        </button>
        <button
          type="button"
          onClick={() => go(activeIdx + 1)}
          disabled={activeIdx === DISHES.length - 1}
          aria-label="Next dish"
          className="absolute bottom-4 right-4 z-20 flex h-12 w-12 touch-manipulation cursor-pointer items-center justify-center rounded-full border border-[#ecebe9] bg-white text-2xl text-[#2b2118] shadow-[0_2px_12px_rgba(0,0,0,0.12)] transition-[transform,opacity,box-shadow] duration-150 hover:scale-105 active:scale-95 disabled:cursor-default disabled:opacity-30 disabled:hover:scale-100"
        >
          ›
        </button>
      </div>
    </section>
  );
}
