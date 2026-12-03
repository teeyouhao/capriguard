/**
 * Live weather for the farm (Kedah, Malaysia) and the KL wall clock.
 * Weather comes from Open-Meteo with a short in-process cache so 30 goat
 * clients polling don't hammer the API; on any failure the last good
 * sample (or a sunny fallback) keeps the scene alive.
 */

const KEDAH_LAT = 6.1254;
const KEDAH_LON = 100.3693;
const CACHE_MS = 10 * 60 * 1000; // 10 minutes

export type SceneWeather = "clear" | "cloudy" | "rain" | "storm";

export interface LiveWeather {
  /** Scene weather bucket used by the 3D sky. */
  weather: SceneWeather;
  /** Human label for the HUD. */
  label: string;
  temperature_c: number;
  cloud_cover: number;
  wind_kmh: number;
  /** ISO timestamp of the observation (KL local, UTC+8). */
  observed_at: string;
  source: "open-meteo" | "cache" | "fallback";
}

/** WMO weather codes mapped to the four scene buckets. */
function codeToWeather(code: number): { weather: SceneWeather; label: string } {
  if (code === 0) return { weather: "clear", label: "Clear" };
  if (code <= 3) return { weather: "cloudy", label: "Cloudy" };
  if (code <= 48) return { weather: "cloudy", label: "Foggy" };
  if (code <= 67 || (code >= 80 && code <= 82)) return { weather: "rain", label: "Rain" };
  if (code <= 82 || code <= 99) return { weather: "rain", label: "Showers" };
  if (code >= 95 && code < 99) return { weather: "storm", label: "Thunderstorm" };
  return { weather: "cloudy", label: "Cloudy" };
}

const FALLBACK: LiveWeather = {
  weather: "clear",
  label: "Clear",
  temperature_c: 31,
  cloud_cover: 40,
  wind_kmh: 8,
  observed_at: "",
  source: "fallback",
};

export class WeatherService {
  private cache: LiveWeather | null = null;
  private fetchedAt = 0;
  private inflight: Promise<LiveWeather> | null = null;

  async current(): Promise<LiveWeather> {
    if (this.cache && Date.now() - this.fetchedAt < CACHE_MS) return this.cache;
    if (this.inflight) return this.inflight;
    this.inflight = this.fetch().finally(() => { this.inflight = null; });
    return this.inflight;
  }

  private async fetch(): Promise<LiveWeather> {
    try {
      const url =
        `https://api.open-meteo.com/v1/forecast?latitude=${KEDAH_LAT}&longitude=${KEDAH_LON}` +
        `&current=temperature_2m,weather_code,cloud_cover,wind_speed_10m&timezone=Asia%2FKuala_Lumpur`;
      const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error(`weather: ${res.status}`);
      const d = await res.json() as any;
      const cur = d?.current;
      if (!cur || typeof cur.temperature_2m !== "number") throw new Error("weather: bad payload");
      const { weather, label } = codeToWeather(cur.weather_code ?? 0);
      const sample: LiveWeather = {
        weather,
        label,
        temperature_c: cur.temperature_2m,
        cloud_cover: cur.cloud_cover ?? 0,
        wind_kmh: cur.wind_speed_10m ?? 0,
        observed_at: cur.time ?? "",
        source: "open-meteo",
      };
      this.cache = sample;
      this.fetchedAt = Date.now();
      return sample;
    } catch {
      // Network failure: keep serving the last good sample, else fallback.
      if (this.cache) {
        return { ...this.cache, source: "cache" };
      }
      return { ...FALLBACK, observed_at: new Date().toISOString() };
    }
  }
}
