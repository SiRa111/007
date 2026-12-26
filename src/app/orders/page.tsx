"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Navbar } from "@/components/Navbar";
import { Reveal } from "@/components/Reveal";

interface OrderRecord {
  id: string;
  restaurantId: string;
  status: string;
  totalAmount: number;
  etaMinutes: number;
  deliveryAddress: string;
  items: Array<{ dishId: string; name: string; quantity: number; unitPrice: number }>;
  placedAt: string;
}

const STEPS = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];

export default function OrdersPage() {
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadOrders() {
    try {
      const pRes = await fetch("/api/profile");
      if (!pRes.ok) {
        setError("Please log in to view your orders.");
        setLoading(false);
        return;
      }
      const pData = await pRes.json();
      setUserEmail(pData.user?.email ?? null);

      const res = await fetch("/api/orders");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load orders");
      setOrders(data.orders || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load orders");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadOrders();
  }, []);

  useEffect(() => {
    const active = orders.find(
      (o) => o.status !== "DELIVERED" && o.status !== "CANCELLED"
    );
    if (!active) return;

    const es = new EventSource(`/api/orders/${active.id}/stream`);
    es.onmessage = (ev) => {
      try {
        const payload = JSON.parse(ev.data);
        if (payload.ok && payload.order) {
          setOrders((prev) =>
            prev.map((o) => (o.id === payload.order.id ? payload.order : o))
          );
        }
      } catch {
        // ignore parse errors
      }
    };
    return () => es.close();
  }, [orders.map((o) => `${o.id}:${o.status}`).join(",")]);

  async function handleCancel(orderId: string) {
    const res = await fetch(`/api/orders/${orderId}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      alert(data.error || "Cannot cancel order");
      return;
    }
    setOrders((prev) => prev.map((o) => (o.id === orderId ? data.order : o)));
  }

  return (
    <div className="min-h-screen bg-white">
      <Navbar userEmail={userEmail} />
      <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
        <p className="font-mono-label text-xs uppercase text-[#75758a]">LIVE ORDER TRACKING</p>
        <h1 className="mt-2 font-display text-4xl text-[#17171c]">Your Orders</h1>

        {loading && (
          <div className="mt-8 space-y-4">
            {[1, 2].map((n) => (
              <div
                key={n}
                className="h-36 animate-pulse rounded-[16px] border border-[#e5e7eb] bg-[#eeece7]/60"
              />
            ))}
          </div>
        )}
        {error && (
          <div className="mt-6 rounded-[16px] border border-[#e5e7eb] p-6">
            <p className="text-sm text-[#b30000]">{error}</p>
            <Link href="/login" className="btn-primary mt-4 inline-block">
              Log in
            </Link>
          </div>
        )}

        {!loading && !error && orders.length === 0 && (
          <Reveal className="mt-8">
            <div className="flex flex-col items-center rounded-[22px] bg-[#eeece7] p-8 text-center sm:p-12">
              <div className="relative aspect-[4/3] w-56 overflow-hidden rounded-[16px] bg-white">
                <Image
                  src="/images/empty-order.webp"
                  alt="No orders placed yet"
                  fill
                  loading="lazy"
                  sizes="224px"
                  className="object-cover"
                />
              </div>
              <h2 className="mt-6 text-xl font-medium text-[#17171c]">No orders placed yet</h2>
              <p className="mt-2 max-w-md text-sm text-[#616161]">
                Chat with Twiggy Genie to discover open restaurants and safe dishes tailored to your
                profile.
              </p>
              <Link href="/genie" className="btn-primary mt-6 inline-block">
                Order with Twiggy Genie
              </Link>
            </div>
          </Reveal>
        )}

        <div className="mt-8 space-y-6">
          {orders.map((order) => {
            const stepIdx = STEPS.indexOf(order.status);
            const canCancel =
              order.status === "PLACED" ||
              order.status === "ACCEPTED" ||
              order.status === "PREPARING";
            return (
              <Reveal key={order.id}>
                <div className="order-card-hover rounded-[16px] border border-[#e5e7eb] bg-white p-6">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="font-mono-label text-xs uppercase text-[#75758a]">
                        {order.id} · {order.restaurantId}
                      </p>
                      <p className="mt-1 text-lg font-medium text-[#17171c]">
                        ₹{order.totalAmount} · ETA {order.etaMinutes} min
                      </p>
                      <p className="text-xs text-[#616161]">{order.deliveryAddress}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-medium ${
                          order.status === "CANCELLED"
                            ? "bg-[#b30000]/10 text-[#b30000]"
                            : order.status === "DELIVERED"
                            ? "bg-[#edfce9] text-[#003c33]"
                            : "bg-[#17171c] text-white"
                        }`}
                      >
                        {order.status}
                      </span>
                      {canCancel && (
                        <button
                          onClick={() => handleCancel(order.id)}
                          className="btn-pill-outline text-xs text-[#b30000]"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>

                  {order.status !== "CANCELLED" && (
                    <div className="mt-5 grid grid-cols-5 gap-2">
                      {STEPS.map((s, idx) => (
                        <div key={s} className="text-center">
                          <div
                            className={`h-1.5 rounded-full transition-colors duration-300 ${
                              idx <= stepIdx ? "bg-[#003c33]" : "bg-[#e5e7eb]"
                            }`}
                          />
                          <p className="mt-1 text-[10px] text-[#75758a]">
                            {s.replaceAll("_", " ")}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  <ul className="mt-4 border-t border-[#e5e7eb] pt-3 text-sm text-[#212121]">
                    {order.items.map((item) => (
                      <li key={item.dishId} className="flex justify-between py-0.5">
                        <span>
                          {item.quantity}× {item.name}
                        </span>
                        <span>₹{item.unitPrice * item.quantity}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </Reveal>
            );
          })}
        </div>
      </main>
    </div>
  );
}
