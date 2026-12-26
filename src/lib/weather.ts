const weatherCache = new Map<string, { tempC: number; condition: string; fetchedAt: number }>();

export async function getCityWeatherSummary(
  city: string,
  lat: number,
  lng: number
): Promise<string> {
  const cached = weatherCache.get(city);
  if (cached && Date.now() - cached.fetchedAt < 15 * 60 * 1000) {
    return `${cached.tempC}°C, ${cached.condition}`;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 350);
    const res = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,precipitation,weather_code`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (!res.ok) return "pleasant weather";
    const data = (await res.json()) as {
      current?: { temperature_2m?: number; precipitation?: number; weather_code?: number };
    };
    const tempC = Math.round(data.current?.temperature_2m ?? 26);
    const precip = data.current?.precipitation ?? 0;
    const code = data.current?.weather_code ?? 0;
    let condition = "clear";
    if (precip > 0 || code >= 51) condition = "rainy";
    else if (tempC >= 32) condition = "hot";
    else if (tempC <= 18) condition = "cool";
    else if (code >= 2) condition = "cloudy";

    weatherCache.set(city, { tempC, condition, fetchedAt: Date.now() });
    return `${tempC}°C, ${condition}`;
  } catch {
    return "pleasant weather";
  }
}

export function getTimeOfDayContext(): string {
  const hourStr = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    hour12: false,
  }).format(new Date());
  const hour = Number(hourStr) % 24;
  if (hour >= 6 && hour < 11) return "morning (breakfast time)";
  if (hour >= 11 && hour < 15) return "afternoon (lunch time)";
  if (hour >= 15 && hour < 19) return "evening (snacks & chai time)";
  if (hour >= 19 && hour < 23) return "night (dinner time)";
  return "late night";
}
