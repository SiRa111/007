export const CITY_CENTERS: Record<string, { lat: number; lng: number; address: string }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946, address: "MG Road, Bengaluru" },
  Mumbai: { lat: 19.076, lng: 72.8777, address: "Bandra West, Mumbai" },
  Delhi: { lat: 28.6139, lng: 77.209, address: "Connaught Place, New Delhi" },
  Hyderabad: { lat: 17.385, lng: 78.4867, address: "Banjara Hills, Hyderabad" },
  Chennai: { lat: 13.0827, lng: 80.2707, address: "T Nagar, Chennai" },
  Pune: { lat: 18.5204, lng: 73.8567, address: "Koregaon Park, Pune" },
};

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function estimateDeliveryEtaMinutes(
  prepMinutes: number,
  restLat: number,
  restLng: number,
  userLat: number,
  userLng: number
): number {
  const distKm = haversineKm(restLat, restLng, userLat, userLng);
  // ~2.5 min per km in city traffic + 3 min pickup buffer
  const travelMinutes = Math.max(4, Math.round(distKm * 2.5) + 3);
  return prepMinutes + travelMinutes;
}

export function getKolkataMinutesOfDay(now: Date = new Date()): number {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  return (hour % 24) * 60 + minute;
}

export function isWithinOpenHours(openHours: string, now: Date = new Date()): boolean {
  const match = openHours.trim().match(/^(\d{2}):(\d{2})-(\d{2}):(\d{2})$/);
  if (!match) return true;
  const startMin = Number(match[1]) * 60 + Number(match[2]);
  const endMin = Number(match[3]) * 60 + Number(match[4]);
  const currentMin = getKolkataMinutesOfDay(now);

  if (endMin >= startMin) {
    return currentMin >= startMin && currentMin <= endMin;
  }
  // Crosses midnight (e.g., 18:00-02:00)
  return currentMin >= startMin || currentMin <= endMin;
}

function getRestaurantClockNow(explicitNow?: Date): Date {
  if (process.env.NODE_ENV !== "production") {
    const raw = process.env.TWIGGY_TEST_IST_TIME?.trim();
    if (raw) {
      const hhmm = raw.match(/^(\d{2}):(\d{2})$/);
      if (hhmm) {
        return new Date(`2026-12-27T${hhmm[1]}:${hhmm[2]}:00+05:30`);
      }
      const parsed = new Date(raw);
      if (!Number.isNaN(parsed.getTime())) {
        return parsed;
      }
    }
  }
  return explicitNow ?? new Date();
}

export function isRestaurantOpenNow(
  isOpenFlag: boolean,
  openHours: string,
  now?: Date
): boolean {
  if (!isOpenFlag) return false;
  return isWithinOpenHours(openHours, getRestaurantClockNow(now));
}
