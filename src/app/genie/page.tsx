"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, isToolUIPart } from "ai";
import { Mic, MicOff, Send, Store, ChevronDown, ChevronUp, RotateCcw, Search, X, SlidersHorizontal, ArrowUpDown } from "lucide-react";
import { getDishImage, getRestaurantImage } from "@/lib/cuisine-images";

interface CartState {
  restaurant: { id: string; name: string; city: string; isOpenNow: boolean } | null;
  items: Array<{
    dishId: string;
    name: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    unsafeReason?: string | null;
  }>;
  totalAmount: number;
  etaMinutes: number;
  budget: number;
  overBudget: boolean;
  overBudgetApproved?: boolean;
  requiresHighValueConfirmation: boolean;
  hasUnsafeItems?: boolean;
  unsafeItems?: Array<{
    dishId: string;
    name: string;
    code: string;
    reason: string;
  }>;
}

interface RestaurantCard {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  etaMinutes: number;
  minDishPrice: number;
  isOpenNow?: boolean;
  topSafeDishes?: Array<{
    id: string;
    name: string;
    price: number;
    spiceLevel: number;
    vegType: string;
    jainFriendly?: boolean;
    allergens?: string[];
    etaMinutes?: number;
  }>;
}

interface DishCard {
  id: string;
  name: string;
  price: number;
  spiceLevel: number;
  vegType: string;
  jainFriendly?: boolean;
  allergens?: string[];
  etaMinutes: number;
}

function renderInlineFormatting(text: string) {
  // Convert **bold**, *italic*, and `code` into proper React elements without raw markdown asterisks
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={i} className="font-semibold text-[#17171c]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <em key={i} className="italic text-[#4b5563]">
          {part.slice(1, -1)}
        </em>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code key={i} className="rounded bg-[#eeece7] px-1.5 py-0.5 font-mono text-xs">
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={i}>{part.replace(/\*/g, "")}</span>;
  });
}

function FormattedMessage({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);
  return (
    <div className="space-y-1.5">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={idx} className="h-1" />;
        if (/^[-*•]\s+/.test(trimmed)) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#17171c]/50" />
              <span>{renderInlineFormatting(trimmed.replace(/^[-*•]\s+/, ""))}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInlineFormatting(trimmed)}</p>;
      })}
    </div>
  );
}

