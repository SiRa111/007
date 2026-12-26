"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, isToolUIPart } from "ai";
import { Mic, MicOff, Send, Store, ChevronDown, ChevronUp, RotateCcw, Search, X } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { tiltHandlers } from "@/components/TiltLink";
import { getDishImage, getRestaurantImage } from "@/lib/cuisine-images";

interface CartState {
  restaurant: { id: string; name: string; city: string; isOpenNow: boolean } | null;
  items: Array<{
    dishId: string;
    name: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }>;
  totalAmount: number;
  etaMinutes: number;
  budget: number;
  overBudget: boolean;
  requiresHighValueConfirmation: boolean;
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

  const [liveOrderStatus, setLiveOrderStatus] = useState<string | null>(null);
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
  const savedScrollYRef = useRef(0);
  const wasRestSelectedRef = useRef(false);
  const menuCacheRef = useRef<Record<string, DishCard[]>>({});
  const [budgetApprovedTotal, setBudgetApprovedTotal] = useState<number | null>(null);
  const [orderDispatched, setOrderDispatched] = useState<{
    orderId: string;
    restaurantName: string;
  } | null>(null);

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
        body: { sessionId },
      }),
    [sessionId]
  );

  const { messages, setMessages, sendMessage, status, error } = useChat({
    id: sessionId,
    transport,
    onFinish: ({ message }) => {
      refreshCart();
      for (const part of message.parts) {
        if (isToolUIPart(part) && part.state === "output-available") {
          const out = part.output as { ok?: boolean; data?: { order?: { id?: string; status?: string } } };
          if (out?.ok && out?.data?.order?.id) {
            startOrderSse(out.data.order.id);
            setOrderDispatched({
              orderId: out.data.order.id,
              restaurantName: cartRef.current?.restaurant?.name ?? "Kitchen",
            });
            setTimeout(() => {
              setOrderDispatched(null);
            }, 3400);
          }
        }
      }
    },
  });

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, status]);

  async function refreshCart() {
    const res = await fetch("/api/cart");
    if (res.ok) {
      setCart(await res.json());
    }
  }

  async function loadRestaurants() {
    if (restaurants.length > 0) return;
    const res = await fetch("/api/restaurants?onlyOpen=false&limit=20");
    if (res.ok) {
      const data = await res.json();
      const list: RestaurantCard[] = data.restaurants || [];
      setRestaurants(list);
      if (typeof window !== "undefined") {
        for (const r of list) {
          const img = new window.Image();
          img.src = getRestaurantImage(r.id, r.name, r.cuisine).src;
        }
      }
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
    const es = new EventSource(`/api/orders/${orderId}/stream`);
    es.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data);
        if (data.ok && data.order) {
          setLiveOrderStatus(`${data.order.id}: ${data.order.status} (ETA ${data.order.etaMinutes}m)`);
          if (data.order.status === "DELIVERED" || data.order.status === "CANCELLED") {
            es.close();
          }
        }
      } catch {
        // ignore
      }
    };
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
    fetch("/api/profile")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.user?.email) {
          if (!d.user.onboardingCompleted) {
            router.push("/onboarding");
            return;
          }
          loadRestaurants();
          const email = d.user.email as string;
          setUserEmail(email);
          try {
            const savedSess = localStorage.getItem(`twg_genie_sess_${email}`);
            if (savedSess) {
              setSessionId(savedSess);
            } else {
              localStorage.setItem(`twg_genie_sess_${email}`, sessionId);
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
          refreshCart();
        }
      })
      .finally(() => setAuthChecked(true));

    return () => {
      stopLiveMic();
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
        <Navbar />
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
    <div className="flex min-h-screen flex-col bg-white">
      <Navbar userEmail={userEmail} />

      {cart?.overBudget && budgetApprovedTotal !== cart.totalAmount && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Over budget confirmation"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4"
        >
          <div className="w-full max-w-sm rounded-[22px] border border-[#e5e7eb] bg-white p-6 shadow-xl">
            <p className="font-mono-label text-xs uppercase text-[#b30000]">BUDGET ALERT</p>
            <h2 className="mt-2 font-display text-2xl text-[#17171c]">
              You want to go over budget?
            </h2>
            <p className="mt-2 text-sm text-[#616161]">
              Your cart total (<strong>₹{cart.totalAmount}</strong>) exceeds your{" "}
              <strong>₹{cart.budget}</strong> budget.
            </p>
            <div className="mt-6 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={async () => {
                  setBudgetApprovedTotal(null);
                  await fetch("/api/cart/clear", { method: "POST" });
                  await refreshCart();
                }}
                className="btn-pill-outline flex-1"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setBudgetApprovedTotal(cart.totalAmount);
                  sendMessage({ text: "Yes, I approve going over budget." });
                }}
                className="btn-primary flex-1"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      {liveOrderStatus && (
        <div className="bg-[#003c33] px-6 py-2 text-center text-xs text-white">
          Live Order Update: <strong>{liveOrderStatus}</strong> ·{" "}
          <Link href="/orders" className="underline">
            View Orders
          </Link>
        </div>
      )}

      <div className="mx-auto grid w-full max-w-6xl flex-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-3">
        {/* Chat Column */}
        <section className="flex flex-col rounded-[22px] border border-[#e5e7eb] bg-white lg:col-span-2">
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
            className={`browse-drawer ${showBrowse && !browseSwitching ? "browse-drawer-open" : ""}`}
          >
            <div className="browse-drawer-inner">
              <div className="max-h-[620px] overflow-y-auto border-b border-[#e5e7eb] bg-[#eeece7]/50 p-4 sm:p-6">
              {!selectedRest && (
                <div className="mb-4 flex items-center gap-2 rounded-full border border-[#d1d5db] bg-white px-3.5 py-2">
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
                    {dishes.map((d, idx) => {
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
                      return (
                        <button
                          key={d.id}
                          type="button"
                          disabled={isUnavailable}
                          {...tiltHandlers}
                          onClick={() => {
                            setInput(`Add ${d.name} (${d.id}) to my cart`);
                            setShowBrowse(false);
                          }}
                          style={
                            showBrowse && !browseSwitching
                              ? { animationDelay: `${Math.min(idx, 12) * 35}ms` }
                              : undefined
                          }
                          className={`${showBrowse && !browseSwitching ? "browse-card-enter " : ""}tilt-card group relative aspect-[4/5] w-full overflow-hidden rounded-[14px] border border-white/25 text-left ${
                            isUnavailable ? "cursor-not-allowed opacity-75" : "hover:border-white/60"
                          }`}
                        >
                          <Image
                            src={img.src}
                            alt={img.alt}
                            fill
                            unoptimized
                            loading="eager"
                            sizes="(max-width: 640px) 90vw, 320px"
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
                          <div className="pointer-events-none absolute inset-x-2.5 bottom-2.5 text-white transition-opacity duration-500 group-hover:opacity-0">
                            <p className="truncate text-xs font-medium drop-shadow-sm">{d.name}</p>
                            <p className="mt-0.5 text-[11px] text-white/85">
                              ₹{d.price} · {d.etaMinutes}m
                            </p>
                          </div>
                          <div className="glass-hover-panel pointer-events-none absolute inset-x-1.5 bottom-1.5 rounded-[10px] p-2.5 text-[10px] leading-tight text-white opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100">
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
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : browseQuery.trim() ? (
                <div>
                  <p className="mb-3 text-xs font-medium text-[#75758a]">
                    {browseSearching
                      ? `Searching dishes for "${browseQuery.trim()}"...`
                      : `${browseDishMatches.length} safe dish${browseDishMatches.length === 1 ? "" : "es"} matching "${browseQuery.trim()}"`}
                  </p>
                  {!browseSearching && browseDishMatches.length === 0 ? (
                    <p className="rounded-[12px] border border-[#e5e7eb] bg-white p-4 text-center text-xs text-[#616161]">
                      No safe dishes found for &ldquo;{browseQuery.trim()}&rdquo;.
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                      {browseDishMatches.map((d) => {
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
                        return (
                          <button
                            key={`${d.restaurantId}-${d.id}`}
                            type="button"
                            disabled={isUnavailable}
                            {...tiltHandlers}
                            onClick={() => {
                              setInput(`Add ${d.name} (${d.id}) from ${d.restaurantName} to my cart`);
                              setShowBrowse(false);
                            }}
                            className={`tilt-card group relative aspect-[4/5] w-full overflow-hidden rounded-[14px] border border-white/25 text-left ${
                              isUnavailable ? "cursor-not-allowed opacity-75" : "hover:border-white/60"
                            }`}
                          >
                            <Image
                              src={img.src}
                              alt={img.alt}
                              fill
                              unoptimized
                              loading="eager"
                              sizes="(max-width: 640px) 90vw, 320px"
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
                            <div className="pointer-events-none absolute inset-x-2.5 bottom-2.5 text-white transition-opacity duration-500 group-hover:opacity-0">
                              <p className="truncate text-xs font-medium drop-shadow-sm">{d.name}</p>
                              <p className="truncate text-[10px] text-white/80">{d.restaurantName}</p>
                              <p className="mt-0.5 text-[11px] text-white/85">
                                ₹{d.price} · {d.etaMinutes}m
                              </p>
                            </div>
                            <div className="glass-hover-panel pointer-events-none absolute inset-x-1.5 bottom-1.5 rounded-[10px] p-2.5 text-[10px] leading-tight text-white opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100">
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
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {restaurants.map((r, idx) => {
                    const img = getRestaurantImage(r.id, r.name, r.cuisine);
                    const isClosed = r.isOpenNow === false;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        {...tiltHandlers}
                        onClick={() => openRestaurantMenu(r)}
                        style={showBrowse ? { animationDelay: `${Math.min(idx, 12) * 35}ms` } : undefined}
                        className={`${showBrowse ? "browse-card-enter " : ""}tilt-card group relative aspect-[4/5] w-full overflow-hidden rounded-[14px] border border-white/25 text-left hover:border-white/60`}
                      >
                        <Image
                          src={img.src}
                          alt={`${r.name} (${r.cuisine})`}
                          fill
                          unoptimized
                          loading="eager"
                          sizes="(max-width: 640px) 90vw, 260px"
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
                    );
                  })}
                </div>
              )}
              </div>
            </div>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto p-5 sm:p-6" style={{ maxHeight: "60vh" }}>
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

            {messages.map((m) => {
              const textParts = m.parts.filter(
                (part): part is { type: "text"; text: string } => part.type === "text"
              );
              const isWorkingOnTools =
                m.role === "assistant" &&
                textParts.length === 0 &&
                m.parts.some((p) => isToolUIPart(p));

              if (m.role === "assistant" && textParts.length === 0 && !isWorkingOnTools) {
                return null;
              }

              return (
                <div
                  key={m.id}
                  className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
                >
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
                      <span className="text-xs font-medium">Finding options...</span>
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
                messages[messages.length - 1]?.role === "user")) && (
              <div className="flex items-start">
                <div className="finding-glow max-w-[85%] rounded-[16px] border border-[#003c33]/25 bg-[#edfce9]/50 px-4 py-3 text-xs font-medium text-[#003c33]">
                  Finding options...
                </div>
              </div>
            )}
            {(error || micError) && (
              <div className="rounded-[8px] bg-[#b30000]/10 px-4 py-2 text-xs text-[#b30000]">
                {error?.message || micError}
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
              className="max-h-42 min-h-[42px] flex-1 resize-none overflow-y-auto rounded-[20px] border border-[#d9d9dd] px-4 py-2.5 text-sm leading-relaxed focus:border-[#9b60aa] focus:outline-none"
            />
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

        {/* Live Cart Panel */}
        <aside className="rounded-[22px] bg-[#eeece7] p-6 transition-[background-color,box-shadow] duration-300">
          <p className="font-mono-label text-xs uppercase text-[#75758a]">LIVE CART</p>
          <h2 className="mt-1 text-xl text-[#17171c]">
            {cart?.restaurant ? cart.restaurant.name : "Your Cart"}
          </h2>

          {orderDispatched ? (
            <div className="mt-5 overflow-hidden rounded-[16px] bg-[#003c33] p-5 text-white shadow-inner">
              <p className="font-mono-label text-[11px] uppercase text-[#edfce9]">
                ORDER DISPATCHED · {orderDispatched.orderId}
              </p>
              <p className="mt-1 text-sm font-medium">
                {orderDispatched.restaurantName} is packing your order!
              </p>

              <div className="relative mt-5 h-28 overflow-hidden rounded-[12px] bg-white/10 px-3 pt-3">
                <div className="scooter-ride-away flex items-end">
                  <svg
                    viewBox="0 0 180 100"
                    className="h-20 w-36 shrink-0"
                    aria-label="Delivery rider on scooter speeding away"
                  >
                    {/* Speed lines */}
                    <line x1="2" y1="42" x2="26" y2="42" stroke="#edfce9" strokeWidth="2.5" strokeLinecap="round" opacity="0.7" />
                    <line x1="8" y1="54" x2="34" y2="54" stroke="#ffad9b" strokeWidth="2.5" strokeLinecap="round" opacity="0.8" />
                    <line x1="0" y1="66" x2="22" y2="66" stroke="#edfce9" strokeWidth="2" strokeLinecap="round" opacity="0.6" />

                    {/* Delivery Box */}
                    <rect x="34" y="34" width="28" height="24" rx="4" fill="#ff7759" stroke="#ffffff" strokeWidth="1.5" />
                    <text x="48" y="49" textAnchor="middle" fill="#ffffff" fontSize="8" fontWeight="bold">
                      TG
                    </text>

                    {/* Scooter Body */}
                    <path
                      d="M42 62 L68 62 L82 74 L126 74 L132 54 L116 36 L108 38 L118 54 L94 64 L76 64 L62 58 Z"
                      fill="#ffffff"
                    />

                    {/* Rider */}
                    <circle cx="94" cy="22" r="9" fill="#edfce9" />
                    <path d="M85 20 Q94 10 104 20 Z" fill="#17171c" />
                    <path
                      d="M84 34 Q94 30 102 42 L114 44"
                      stroke="#edfce9"
                      strokeWidth="7"
                      strokeLinecap="round"
                      fill="none"
                    />
                    <path
                      d="M84 38 L78 58 L94 64"
                      stroke="#1863dc"
                      strokeWidth="7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      fill="none"
                    />

                    {/* Wheels */}
                    <g className="wheel-spin">
                      <circle cx="56" cy="78" r="12" fill="#17171c" stroke="#ffffff" strokeWidth="2.5" />
                      <line x1="56" y1="68" x2="56" y2="88" stroke="#93939f" strokeWidth="1.5" />
                      <line x1="46" y1="78" x2="66" y2="78" stroke="#93939f" strokeWidth="1.5" />
                    </g>
                    <g className="wheel-spin">
                      <circle cx="132" cy="78" r="12" fill="#17171c" stroke="#ffffff" strokeWidth="2.5" />
                      <line x1="132" y1="68" x2="132" y2="88" stroke="#93939f" strokeWidth="1.5" />
                      <line x1="122" y1="78" x2="142" y2="78" stroke="#93939f" strokeWidth="1.5" />
                    </g>
                  </svg>
                </div>
                <div className="road-dash absolute inset-x-0 bottom-2 flex gap-4 px-2 opacity-60">
                  <span className="h-1 w-8 rounded-full bg-white" />
                  <span className="h-1 w-8 rounded-full bg-white" />
                  <span className="h-1 w-8 rounded-full bg-white" />
                  <span className="h-1 w-8 rounded-full bg-white" />
                  <span className="h-1 w-8 rounded-full bg-white" />
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between text-xs">
                <span className="text-[#edfce9]">Rider zooming to your doorstep</span>
                <Link href="/orders" className="font-medium text-white underline">
                  Track Live →
                </Link>
              </div>
            </div>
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
            <div className="mt-4 space-y-4">
              <ul className="space-y-2 border-b border-[#d9d9dd] pb-4 text-sm">
                {cart.items.map((item) => (
                  <li key={item.dishId} className="cart-item-enter flex justify-between">
                    <span>
                      {item.quantity}× {item.name}
                    </span>
                    <span className="font-medium">₹{item.lineTotal}</span>
                  </li>
                ))}
              </ul>
              <div className="flex justify-between text-base font-medium text-[#17171c]">
                <span>Total</span>
                <span>₹{cart.totalAmount}</span>
              </div>
              <p className="text-xs text-[#616161]">
                Estimated delivery: <strong>{cart.etaMinutes} min</strong> · Budget: ₹{cart.budget}
              </p>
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