export default function GeniePage() {
  const router = useRouter();
  const [sessionId, setSessionId] = useState(() =>
    typeof crypto !== "undefined" ? `sess_${crypto.randomUUID().slice(0, 8)}` : "sess_default"
  );
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [input, setInput] = useState("");
  const [cart, setCart] = useState<CartState | null>(null);
  const cartRef = useRef<CartState | null>(null);

  useEffect(() => {
    cartRef.current = cart;
  }, [cart]);

  // Live streaming mic (vevario-style SpeechRecognition with continuous + interimResults)
  const [micOn, setMicOn] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);

  const [orderPlacedModal, setOrderPlacedModal] = useState<{
    id: string;
    restaurantName: string;
    etaMinutes: number;
    totalAmount?: number;
  } | null>(null);
  const [showBrowse, setShowBrowse] = useState(false);
  const [browseSwitching, setBrowseSwitching] = useState(false);
  const [restaurants, setRestaurants] = useState<RestaurantCard[]>([]);
  const [selectedRest, setSelectedRest] = useState<RestaurantCard | null>(null);
  const [dishes, setDishes] = useState<DishCard[]>([]);
  const [browseQuery, setBrowseQuery] = useState("");
  const [browseSearching, setBrowseSearching] = useState(false);
  const [browseDishMatches, setBrowseDishMatches] = useState<
    Array<DishCard & { restaurantId: string; restaurantName: string; cuisine: string; isOpenNow?: boolean }>
  >([]);
  const [showBrowseFilters, setShowBrowseFilters] = useState(false);
  const [browseMaxPrice, setBrowseMaxPrice] = useState<number | null>(null);
  const [browseMaxEta, setBrowseMaxEta] = useState<number | null>(null);
  const [browseExcludedAllergens, setBrowseExcludedAllergens] = useState<string[]>([]);
  const [browseSort, setBrowseSort] = useState<"default" | "eta" | "price_asc" | "price_desc">("default");

  const activeFilterCount =
    (browseMaxPrice != null ? 1 : 0) +
    (browseMaxEta != null ? 1 : 0) +
    browseExcludedAllergens.length;

  function matchesDishFilters(d: { price: number; etaMinutes: number; allergens?: string[] }) {
    if (browseMaxPrice != null && d.price > browseMaxPrice) return false;
    if (browseMaxEta != null && d.etaMinutes > browseMaxEta) return false;
    if (
      browseExcludedAllergens.length > 0 &&
      d.allergens?.some((a) => browseExcludedAllergens.includes(a.toLowerCase()))
    ) {
      return false;
    }
    return true;
  }

  function sortItemsByBrowseSort<T extends { etaMinutes: number }>(
    list: T[],
    getPrice: (item: T) => number
  ): T[] {
    if (browseSort === "default") return list;
    return [...list].sort((a, b) => {
      if (browseSort === "eta") return a.etaMinutes - b.etaMinutes;
      if (browseSort === "price_asc") return getPrice(a) - getPrice(b);
      return getPrice(b) - getPrice(a);
    });
  }

  const filteredRestaurants = useMemo(() => {
    const filtered = restaurants.filter((r) => {
      if (browseMaxPrice != null && r.minDishPrice > browseMaxPrice) return false;
      if (browseMaxEta != null && r.etaMinutes > browseMaxEta) return false;
      if (browseExcludedAllergens.length > 0 && r.topSafeDishes && r.topSafeDishes.length > 0) {
        const hasSafeDish = r.topSafeDishes.some(
          (d) => !d.allergens?.some((a) => browseExcludedAllergens.includes(a.toLowerCase()))
        );
        if (!hasSafeDish) return false;
      }
      return true;
    });
    return sortItemsByBrowseSort(filtered, (r) => r.minDishPrice);
  }, [restaurants, browseMaxPrice, browseMaxEta, browseExcludedAllergens, browseSort]);

  const filteredBrowseDishMatches = useMemo(() => {
    const filtered = browseDishMatches.filter(matchesDishFilters);
    return sortItemsByBrowseSort(filtered, (d) => d.price);
  }, [browseDishMatches, browseMaxPrice, browseMaxEta, browseExcludedAllergens, browseSort]);

  const filteredDishes = useMemo(() => {
    const filtered = dishes.filter(matchesDishFilters);
    return sortItemsByBrowseSort(filtered, (d) => d.price);
  }, [dishes, browseMaxPrice, browseMaxEta, browseExcludedAllergens, browseSort]);
  const savedScrollYRef = useRef(0);
  const wasRestSelectedRef = useRef(false);
  const menuCacheRef = useRef<Record<string, DishCard[]>>({});
  const [budgetApprovedInSession, setBudgetApprovedInSession] = useState(false);
  const [overBudgetPopupOpen, setOverBudgetPopupOpen] = useState(false);
  const [pendingOverBudgetAction, setPendingOverBudgetAction] = useState<{
    dishId: string;
    dishName?: string;
    action: "add" | "set_quantity" | "swap";
    quantity: number;
    projectedTotal?: number;
    budget?: number;
  } | null>(null);
  const [cartBusyDishId, setCartBusyDishId] = useState<string | null>(null);
  const [cartActionError, setCartActionError] = useState<string | null>(null);
  const [chatTimeoutError, setChatTimeoutError] = useState<string | null>(null);
  const [cartToast, setCartToast] = useState<string | null>(null);
  const cartToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [activeOrder, setActiveOrder] = useState<{
    id: string;
    restaurantName: string;
    status: string;
    etaMinutes: number;
    totalAmount?: number;
  } | null>(null);
  const orderSseRef = useRef<EventSource | null>(null);

  // Refs for continuous live SpeechRecognition
  const micActiveRef = useRef(false);
  const recognitionRef = useRef<{
    continuous: boolean;
    interimResults: boolean;
    lang: string;
    onresult: ((e: {
      resultIndex: number;
      results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
    }) => void) | null;
    onerror: ((e: { error: string }) => void) | null;
    onend: (() => void) | null;
    start: () => void;
    stop: () => void;
    abort: () => void;
  } | null>(null);
  const committedTextRef = useRef("");
  const interimTextRef = useRef("");
  const sessionEpochRef = useRef(0);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
  }, [input]);

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        body: {
          sessionId,
          budgetApprovedByButton: budgetApprovedInSession,
        },
      }),
    [sessionId, budgetApprovedInSession]
  );

  const { messages, setMessages, sendMessage, status, error, stop } = useChat({
    id: sessionId,
    transport,
    onError: (err) => {
      const msg = err instanceof Error ? err.message : String(err);
      if (/timeout|abort|couldn't finish/i.test(msg)) {
        setChatTimeoutError("Couldn't finish, try again");
      }
    },
    onFinish: ({ message }) => {
      refreshCart();
      for (const part of message.parts) {
        if (isToolUIPart(part) && part.state === "output-available") {
          if (part.type === "tool-clear_cart") {
            setBudgetApprovedInSession(false);
          }
          const out = part.output as {
            ok?: boolean;
            code?: string;
            data?: {
              overBudget?: boolean;
              dishId?: string;
              dishName?: string;
              action?: "add" | "set_quantity" | "swap";
              quantity?: number;
              projectedTotal?: number;
              budget?: number;
              order?: {
                id?: string;
                status?: string;
                etaMinutes?: number;
                totalAmount?: number;
              };
            };
          };
          if (out?.code === "OVER_BUDGET_APPROVAL_REQUIRED") {
            setBudgetApprovedInSession(false);
            if (out.data?.dishId) {
              setPendingOverBudgetAction({
                dishId: out.data.dishId,
                dishName: out.data.dishName,
                action: out.data.action ?? "add",
                quantity: out.data.quantity ?? 1,
                projectedTotal: out.data.projectedTotal,
                budget: out.data.budget,
              });
            }
            setOverBudgetPopupOpen(true);
          } else if (out?.data?.overBudget && !budgetApprovedInSession) {
            setOverBudgetPopupOpen(true);
          }
          if (out?.ok && out?.data?.order?.id) {
            const ord = out.data.order;
            const restName = cartRef.current?.restaurant?.name ?? "Kitchen";
            setOverBudgetPopupOpen(false);
            setActiveOrder({
              id: ord.id!,
              restaurantName: restName,
              status: ord.status ?? "PLACED",
              etaMinutes: ord.etaMinutes ?? 30,
              totalAmount: ord.totalAmount,
            });
            setOrderPlacedModal({
              id: ord.id!,
              restaurantName: restName,
              etaMinutes: ord.etaMinutes ?? 30,
              totalAmount: ord.totalAmount,
            });
            startOrderSse(ord.id!);
          }
        }
      }
    },
  });

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, status]);

  // 20s client-side timeout guard: stop hanging stream, remove status bubble, re-enable Send; never auto-retry
  useEffect(() => {
    if (status !== "streaming" && status !== "submitted") return;
    const timer = setTimeout(() => {
      stop();
      setChatTimeoutError("Couldn't finish, try again");
    }, 20_500);
    return () => clearTimeout(timer);
  }, [status, stop]);

  async function refreshCart(resetBudget = false) {
    const res = await fetch(
      `/api/cart?sessionId=${encodeURIComponent(sessionId)}${resetBudget ? "&resetBudget=1" : ""}`
    );
    if (res.ok) {
      const nextCart: CartState = await res.json();
      setCart(nextCart);
      setBudgetApprovedInSession(Boolean(nextCart?.overBudgetApproved));
      return nextCart;
    }
    return null;
  }

  function showCartToast(message: string) {
    setCartToast(message);
    if (cartToastTimerRef.current) {
      clearTimeout(cartToastTimerRef.current);
    }
    cartToastTimerRef.current = setTimeout(() => {
      setCartToast(null);
    }, 2200);
  }

  async function handleQuickCart(
    dishId: string,
    nextAction: "add" | "set_quantity" | "remove",
    nextQty: number,
    approveOverBudget = false
  ) {
    if (cartBusyDishId) return;
    const prevCart = cart;
    const prevQty = prevCart?.items.find((i) => i.dishId === dishId)?.quantity ?? 0;
    setCartBusyDishId(dishId);
    setCartActionError(null);
    try {
      const res = await fetch("/api/cart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dishId,
          action: nextAction,
          quantity: nextQty,
          sessionId,
          approveOverBudget,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCart(prevCart);
        if (data.code === "OVER_BUDGET_APPROVAL_REQUIRED" && nextAction !== "remove") {
          setPendingOverBudgetAction({
            dishId,
            dishName: data.dishName,
            action: nextAction,
            quantity: nextQty,
            projectedTotal: data.projectedTotal,
            budget: data.budget,
          });
          setOverBudgetPopupOpen(true);
          return;
        }
        setCartActionError(data.error || "Could not update cart.");
        return;
      }
      setCart(data);
      setBudgetApprovedInSession(Boolean(data?.overBudgetApproved));
      if (nextAction === "add" || (nextAction === "set_quantity" && nextQty > prevQty)) {
        showCartToast("Added to cart");
      } else if (nextAction === "remove" || nextQty <= 0) {
        showCartToast("Removed from cart");
      } else {
        showCartToast("Updated cart");
      }
    } catch {
      setCart(prevCart);
      setCartActionError("Network error while updating cart.");
    } finally {
      setCartBusyDishId(null);
    }
  }

  async function loadRestaurants() {
    if (restaurants.length > 0) return;
    const res = await fetch("/api/restaurants?onlyOpen=false&limit=20");
    if (res.ok) {
      const data = await res.json();
      const list: RestaurantCard[] = data.restaurants || [];
      setRestaurants(list);
    }
  }

  async function openRestaurantMenu(r: RestaurantCard) {
    savedScrollYRef.current = typeof window !== "undefined" ? window.scrollY : 0;
    wasRestSelectedRef.current = true;
    const cached = menuCacheRef.current[r.id];
    const fetchPromise = cached
      ? Promise.resolve(cached)
      : fetch(`/api/restaurants/${r.id}/menu`).then(async (res) => {
          if (!res.ok) return [] as DishCard[];
          const data = await res.json();
          const list = (data.dishes || []).slice(0, 25);
          menuCacheRef.current[r.id] = list;
          return list;
        });

    // Smooth scroll-up before dropping down the selected restaurant's menu
    setBrowseSwitching(true);
    const [list] = await Promise.all([
      fetchPromise,
      new Promise<void>((resolve) => setTimeout(resolve, 380)),
    ]);
    setSelectedRest(r);
    setDishes(list);
    requestAnimationFrame(() => {
      setBrowseSwitching(false);
    });
  }

  function handleBackToAllRestaurants() {
    setBrowseSwitching(true);
    setTimeout(() => {
      setSelectedRest(null);
      requestAnimationFrame(() => {
        setBrowseSwitching(false);
      });
    }, 380);
  }

  useEffect(() => {
    if (!selectedRest && wasRestSelectedRef.current) {
      wasRestSelectedRef.current = false;
      const targetY = savedScrollYRef.current;
      requestAnimationFrame(() => {
        window.scrollTo({ top: targetY, behavior: "auto" });
      });
    }
  }, [selectedRest]);

  useEffect(() => {
    const q = browseQuery.trim();
    if (!showBrowse || !q) {
      setBrowseDishMatches([]);
      setBrowseSearching(false);
      return;
    }
    const timer = setTimeout(async () => {
      setBrowseSearching(true);
      try {
        const res = await fetch(
          `/api/restaurants?onlyOpen=false&limit=20&query=${encodeURIComponent(q)}`
        );
        if (res.ok) {
          const data = await res.json();
          const rests: RestaurantCard[] = data.restaurants || [];
          const qLower = q.toLowerCase();
          const collected: Array<
            DishCard & {
              restaurantId: string;
              restaurantName: string;
              cuisine: string;
              isOpenNow?: boolean;
            }
          > = [];
          for (const r of rests) {
            for (const d of r.topSafeDishes || []) {
              if (
                d.name.toLowerCase().includes(qLower) ||
                r.name.toLowerCase().includes(qLower) ||
                r.cuisine.toLowerCase().includes(qLower)
              ) {
                collected.push({
                  id: d.id,
                  name: d.name,
                  price: d.price,
                  spiceLevel: d.spiceLevel,
                  vegType: d.vegType,
                  jainFriendly: d.jainFriendly,
                  allergens: d.allergens,
                  etaMinutes: d.etaMinutes ?? r.etaMinutes,
                  restaurantId: r.id,
                  restaurantName: r.name,
                  cuisine: r.cuisine,
                  isOpenNow: r.isOpenNow,
                });
              }
            }
          }
          setBrowseDishMatches(collected);
        }
      } finally {
        setBrowseSearching(false);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [browseQuery, showBrowse]);

  function startOrderSse(orderId: string) {
    if (orderSseRef.current) {
      orderSseRef.current.close();
      orderSseRef.current = null;
    }
    const es = new EventSource(`/api/orders/${orderId}/stream`);
    orderSseRef.current = es;
    es.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data);
        if (data.ok && data.order) {
          const ord = data.order as {
            id: string;
            status: string;
            etaMinutes: number;
            totalAmount?: number;
            restaurant?: { name?: string };
          };
          if (ord.status === "DELIVERED" || ord.status === "CANCELLED") {
            es.close();
            if (orderSseRef.current === es) {
              orderSseRef.current = null;
            }
            setActiveOrder(null);
          } else {
            setActiveOrder((prev) => ({
              id: ord.id,
              restaurantName: ord.restaurant?.name ?? prev?.restaurantName ?? "Kitchen",
              status: ord.status,
              etaMinutes: ord.etaMinutes,
              totalAmount: ord.totalAmount ?? prev?.totalAmount,
            }));
          }
        }
      } catch {
        // ignore
      }
    };
  }

  async function refreshActiveOrder() {
    try {
      const res = await fetch("/api/orders");
      if (!res.ok) return;
      const data = await res.json();
      const orders = (data.orders || []) as Array<{
        id: string;
        status: string;
        etaMinutes: number;
        totalAmount?: number;
        restaurant?: { name?: string };
      }>;
      const ongoing = orders.find(
        (o) => o.status !== "DELIVERED" && o.status !== "CANCELLED"
      );
      if (ongoing) {
        setActiveOrder({
          id: ongoing.id,
          restaurantName: ongoing.restaurant?.name ?? "Kitchen",
          status: ongoing.status,
          etaMinutes: ongoing.etaMinutes,
          totalAmount: ongoing.totalAmount,
        });
        startOrderSse(ongoing.id);
      } else {
        setActiveOrder(null);
      }
    } catch {
      // ignore
    }
  }

  // Persist chat messages per user across page refreshes
  useEffect(() => {
    if (!userEmail || typeof window === "undefined") return;
    try {
      if (messages.length > 0) {
        localStorage.setItem(`twg_genie_msgs_${userEmail}`, JSON.stringify(messages.slice(-40)));
      } else {
        localStorage.removeItem(`twg_genie_msgs_${userEmail}`);
      }
    } catch {
      // ignore quota errors
    }
  }, [messages, userEmail]);

  useEffect(() => {
    // Hydrate cached user session & messages immediately on frame 1 so switching tabs has zero pop-in
    try {
      const cachedEmail = localStorage.getItem("twg_last_email");
      if (cachedEmail) {
        setUserEmail(cachedEmail);
        const savedSess = localStorage.getItem(`twg_genie_sess_${cachedEmail}`);
        if (savedSess) setSessionId(savedSess);
        const savedMsgs = localStorage.getItem(`twg_genie_msgs_${cachedEmail}`);
        if (savedMsgs) {
          const parsed = JSON.parse(savedMsgs);
          if (Array.isArray(parsed) && parsed.length > 0) setMessages(parsed);
        }
      }
    } catch {
      // ignore
    }

    fetch("/api/profile")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.user?.email) {
          if (!d.user.onboardingCompleted) {
            router.push("/onboarding");
            return;
          }
          const email = d.user.email as string;
          setUserEmail(email);
          try {
            localStorage.setItem("twg_last_email", email);
            const savedSess = localStorage.getItem(`twg_genie_sess_${email}`);
            const activeSessId = savedSess || sessionId;
            if (savedSess) {
              setSessionId(savedSess);
            } else {
              localStorage.setItem(`twg_genie_sess_${email}`, sessionId);
            }
            const navEntry = performance.getEntriesByType?.("navigation")?.[0] as
              | PerformanceNavigationTiming
              | undefined;
            const isReload = navEntry?.type === "reload";
            if (isReload) {
              localStorage.removeItem(`twg_genie_budget_ok_${email}_${activeSessId}`);
              setBudgetApprovedInSession(false);
            } else if (
              localStorage.getItem(`twg_genie_budget_ok_${email}_${activeSessId}`) === "1"
            ) {
              setBudgetApprovedInSession(true);
            }
            const savedMsgs = localStorage.getItem(`twg_genie_msgs_${email}`);
            if (savedMsgs) {
              const parsed = JSON.parse(savedMsgs);
              if (Array.isArray(parsed) && parsed.length > 0) {
                setMessages(parsed);
              }
            }
          } catch {
            // ignore storage errors
          }
          const navEntry = performance.getEntriesByType?.("navigation")?.[0] as
            | PerformanceNavigationTiming
            | undefined;
          refreshCart(navEntry?.type === "reload");
          refreshActiveOrder();
        }
      })
      .finally(() => setAuthChecked(true));

    return () => {
      stopLiveMic();
      if (orderSseRef.current) {
        orderSseRef.current.close();
        orderSseRef.current = null;
      }
    };
  }, [router]);

  function startNewChat() {
    const nextSess =
      typeof crypto !== "undefined" ? `sess_${crypto.randomUUID().slice(0, 8)}` : `sess_${Date.now()}`;
    if (userEmail && typeof window !== "undefined") {
      localStorage.setItem(`twg_genie_sess_${userEmail}`, nextSess);
      localStorage.removeItem(`twg_genie_msgs_${userEmail}`);
    }
    committedTextRef.current = "";
    interimTextRef.current = "";
    setInput("");
    setMessages([]);
    setBudgetApprovedInSession(false);
    setOverBudgetPopupOpen(false);
    setSessionId(nextSess);
    fetch("/api/cart/clear", { method: "POST" }).then(() => refreshCart()).catch(() => {});
  }

  function handleSend(e?: React.FormEvent) {
    e?.preventDefault();
    const text = input.trim();
    if (!text || status === "streaming" || status === "submitted") return;
    sessionEpochRef.current += 1;
    committedTextRef.current = "";
    interimTextRef.current = "";
    stopLiveMic();
    setInput("");
    setChatTimeoutError(null);
    sendMessage({ text });
  }

  function stopLiveMic() {
    micActiveRef.current = false;
    sessionEpochRef.current += 1;
    setMicOn(false);
    if (interimTextRef.current) {
      committedTextRef.current = [committedTextRef.current, interimTextRef.current]
        .filter(Boolean)
        .join(" ")
        .trim();
      interimTextRef.current = "";
      setInput(committedTextRef.current);
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
  }

  function spawnRecognitionInstance() {
    if (typeof window === "undefined" || !micActiveRef.current) return;
    const SpeechRecognition =
      (window as unknown as {
        SpeechRecognition?: new () => {
          continuous: boolean;
          interimResults: boolean;
          lang: string;
          onresult: ((e: {
            resultIndex: number;
            results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
          }) => void) | null;
          onerror: ((e: { error: string }) => void) | null;
          onend: (() => void) | null;
          start: () => void;
          stop: () => void;
          abort: () => void;
        };
        webkitSpeechRecognition?: new () => {
          continuous: boolean;
          interimResults: boolean;
          lang: string;
          onresult: ((e: {
            resultIndex: number;
            results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
          }) => void) | null;
          onerror: ((e: { error: string }) => void) | null;
          onend: (() => void) | null;
          start: () => void;
          stop: () => void;
          abort: () => void;
        };
      }).SpeechRecognition ||
      (window as unknown as {
        webkitSpeechRecognition?: new () => {
          continuous: boolean;
          interimResults: boolean;
          lang: string;
          onresult: ((e: {
            resultIndex: number;
            results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
          }) => void) | null;
          onerror: ((e: { error: string }) => void) | null;
          onend: (() => void) | null;
          start: () => void;
          stop: () => void;
          abort: () => void;
        };
      }).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setMicError(
        "Live speech recognition is not supported in this browser. Please use Chrome or Edge, or type your message."
      );
      micActiveRef.current = false;
      setMicOn(false);
      return;
    }

    const myEpoch = sessionEpochRef.current;
    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "en-IN";

    recognition.onresult = (event) => {
      if (!micActiveRef.current || myEpoch !== sessionEpochRef.current) return;
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const chunk = event.results[i][0].transcript.trim();
        if (!chunk) continue;
        if (event.results[i].isFinal) {
          committedTextRef.current = [committedTextRef.current, chunk]
            .filter(Boolean)
            .join(" ")
            .trim();
        } else {
          interim = [interim, chunk].filter(Boolean).join(" ").trim();
        }
      }
      interimTextRef.current = interim;
      const combined = [committedTextRef.current, interim].filter(Boolean).join(" ").trim();
      setInput(combined);
    };

    recognition.onerror = (event) => {
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        setMicError("Microphone permission denied. Please allow mic access or type your message.");
        stopLiveMic();
      } else if (event.error === "audio-capture") {
        setMicError("No microphone detected. Please check your audio input device.");
        stopLiveMic();
      } else if (event.error === "network") {
        setMicError("Browser speech service network error. Please check connection or type.");
      }
    };

    recognition.onend = () => {
      // Only flush trailing interim words if this instance wasn't aborted by Send
      if (myEpoch === sessionEpochRef.current && interimTextRef.current) {
        committedTextRef.current = [committedTextRef.current, interimTextRef.current]
          .filter(Boolean)
          .join(" ")
          .trim();
        interimTextRef.current = "";
        setInput(committedTextRef.current);
      }
      if (micActiveRef.current) {
        setTimeout(() => {
          if (micActiveRef.current) {
            spawnRecognitionInstance();
          }
        }, 60);
      }
    };

    try {
      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setMicError("Could not start microphone.");
      stopLiveMic();
    }
  }

  function startLiveMic() {
    if (typeof window === "undefined") return;
    setMicError(null);
    committedTextRef.current = input.trim();
    interimTextRef.current = "";
    sessionEpochRef.current += 1;
    micActiveRef.current = true;
    setMicOn(true);
    spawnRecognitionInstance();
  }

  function toggleMic() {
    if (micOn) {
      stopLiveMic();
    } else {
      startLiveMic();
    }
  }

  if (authChecked && !userEmail) {
    return (
      <div className="min-h-screen bg-white">
        <main className="mx-auto max-w-xl px-6 py-20 text-center">
          <h1 className="font-display text-3xl text-[#17171c]">Sign in to chat with Twiggy Genie</h1>
          <p className="mt-3 text-sm text-[#616161]">
            Genie uses your personal dietary profile, allergens, and MCP bearer token.
          </p>
          <div className="mt-6 flex justify-center gap-4">
            <Link href="/login" className="btn-primary">
              Log in
            </Link>
            <Link href="/signup" className="btn-pill-outline">
              Sign up
            </Link>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-white lg:h-[calc(100dvh-73px)] lg:min-h-0 lg:overflow-hidden">

      {overBudgetPopupOpen && (pendingOverBudgetAction || (cart && cart.totalAmount > cart.budget && !budgetApprovedInSession)) && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Over budget confirmation"
          onClick={() => {
            setOverBudgetPopupOpen(false);
            setPendingOverBudgetAction(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-[22px] border border-[#e5e7eb] bg-white p-6 shadow-xl"
          >
            <p className="font-mono-label text-xs uppercase text-[#b30000]">GOING OVER BUDGET</p>
            <h2 className="mt-2 font-display text-2xl text-[#17171c]">
              You want to go over budget?
            </h2>
            <p className="mt-2 text-sm text-[#616161]">
              {pendingOverBudgetAction ? (
                <>
                  Adding{" "}
                  <strong>{pendingOverBudgetAction.dishName || "this item"}</strong> brings your
                  cart total to{" "}
                  <strong>₹{pendingOverBudgetAction.projectedTotal ?? cart?.totalAmount ?? 0}</strong>
                  , exceeding your{" "}
                  <strong>₹{pendingOverBudgetAction.budget ?? cart?.budget ?? 0}</strong> budget.
                  Press Yes to add it and approve over-budget items for this cart.
                </>
              ) : (
                <>
                  Your cart total (<strong>₹{cart?.totalAmount ?? 0}</strong>) exceeds your{" "}
                  <strong>₹{cart?.budget ?? 0}</strong> budget. Press Yes to approve going over
                  budget for this cart.
                </>
              )}
            </p>
            <div className="mt-6 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  setOverBudgetPopupOpen(false);
                  setPendingOverBudgetAction(null);
                }}
                className="btn-pill-outline flex-1"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const pending = pendingOverBudgetAction;
                  setOverBudgetPopupOpen(false);
                  setPendingOverBudgetAction(null);
                  setBudgetApprovedInSession(true);
                  if (pending) {
                    const actionForQuick =
                      pending.action === "swap" ? "add" : pending.action;
                    await handleQuickCart(pending.dishId, actionForQuick, pending.quantity, true);
                  } else {
                    sendMessage(
                      { text: "Yes, I approve going over budget." },
                      { body: { sessionId, budgetApprovedByButton: true } }
                    );
                  }
                }}
                className="btn-primary flex-1"
              >
                Yes
              </button>
            </div>
          </div>
        </div>
      )}

      {orderPlacedModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="order-placed-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
        >
          <div className="cart-item-enter w-full max-w-sm rounded-[22px] border border-[#e5e7eb] bg-white p-6 shadow-2xl">
            <p className="font-mono-label text-[11px] uppercase text-[#003c33]">
              ORDER PLACED · {orderPlacedModal.id}
            </p>
            <h3 id="order-placed-title" className="mt-1.5 font-display text-2xl text-[#17171c]">
              Your order is confirmed!
            </h3>
            <p className="mt-2 text-sm text-[#616161]">
              <strong>{orderPlacedModal.restaurantName}</strong> has received your order. Estimated
              delivery in <strong>{orderPlacedModal.etaMinutes} min</strong>
              {orderPlacedModal.totalAmount ? ` · Total ₹${orderPlacedModal.totalAmount}` : ""}.
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setOrderPlacedModal(null)}
                className="btn-pill-outline text-xs"
              >
                Go Back
              </button>
              <Link
                href="/orders"
                onClick={() => setOrderPlacedModal(null)}
                className="btn-primary text-xs"
              >
                View Order
              </Link>
            </div>
          </div>
        </div>
      )}

      <div className="mx-auto grid w-full max-w-6xl flex-1 gap-6 px-4 py-4 sm:px-6 lg:min-h-0 lg:grid-cols-3">
        {/* Chat Column */}
        <section className="flex flex-col rounded-[22px] border border-[#e5e7eb] bg-white lg:col-span-2 lg:min-h-0 lg:overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e5e7eb] px-5 py-4 sm:px-6">
            <div>
              <p className="font-mono-label text-xs uppercase text-[#75758a]">TWIGGY GENIE</p>
              <h1 className="text-lg font-medium text-[#17171c]">Order Assistant</h1>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={startNewChat}
                className="btn-pill-outline flex items-center gap-1.5 text-xs"
                title="Start a new chat"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                New Chat
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !showBrowse;
                  setShowBrowse(next);
                  if (next) loadRestaurants();
                }}
                className="btn-pill-outline flex items-center gap-1.5 text-xs"
              >
                <Store className="h-3.5 w-3.5" />
                Browse Menu
                {showBrowse ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>

          {/* Collapsible Restaurant & Dish Cards (smooth slide down & slide up) */}
          <div
            aria-hidden={!showBrowse}
            className={`browse-drawer shrink-0 ${showBrowse ? "browse-drawer-open" : ""}`}
          >
            <div className="browse-drawer-inner">
              <div className="max-h-[55vh] overflow-y-auto border-b border-[#e5e7eb] bg-[#eeece7]/50 p-4 sm:p-6 lg:max-h-[420px]">
              {!selectedRest && (
                <div className="mb-4 space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex min-w-[200px] flex-1 items-center gap-2 rounded-full border border-[#d1d5db] bg-white px-3.5 py-2">
                      <Search className="h-4 w-4 shrink-0 text-[#75758a]" />
                      <input
                        type="text"
                        value={browseQuery}
                        onChange={(e) => setBrowseQuery(e.target.value)}
                        placeholder="Search dishes across restaurants (e.g. dosa, biryani, paneer)..."
                        className="w-full bg-transparent text-xs text-[#17171c] outline-none placeholder:text-[#75758a]"
                      />
                      {browseQuery && (
                        <button
                          type="button"
                          onClick={() => setBrowseQuery("")}
                          className="rounded-full p-0.5 text-[#75758a] hover:bg-[#eeece7] hover:text-[#17171c]"
                          aria-label="Clear search"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowBrowseFilters((v) => !v)}
                      aria-expanded={showBrowseFilters}
                      className={`flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-medium transition-colors ${
                        showBrowseFilters || activeFilterCount > 0
                          ? "border-[#17171c] bg-[#17171c] text-white"
                          : "border-[#d1d5db] bg-white text-[#17171c] hover:border-[#17171c]"
                      }`}
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                      <span>Filter{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}</span>
                    </button>

                    <div className="relative flex items-center rounded-full border border-[#d1d5db] bg-white px-3 py-1.5 text-xs text-[#17171c] hover:border-[#17171c]">
                      <ArrowUpDown className="mr-1.5 h-3.5 w-3.5 shrink-0 text-[#75758a]" />
                      <select
                        aria-label="Sort browse menu"
                        value={browseSort}
                        onChange={(e) =>
                          setBrowseSort(e.target.value as "default" | "eta" | "price_asc" | "price_desc")
                        }
                        className="cursor-pointer bg-transparent pr-1 text-xs font-medium text-[#17171c] outline-none"
                      >
                        <option value="default">Sort: Default</option>
                        <option value="eta">Delivery time (fastest)</option>
                        <option value="price_asc">Price: Low to High</option>
                        <option value="price_desc">Price: High to Low</option>
                      </select>
                    </div>
                  </div>

                  {showBrowseFilters && (
                    <div className="rounded-[14px] border border-[#e5e7eb] bg-white p-3.5 text-xs shadow-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
                        <span className="font-mono-label text-[11px] uppercase text-[#75758a]">
                          Filter Menu
                        </span>
                        {activeFilterCount > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setBrowseMaxPrice(null);
                              setBrowseMaxEta(null);
                              setBrowseExcludedAllergens([]);
                            }}
                            className="text-[11px] font-medium text-[#1863dc] hover:underline"
                          >
                            Clear filters
                          </button>
                        )}
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <p className="mb-1.5 font-medium text-[#17171c]">Max Price</p>
                          <div className="flex flex-wrap gap-1.5">
                            {[null, 150, 250, 350, 500].map((val) => (
                              <button
                                key={val ?? "any"}
                                type="button"
                                onClick={() => setBrowseMaxPrice(val)}
                                className={`rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
                                  browseMaxPrice === val
                                    ? "border-[#17171c] bg-[#17171c] text-white"
                                    : "border-[#d1d5db] bg-white text-[#17171c] hover:border-[#17171c]"
                                }`}
                              >
                                {val == null ? "Any" : `≤ ₹${val}`}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <p className="mb-1.5 font-medium text-[#17171c]">Max Delivery Time</p>
                          <div className="flex flex-wrap gap-1.5">
                            {[null, 25, 35, 45].map((val) => (
                              <button
                                key={val ?? "any"}
                                type="button"
                                onClick={() => setBrowseMaxEta(val)}
                                className={`rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
                                  browseMaxEta === val
                                    ? "border-[#17171c] bg-[#17171c] text-white"
                                    : "border-[#d1d5db] bg-white text-[#17171c] hover:border-[#17171c]"
                                }`}
                              >
                                {val == null ? "Any" : `≤ ${val}m`}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="mt-3">
                        <p className="mb-1.5 font-medium text-[#17171c]">Exclude Allergens</p>
                        <div className="flex flex-wrap gap-1.5">
                          {["peanut", "dairy", "gluten", "egg", "soy", "tree_nut", "shellfish", "sesame"].map(
                            (alg) => {
                              const active = browseExcludedAllergens.includes(alg);
                              return (
                                <button
                                  key={alg}
                                  type="button"
                                  onClick={() =>
                                    setBrowseExcludedAllergens((prev) =>
                                      active ? prev.filter((x) => x !== alg) : [...prev, alg]
                                    )
                                  }
                                  className={`rounded-full border px-2.5 py-1 text-[11px] capitalize transition-colors ${
                                    active
                                      ? "border-[#b30000] bg-[#b30000] text-white"
                                      : "border-[#d1d5db] bg-white text-[#17171c] hover:border-[#17171c]"
                                  }`}
                                >
                                  {alg.replace("_", " ")}
                                </button>
                              );
                            }
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {cartToast && (
                <div
                  role="status"
                  aria-live="polite"
                  className="pointer-events-none fixed bottom-6 left-1/2 z-[80] -translate-x-1/2 rounded-full bg-[#17171c] px-4 py-2 text-xs font-medium text-white shadow-lg"
                >
                  {cartToast}
                </div>
              )}

              {cartActionError && (
                <div className="mb-3 flex items-center justify-between rounded-[10px] bg-[#b30000]/10 px-3 py-2 text-xs text-[#b30000]">
                  <span>{cartActionError}</span>
                  <button
                    type="button"
                    onClick={() => setCartActionError(null)}
                    className="ml-2 font-semibold underline"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {selectedRest ? (
                <div>
                  <div className="mb-3 flex items-center justify-between">
                    <p className="text-sm font-medium text-[#17171c]">
                      {selectedRest.name} · Safe Menu
                    </p>
                    <button
                      type="button"
                      onClick={handleBackToAllRestaurants}
                      className="rounded-full bg-[#17171c] px-5 py-2 text-xs font-medium text-white transition-opacity hover:opacity-90"
                    >
                      ← All restaurants
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                    {filteredDishes.map((d, idx) => {
                      const img = getDishImage(d.name, selectedRest.cuisine);
                      const isUnavailable = selectedRest.isOpenNow === false;
                      const allergens = d.allergens ?? [];
                      const hasGluten = allergens.some((a) =>
                        ["gluten", "bread", "wheat"].includes(a.toLowerCase())
                      );
                      const dietLabel =
                        d.vegType === "veg"
                          ? d.jainFriendly
                            ? "Veg · Jain"
                            : "Veg"
                          : d.vegType === "egg"
                            ? "Eggetarian"
                            : "Non-Veg";
                      const cartQty =
                        cart?.items.find((i) => i.dishId === d.id)?.quantity ?? 0;
                      const isDishBusy = cartBusyDishId === d.id;
                      return (
                        <div
                          key={d.id}
                          className={isUnavailable ? "rounded-[14px]" : "tilt-card rounded-[14px]"}
                        >
                          <div
                            role="button"
                            tabIndex={isUnavailable ? -1 : 0}
                            aria-disabled={isUnavailable}
                            onClick={() => {
                              if (isUnavailable || isDishBusy) return;
                              handleQuickCart(d.id, "add", 1);
                            }}
                            onKeyDown={(e) => {
                              if (isUnavailable || isDishBusy) return;
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                handleQuickCart(d.id, "add", 1);
                              }
                            }}
                            style={
                              showBrowse && !browseSwitching
                                ? { animationDelay: `${Math.min(idx, 12) * 35}ms` }
                                : undefined
                            }
                            className={`${showBrowse && !browseSwitching ? "browse-card-enter " : ""}group relative aspect-[4/5] w-full overflow-hidden rounded-[14px] border border-white/25 text-left ${
                              isUnavailable ? "cursor-not-allowed opacity-75" : "cursor-pointer hover:border-white/60"
                            }`}
                          >
                            <Image
                              src={img.src}
                              alt={img.alt}
                              fill
                              unoptimized
                              loading="lazy"
                              sizes="(max-width: 640px) 90vw, 320px"
                              onError={(e) => {
                                const el = e.currentTarget;
                                if (el.dataset.fbApplied) return;
                                el.dataset.fbApplied = "1";
                                el.src = img.fallbackSrc;
                              }}
                              className={`card-img-zoom object-cover ${
                                isUnavailable ? "grayscale" : ""
                              }`}
                            />
                            {isUnavailable && (
                              <span className="absolute left-2 top-2 rounded-full bg-black/75 px-2 py-0.5 text-[10px] font-medium text-white">
                                Closed
                              </span>
                            )}
                            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/85 via-black/40 to-transparent transition-opacity duration-500 group-hover:opacity-0" />
                            <div className="pointer-events-none absolute bottom-2.5 left-2.5 right-14 text-white transition-opacity duration-500 group-hover:opacity-0">
                              <p className="truncate text-xs font-medium drop-shadow-sm">{d.name}</p>
                              <p className="mt-0.5 text-[11px] text-white/85">
                                ₹{d.price} · {d.etaMinutes}m
                              </p>
                            </div>
                            <div className="glass-hover-panel pointer-events-none absolute inset-x-1.5 bottom-1.5 rounded-[10px] p-2.5 pr-14 text-[10px] leading-tight text-white opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100">
                              <p className="truncate text-xs font-semibold">{d.name}</p>
                              <p className="mt-0.5 text-[11px] text-white/90">
                                ₹{d.price} · {d.etaMinutes}m
                              </p>
                              <div className="mt-1 flex flex-wrap items-center gap-1 font-medium">
                                <span>{dietLabel}</span>
                                <span className="text-white/50">·</span>
                                <span>{hasGluten ? "Contains Gluten" : "Gluten-Free"}</span>
                              </div>
                              <p className="mt-0.5 text-white/80">
                                {allergens.length > 0
                                  ? `Allergens: ${allergens.join(", ")}`
                                  : "No listed allergens"}
                              </p>
                              <p className="mt-0.5 text-white/75">Spice {d.spiceLevel}/5</p>
                            </div>

                            {/* Quick Add-to-Cart Orb Control (hidden on greyed-out unavailable dishes) */}
                            {!isUnavailable && (
                              <div
                                className="absolute bottom-2.5 right-2.5 z-30 flex items-center gap-1.5"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {cartQty === 0 ? (
                                  <button
                                    type="button"
                                    aria-label="Add dish"
                                    disabled={isDishBusy}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleQuickCart(d.id, "add", 1);
                                    }}
                                    className="orb-btn"
                                  >
                                    +
                                  </button>
                                ) : (
                                  <div className="flex items-center gap-1 rounded-full bg-black/55 px-1.5 py-1 backdrop-blur-md">
                                    <button
                                      type="button"
                                      aria-label="Remove one"
                                      disabled={isDishBusy}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (cartQty <= 1) {
                                          handleQuickCart(d.id, "remove", 0);
                                        } else {
                                          handleQuickCart(d.id, "set_quantity", cartQty - 1);
                                        }
                                      }}
                                      className="orb-btn !h-7 !w-7 !text-base"
                                    >
                                      −
                                    </button>
                                    <span className="min-w-[18px] text-center text-xs font-semibold text-white">
                                      {cartQty}
                                    </span>
                                    <button
                                      type="button"
                                      aria-label="Add dish"
                                      disabled={isDishBusy}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleQuickCart(d.id, "add", 1);
                                      }}
                                      className="orb-btn !h-7 !w-7 !text-base"
                                    >
                                      +
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                          {!isUnavailable && <span className="card-shine" aria-hidden="true" />}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : browseQuery.trim() ? (
                <div>
                  <p className="mb-3 text-xs font-medium text-[#75758a]">
                    {browseSearching
                      ? `Searching dishes for "${browseQuery.trim()}"...`
                      : `${filteredBrowseDishMatches.length} safe dish${filteredBrowseDishMatches.length === 1 ? "" : "es"} matching "${browseQuery.trim()}"`}
                  </p>
                  {!browseSearching && filteredBrowseDishMatches.length === 0 ? (
                    <p className="rounded-[12px] border border-[#e5e7eb] bg-white p-4 text-center text-xs text-[#616161]">
                      No safe dishes found for &ldquo;{browseQuery.trim()}&rdquo; with the selected filters.
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                      {filteredBrowseDishMatches.map((d) => {
                        const img = getDishImage(d.name, d.cuisine);
                        const isUnavailable = d.isOpenNow === false;
                        const allergens = d.allergens ?? [];
                        const hasGluten = allergens.some((a) =>
                          ["gluten", "bread", "wheat"].includes(a.toLowerCase())
                        );
                        const dietLabel =
                          d.vegType === "veg"
                            ? d.jainFriendly
                              ? "Veg · Jain"
                              : "Veg"
                            : d.vegType === "egg"
                              ? "Eggetarian"
                              : "Non-Veg";
                        const cartQty =
                          cart?.items.find((i) => i.dishId === d.id)?.quantity ?? 0;
                        const isDishBusy = cartBusyDishId === d.id;
                        return (
                          <div
                            key={`${d.restaurantId}-${d.id}`}
                            role="button"
                            tabIndex={isUnavailable ? -1 : 0}
                            aria-disabled={isUnavailable}
                            onClick={() => {
                              if (isUnavailable || isDishBusy) return;
                              handleQuickCart(d.id, "add", 1);
                            }}
                            onKeyDown={(e) => {
                              if (isUnavailable || isDishBusy) return;
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                handleQuickCart(d.id, "add", 1);
                              }
                            }}
                            className={`${isUnavailable ? "cursor-not-allowed opacity-75" : "tilt-card cursor-pointer hover:border-white/60"} group relative aspect-[4/5] w-full overflow-hidden rounded-[14px] border border-white/25 text-left`}
                          >
                            <Image
                              src={img.src}
                              alt={img.alt}
                              fill
                              unoptimized
                              loading="lazy"
                              sizes="(max-width: 640px) 90vw, 320px"
                              onError={(e) => {
                                const el = e.currentTarget;
                                if (el.dataset.fbApplied) return;
                                el.dataset.fbApplied = "1";
                                el.src = img.fallbackSrc;
                              }}
                              className={`card-img-zoom object-cover ${
                                isUnavailable ? "grayscale" : ""
                              }`}
                            />
                            {isUnavailable && (
                              <span className="absolute left-2 top-2 rounded-full bg-black/75 px-2 py-0.5 text-[10px] font-medium text-white">
                                Closed
                              </span>
                            )}
                            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-black/85 via-black/45 to-transparent transition-opacity duration-500 group-hover:opacity-0" />
                            <div className="pointer-events-none absolute bottom-2.5 left-2.5 right-14 text-white transition-opacity duration-500 group-hover:opacity-0">
                              <p className="truncate text-xs font-medium drop-shadow-sm">{d.name}</p>
                              <p className="truncate text-[10px] text-white/80">{d.restaurantName}</p>
                              <p className="mt-0.5 text-[11px] text-white/85">
                                ₹{d.price} · {d.etaMinutes}m
                              </p>
                            </div>
                            <div className="glass-hover-panel pointer-events-none absolute inset-x-1.5 bottom-1.5 rounded-[10px] p-2.5 pr-14 text-[10px] leading-tight text-white opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100">
                              <p className="truncate text-xs font-semibold">{d.name}</p>
                              <p className="truncate text-[10px] text-white/85">{d.restaurantName}</p>
                              <p className="mt-0.5 text-[11px] text-white/90">
                                ₹{d.price} · {d.etaMinutes}m
                              </p>
                              <div className="mt-1 flex flex-wrap items-center gap-1 font-medium">
                                <span>{dietLabel}</span>
                                <span className="text-white/50">·</span>
                                <span>{hasGluten ? "Contains Gluten" : "Gluten-Free"}</span>
                              </div>
                              <p className="mt-0.5 text-white/80">
                                {allergens.length > 0
                                  ? `Allergens: ${allergens.join(", ")}`
                                  : "No listed allergens"}
                              </p>
                              <p className="mt-0.5 text-white/75">Spice {d.spiceLevel}/5</p>
                            </div>

                            {/* Quick Add-to-Cart Orb Control (hidden on greyed-out unavailable dishes) */}
                            {!isUnavailable && (
                              <div
                                className="absolute bottom-2.5 right-2.5 z-30 flex items-center gap-1.5"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {cartQty === 0 ? (
                                  <button
                                    type="button"
                                    aria-label="Add dish"
                                    disabled={isDishBusy}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleQuickCart(d.id, "add", 1);
                                    }}
                                    className="orb-btn"
                                  >
                                    +
                                  </button>
                                ) : (
                                  <div className="flex items-center gap-1 rounded-full bg-black/55 px-1.5 py-1 backdrop-blur-md">
                                    <button
                                      type="button"
                                      aria-label="Remove one"
                                      disabled={isDishBusy}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (cartQty <= 1) {
                                          handleQuickCart(d.id, "remove", 0);
                                        } else {
                                          handleQuickCart(d.id, "set_quantity", cartQty - 1);
                                        }
                                      }}
                                      className="orb-btn !h-7 !w-7 !text-base"
                                    >
                                      −
                                    </button>
                                    <span className="min-w-[18px] text-center text-xs font-semibold text-white">
                                      {cartQty}
                                    </span>
                                    <button
                                      type="button"
                                      aria-label="Add dish"
                                      disabled={isDishBusy}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleQuickCart(d.id, "add", 1);
                                      }}
                                      className="orb-btn !h-7 !w-7 !text-base"
                                    >
                                      +
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}
                            {!isUnavailable && <span className="card-shine" aria-hidden="true" />}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                filteredRestaurants.length === 0 ? (
                  <div className="rounded-[14px] border border-[#e5e7eb] bg-white p-6 text-center text-xs text-[#616161]">
                    No restaurants match your current filters.{" "}
                    <button
                      type="button"
                      onClick={() => {
                        setBrowseMaxPrice(null);
                        setBrowseMaxEta(null);
                        setBrowseExcludedAllergens([]);
                      }}
                      className="font-medium text-[#1863dc] underline"
                    >
                      Clear filters
                    </button>
                  </div>
                ) : (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredRestaurants.map((r, idx) => {
                    const img = getRestaurantImage(r.id, r.name, r.cuisine);
                    const isClosed = r.isOpenNow === false;
                    return (
                      <div
                        key={r.id}
                        className={isClosed ? "rounded-[14px]" : "tilt-card rounded-[14px]"}
                      >
                        <button
                          type="button"
                          onClick={() => openRestaurantMenu(r)}
                          style={showBrowse ? { animationDelay: `${Math.min(idx, 12) * 35}ms` } : undefined}
                          className={`${showBrowse ? "browse-card-enter " : ""}group relative aspect-[4/5] w-full overflow-hidden rounded-[14px] border border-white/25 text-left hover:border-white/60`}
                        >
                          <Image
                            src={img.src}
                            alt={`${r.name} (${r.cuisine})`}
                            fill
                            unoptimized
                            loading="lazy"
                            sizes="(max-width: 640px) 90vw, 260px"
                            onError={(e) => {
                              const el = e.currentTarget;
                              if (el.dataset.fbApplied) return;
                              el.dataset.fbApplied = "1";
                              el.src = img.fallbackSrc;
                            }}
                            className={`card-img-zoom object-cover ${
                              isClosed ? "grayscale opacity-75" : ""
                            }`}
                          />
                          {isClosed && (
                            <span className="absolute left-2 top-2 rounded-full bg-black/75 px-2 py-0.5 text-[10px] font-medium text-white">
                              Closed
                            </span>
                          )}
                          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/85 via-black/40 to-transparent transition-opacity duration-500 group-hover:opacity-0" />
                          <div className="pointer-events-none absolute inset-x-2.5 bottom-2.5 text-white transition-opacity duration-500 group-hover:opacity-0">
                            <p className="truncate text-xs font-medium drop-shadow-sm">{r.name}</p>
                            <p className="mt-0.5 text-[11px] text-white/85">
                              {r.cuisine} · ★{r.rating} · {r.etaMinutes}m
                            </p>
                          </div>
                          <div className="glass-hover-panel pointer-events-none absolute inset-x-1.5 bottom-1.5 rounded-[10px] p-2.5 text-[10px] leading-tight text-white opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100">
                            <p className="truncate text-xs font-semibold">{r.name}</p>
                            <p className="mt-0.5 text-white/90">{r.cuisine}</p>
                            <p className="mt-0.5 text-white/80">
                              ★{r.rating} · {r.etaMinutes}m · {isClosed ? "Closed" : "Open now"}
                            </p>
                          </div>
                        </button>
                        {!isClosed && <span className="card-shine" aria-hidden="true" />}
                      </div>
                    );
                  })}
                </div>
                )
              )}
              </div>
            </div>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto p-5 sm:p-6 lg:min-h-0">
            {messages.length === 0 && (
              <div className="rounded-[16px] bg-[#eeece7] p-6 text-sm text-[#212121]">
                <p className="font-medium text-[#17171c]">Try asking Twiggy Genie:</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {[
                    "Order something spicy under ₹300 that arrives in 30 minutes",
                    "I want Jain dinner from a top-rated restaurant",
                    "Kuch spicy aur sasta mangwa do under 250",
                  ].map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => setInput(prompt)}
                      className="rounded-full border border-[#d9d9dd] bg-white px-3 py-1.5 text-xs hover:border-[#17171c]"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m, msgIdx) => {
              const textParts = m.parts.filter(
                (part): part is { type: "text"; text: string } => part.type === "text"
              );
              const isLastMsg = msgIdx === messages.length - 1;
              const isWorkingOnTools =
                m.role === "assistant" &&
                textParts.length === 0 &&
                isLastMsg &&
                (status === "streaming" || status === "submitted");

              if (m.role === "assistant" && textParts.length === 0 && !isWorkingOnTools) {
                return null;
              }

              const prevUserMsg =
                msgIdx > 0 && messages[msgIdx - 1]?.role === "user"
                  ? messages[msgIdx - 1]
                  : null;
              const prevUserText = prevUserMsg
                ? prevUserMsg.parts
                    .filter((p): p is { type: "text"; text: string } => p.type === "text")
                    .map((p) => p.text)
                    .join(" ")
                : "";
              const prevAssistantMsg =
                msgIdx > 1 && messages[msgIdx - 2]?.role === "assistant"
                  ? messages[msgIdx - 2]
                  : null;
              const prevHadPreview = Boolean(
                prevAssistantMsg?.parts.some(
                  (p) =>
                    isToolUIPart(p) &&
                    ((p as { toolName?: string }).toolName === "preview_order" ||
                      p.type === "tool-preview_order")
                )
              );
              const isPlacingOrder =
                m.parts.some(
                  (p) =>
                    isToolUIPart(p) &&
                    ((p as { toolName?: string }).toolName === "place_order" ||
                      p.type === "tool-place_order")
                ) ||
                (Boolean(cart && cart.items.length > 0) &&
                  prevHadPreview &&
                  /\b(yes|yeah|yep|haan|han|ok|okay|theek|thik|confirm|place\s*order|kar\s*do|kardo|kar\s*de|karde)\b/i.test(
                    prevUserText
                  ));
              const activeToolPart = [...m.parts]
                .reverse()
                .find((p) => isToolUIPart(p)) as
                | { type: string; toolName?: string }
                | undefined;
              const activeToolName =
                activeToolPart?.toolName ||
                (activeToolPart?.type?.startsWith("tool-")
                  ? activeToolPart.type.slice(5)
                  : undefined);
              const toolStatusMap: Record<string, string> = {
                search_restaurants: "Searching restaurants...",
                get_menu: "Checking menu...",
                add_to_cart: "Updating cart...",
                view_cart: "Checking cart...",
                preview_order: "Preparing preview...",
                place_order: "Ordering...",
              };
              const thinkingLabel = isPlacingOrder
                ? "Ordering..."
                : (activeToolName && toolStatusMap[activeToolName]) || "Preparing to larp...";

              const searchCards: Array<{
                id: string;
                name: string;
                price: number;
                spiceLevel: number;
                etaMinutes: number;
                restaurantName: string;
                cuisine: string;
              }> = [];
              if (m.role === "assistant") {
                for (const part of m.parts) {
                  if (!isToolUIPart(part) || part.state !== "output-available") continue;
                  const out = part.output as {
                    ok?: boolean;
                    data?: {
                      restaurants?: Array<{
                        name: string;
                        cuisine: string;
                        etaMinutes: number;
                        topSafeDishes?: Array<{
                          id: string;
                          name: string;
                          price: number;
                          spiceLevel: number;
                          etaMinutes?: number;
                        }>;
                      }>;
                      restaurant?: { name: string; cuisine: string };
                      dishes?: Array<{
                        id: string;
                        name: string;
                        price: number;
                        spiceLevel: number;
                        etaMinutes: number;
                      }>;
                    };
                  };
                  if (!out?.ok || !out?.data) continue;
                  if (part.type === "tool-search_restaurants" && out.data.restaurants) {
                    for (const r of out.data.restaurants) {
                      for (const d of r.topSafeDishes ?? []) {
                        if (searchCards.length >= 6) break;
                        if (searchCards.some((x) => x.id === d.id)) continue;
                        searchCards.push({
                          id: d.id,
                          name: d.name,
                          price: d.price,
                          spiceLevel: d.spiceLevel,
                          etaMinutes: d.etaMinutes ?? r.etaMinutes,
                          restaurantName: r.name,
                          cuisine: r.cuisine,
                        });
                      }
                    }
                  } else if (part.type === "tool-get_menu" && out.data.dishes && out.data.restaurant) {
                    for (const d of out.data.dishes) {
                      if (searchCards.length >= 6) break;
                      if (searchCards.some((x) => x.id === d.id)) continue;
                      searchCards.push({
                        id: d.id,
                        name: d.name,
                        price: d.price,
                        spiceLevel: d.spiceLevel,
                        etaMinutes: d.etaMinutes,
                        restaurantName: out.data.restaurant.name,
                        cuisine: out.data.restaurant.cuisine,
                      });
                    }
                  }
                }
              }

              return (
                <div
                  key={m.id}
                  className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
                >
                  {searchCards.length > 0 && (
                    <div className="mb-2 grid w-full max-w-[92%] grid-cols-2 gap-2 sm:grid-cols-3">
                      {searchCards.map((d) => {
                        const img = getDishImage(d.name, d.cuisine);
                        const isDishBusy = cartBusyDishId === d.id;
                        return (
                          <div
                            key={d.id}
                            className="cart-item-enter relative overflow-hidden rounded-[12px] border border-[#e5e7eb] bg-white shadow-xs"
                          >
                            <div className="relative h-24 w-full">
                              <Image
                                src={img.src}
                                alt={img.alt}
                                fill
                                unoptimized
                                loading="lazy"
                                sizes="180px"
                                onError={(e) => {
                                  const el = e.currentTarget;
                                  if (el.dataset.fbApplied) return;
                                  el.dataset.fbApplied = "1";
                                  el.src = img.fallbackSrc;
                                }}
                                className="object-cover"
                              />
                              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/75 to-transparent" />
                              <button
                                type="button"
                                aria-label="Add dish"
                                disabled={isDishBusy}
                                onClick={() => handleQuickCart(d.id, "add", 1)}
                                className="orb-btn absolute bottom-1.5 right-1.5 !h-7 !w-7 !text-base"
                              >
                                +
                              </button>
                            </div>
                            <div className="p-2">
                              <p className="truncate text-xs font-medium text-[#17171c]">{d.name}</p>
                              <p className="truncate text-[10px] text-[#75758a]">{d.restaurantName}</p>
                              <p className="mt-0.5 text-[11px] font-medium text-[#17171c]">
                                ₹{d.price} · {d.etaMinutes}m · Spice {d.spiceLevel}/5
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  <div
                    className={`max-w-[85%] rounded-[16px] px-4 py-3 text-sm leading-relaxed ${
                      m.role === "user"
                        ? "bg-[#17171c] text-white"
                        : isWorkingOnTools
                        ? "finding-glow border border-[#003c33]/25 bg-[#edfce9]/50 text-[#003c33]"
                        : "border border-[#e5e7eb] bg-[#ffffff] text-[#212121]"
                    }`}
                  >
                    {isWorkingOnTools ? (
                      <span className="text-xs font-medium">{thinkingLabel}</span>
                    ) : m.role === "assistant" ? (
                      textParts.map((part, idx) => (
                        <FormattedMessage key={idx} text={part.text} />
                      ))
                    ) : (
                      textParts.map((part, idx) => (
                        <div key={idx} className="whitespace-pre-wrap">
                          {part.text}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}

            {(status === "submitted" ||
              (status === "streaming" &&
                messages[messages.length - 1]?.role === "user")) && (() => {
              const lastUser = messages[messages.length - 1];
              const lastUserText =
                lastUser?.role === "user"
                  ? lastUser.parts
                      .filter((p): p is { type: "text"; text: string } => p.type === "text")
                      .map((p) => p.text)
                      .join(" ")
                  : "";
              const prevAsst =
                messages.length >= 2 && messages[messages.length - 2]?.role === "assistant"
                  ? messages[messages.length - 2]
                  : null;
              const prevHadOrderPreview = Boolean(
                prevAsst?.parts.some(
                  (p) =>
                    isToolUIPart(p) &&
                    ((p as { toolName?: string }).toolName === "preview_order" ||
                      p.type === "tool-preview_order")
                )
              );
              const isOrderingNow =
                Boolean(cart && cart.items.length > 0) &&
                prevHadOrderPreview &&
                /\b(yes|yeah|yep|haan|han|ok|okay|theek|thik|confirm|place\s*order|kar\s*do|kardo|kar\s*de|karde)\b/i.test(
                  lastUserText
                );
              return (
                <div className="flex items-start">
                  <div className="finding-glow max-w-[85%] rounded-[16px] border border-[#003c33]/25 bg-[#edfce9]/50 px-4 py-3 text-xs font-medium text-[#003c33]">
                    {isOrderingNow ? "Ordering..." : "Preparing to larp..."}
                  </div>
                </div>
              );
            })()}
            {(chatTimeoutError || error || micError) && (
              <div role="alert" className="rounded-[8px] bg-[#b30000]/10 px-4 py-2 text-xs text-[#b30000]">
                {chatTimeoutError || error?.message || micError}
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <form
            onSubmit={handleSend}
            className="flex items-end gap-2 border-t border-[#e5e7eb] p-4"
          >
            <button
              type="button"
              onClick={toggleMic}
              className={`mb-0.5 touch-manipulation rounded-full border p-2.5 transition-[border-color,background-color,box-shadow,transform] duration-200 active:scale-95 ${
                micOn
                  ? "border-[#16a34a] bg-[#16a34a]/15 text-[#15803d] shadow-[0_0_14px_rgba(22,163,74,0.45)]"
                  : "border-[#d9d9dd] bg-white text-[#616161] hover:border-[#17171c]"
              }`}
              aria-label={micOn ? "Mute microphone" : "Unmute microphone for live transcription"}
              title={
                micOn
                  ? "Mic is live (English, Hindi, Hinglish) — click to mute"
                  : "Mic muted — click to start live Gemini transcription"
              }
            >
              {micOn ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
            </button>
            <div className="flex flex-1 items-center rounded-[20px] border border-[#d9d9dd] px-3.5 py-1.5 focus-within:border-[#9b60aa]">
              <textarea
                ref={textareaRef}
                rows={1}
                value={input}
                onChange={(e) => {
                  committedTextRef.current = e.target.value;
                  interimTextRef.current = "";
                  setInput(e.target.value);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder={
                  micOn
                    ? "Listening live (English / Hindi / Hinglish)..."
                    : "Ask Genie to find food, swap dishes, or confirm your order..."
                }
                className="max-h-42 min-h-[28px] w-full resize-none overflow-y-auto border-0 bg-transparent px-0.5 py-1 text-sm leading-relaxed focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={status === "streaming" || status === "submitted" || !input.trim()}
              className="btn-primary mb-0.5 flex items-center gap-1.5"
            >
              <Send className="h-3.5 w-3.5" />
              Send
            </button>
          </form>
        </section>

        {/* Live Cart / Live Order Status Panel */}
        <aside className="flex flex-col rounded-[22px] bg-[#eeece7] p-6 transition-[background-color,box-shadow] duration-300 lg:min-h-0 lg:overflow-y-auto">
          <p className="font-mono-label text-xs uppercase text-[#75758a]">
            {activeOrder && (!cart || cart.items.length === 0) ? "LIVE ORDER STATUS" : "LIVE CART"}
          </p>
          <h2 className="mt-1 text-xl text-[#17171c]">
            {cart?.restaurant
              ? cart.restaurant.name
              : activeOrder
                ? activeOrder.restaurantName
                : "Your Cart"}
          </h2>

          {activeOrder && (!cart || cart.items.length === 0) ? (
            (() => {
              const stages = ["PLACED", "CONFIRMED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];
              const stageLabels: Record<string, string> = {
                PLACED: "Order placed — waiting for kitchen",
                CONFIRMED: "Confirmed by kitchen",
                PREPARING: "Chef is preparing your food",
                OUT_FOR_DELIVERY: "Rider is on the way to you",
                DELIVERED: "Delivered",
              };
              const stageIdx = Math.max(0, stages.indexOf(activeOrder.status));
              const progressPct = Math.min(100, Math.round(((stageIdx + 1) / stages.length) * 100));
              return (
                <div className="mt-5 overflow-hidden rounded-[16px] bg-[#003c33] p-5 text-white shadow-inner">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-mono-label text-[11px] uppercase text-[#edfce9]">
                      {activeOrder.id} · {activeOrder.status.replaceAll("_", " ")}
                    </p>
                    <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-medium text-[#edfce9]">
                      ETA {activeOrder.etaMinutes}m
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm font-medium">
                    {stageLabels[activeOrder.status] ?? `${activeOrder.restaurantName} is preparing your order`}
                  </p>

                  {/* Stage progress bar */}
                  <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                    <div
                      className="h-full rounded-full bg-[#edfce9] transition-[width] duration-500 ease-out"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>

                  <div className="mt-4 flex items-center justify-center overflow-hidden rounded-[12px] bg-white p-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/delivery_rider_smooth.gif"
                      alt="Your order is on the way"
                      style={{ width: "100%", maxWidth: "342px" }}
                    />
                  </div>

                  {/* Vertical Delivery Status Timeline */}
                  <ol className="mt-4 space-y-2.5 border-t border-white/15 pt-4">
                    {[
                      { key: "PLACED", label: "Order Placed" },
                      { key: "CONFIRMED", label: "Confirmed by Kitchen" },
                      { key: "PREPARING", label: "Preparing Your Food" },
                      { key: "OUT_FOR_DELIVERY", label: "Out for Delivery" },
                      { key: "DELIVERED", label: "Delivered" },
                    ].map((step, i, arr) => {
                      const done = i < stageIdx;
                      const current = i === stageIdx;
                      return (
                        <li key={step.key} className="relative flex items-start gap-3">
                          {i < arr.length - 1 && (
                            <span
                              aria-hidden="true"
                              className={`absolute left-[7px] top-4 h-4 w-[2px] ${
                                done ? "bg-[#edfce9]" : "bg-white/20"
                              }`}
                            />
                          )}
                          <span
                            className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-[9px] font-bold ${
                              done
                                ? "border-[#edfce9] bg-[#edfce9] text-[#003c33]"
                                : current
                                  ? "border-[#ffad9b] bg-[#ff7759] text-white shadow-[0_0_10px_rgba(255,119,89,0.75)]"
                                  : "border-white/30 bg-transparent text-transparent"
                            }`}
                          >
                            {done ? "✓" : "•"}
                          </span>
                          <div className="flex flex-1 items-center justify-between text-xs">
                            <span
                              className={
                                current
                                  ? "font-semibold text-white"
                                  : done
                                    ? "text-[#edfce9]"
                                    : "text-white/45"
                              }
                            >
                              {step.label}
                            </span>
                            {current && (
                              <span className="font-mono-label text-[10px] uppercase text-[#ffad9b]">
                                Live
                              </span>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ol>

                  <div className="mt-4 flex items-center justify-between text-xs">
                    <span className="text-[#edfce9]">
                      {activeOrder.totalAmount ? `Total ₹${activeOrder.totalAmount}` : "Live updates active"}
                    </span>
                    <Link href="/orders" className="font-medium text-white underline">
                      Track Live →
                    </Link>
                  </div>
                </div>
              );
            })()
          ) : !cart || cart.items.length === 0 ? (
            <div className="mt-5 flex flex-col items-center rounded-[16px] bg-white/80 p-5 text-center">
              <div className="relative aspect-square w-36 overflow-hidden rounded-[12px]">
                <Image
                  src="/images/empty-cart.jpg"
                  alt="Your cart is empty"
                  fill
                  loading="lazy"
                  sizes="144px"
                  className="object-cover"
                />
              </div>
              <p className="mt-4 text-sm text-[#616161]">
                Your cart is empty. Ask Genie to add dishes or browse the menu!
              </p>
            </div>
          ) : (
            <div className="mt-4 flex min-h-0 flex-1 flex-col justify-between gap-4">
              <div className="max-h-[380px] space-y-3 overflow-y-auto border-b border-[#d9d9dd] pb-4 pr-1">
                {cart.items.map((item) => {
                  const restCuisine =
                    restaurants.find((r) => r.id === cart.restaurant?.id)?.cuisine ??
                    "North Indian";
                  const dishImg = getDishImage(item.name, restCuisine);
                  return (
                    <article key={item.dishId} className="cart-item-enter h-40">
                      <div className="tilt-card relative h-full w-full overflow-hidden rounded-[18px] border border-white/45 bg-white/15 shadow-[0_8px_24px_rgba(0,0,0,0.14),inset_0_1px_0_rgba(255,255,255,0.5)] backdrop-blur-md">
                        {/* Full-bleed dish photo */}
                        <Image
                          src={dishImg.src}
                          alt={dishImg.alt}
                          fill
                          unoptimized
                          loading="eager"
                          sizes="320px"
                          onError={(e) => {
                            const el = e.currentTarget;
                            if (el.dataset.fbApplied) return;
                            el.dataset.fbApplied = "1";
                            el.src = dishImg.fallbackSrc;
                          }}
                          className="object-cover"
                        />

                        {/* Subtle top scrim + diagonal glass sheen */}
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0"
                          style={{
                            background:
                              "linear-gradient(180deg, rgba(17,17,22,0.45) 0%, rgba(17,17,22,0.08) 48%, transparent 100%), linear-gradient(135deg, rgba(255,255,255,0.24) 0%, transparent 45%, rgba(255,255,255,0.08) 100%)",
                          }}
                        />

                        {/* Frosted glass top-left header with dish name, order count & price */}
                        <div className="relative z-10 m-2.5 flex items-start justify-between gap-2 rounded-[12px] border border-white/35 bg-black/25 px-3 py-2 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] backdrop-blur-md">
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold drop-shadow-xs">
                              {item.name}
                            </p>
                            <p className="font-mono-label mt-0.5 text-[10px] uppercase text-white/85">
                              {item.quantity} {item.quantity === 1 ? "order" : "orders"}
                            </p>
                          </div>
                          <span className="shrink-0 rounded-full border border-white/35 bg-white/20 px-2.5 py-0.5 text-xs font-semibold text-white backdrop-blur-sm">
                            ₹{item.lineTotal}
                          </span>
                        </div>
                        <span className="card-shine" aria-hidden="true" />
                      </div>
                    </article>
                  );
                })}
              </div>
              <div className="flex justify-between text-base font-medium text-[#17171c]">
                <span>Total</span>
                <span>₹{cart.totalAmount}</span>
              </div>
              <p className="text-xs text-[#616161]">
                Estimated delivery: <strong>{cart.etaMinutes} min</strong> · Budget: ₹{cart.budget}
              </p>
              {cart.unsafeItems && cart.unsafeItems.length > 0 && (
                <div
                  role="alert"
                  className="rounded-[8px] border border-[#b30000]/30 bg-[#ff7759]/20 p-3 text-xs text-[#b30000]"
                >
                  <p className="font-semibold">
                    Unsafe item{cart.unsafeItems.length > 1 ? "s" : ""} in cart for your current
                    profile (ordering blocked):
                  </p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4">
                    {cart.unsafeItems.map((u) => (
                      <li key={u.dishId}>
                        <strong>{u.name}</strong>: {u.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {cart.overBudget && (
                <div className="rounded-[8px] bg-[#ff7759]/20 p-3 text-xs text-[#b30000]">
                  Over your ₹{cart.budget} budget. Explicit approval required.
                </div>
              )}
              {cart.requiresHighValueConfirmation && (
                <div className="rounded-[8px] bg-[#17171c] p-3 text-xs text-[#ffad9b]">
                  Above ₹2,000: a second separate confirmation is required.
                </div>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
