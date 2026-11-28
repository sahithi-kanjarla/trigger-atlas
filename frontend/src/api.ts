// Typed calls to our FastAPI backend. Every request goes to /api/..., which the Vite
// server forwards to FastAPI (see vite.config.ts). The browser never calls outside APIs.

export type Layer = "rain" | "temp" | "cloud";

export interface Grid {
  layer: Layer;
  date: string;
  unit: string;
  source: string;
  data_from: "postgres" | "imd_files";
  day_definition: string;
  lat0: number;
  lon0: number;
  step: number;
  values: (number | null)[][]; // values[i][j] is at (lat0 + i*step, lon0 + j*step)
  min: number | null;
  max: number | null;
}

export interface Weather {
  lat: number;
  lon: number;
  selected: {
    date: string;
    rain_mm: number | null;
    temp_c: number | null;
    cloud_pct: number | null;
    trigger_mm: number;
    trigger_fired: boolean;
  };
  rain: { date: string; rain_mm: number | null }[];
  note: string;
}

export interface Backtest {
  first_year: number;
  last_year: number;
  years: number;
  threshold: { min_rain_mm: number; years_paid: number; days_reached: number } | null;
  fair_premium_inr: number;
  wettest_day: { date: string; rain_mm: number } | null;
  per_year: { year: number; max_rain_mm: number | null; payout_inr: number }[];
}

export interface Mismatch {
  threshold_mm: number;
  both_fired_days: number;
  only_one_fired_days: number;
  mismatch_pct: number | null;
}

export interface Place {
  name: string;
  state: string | null;
  district: string | null;
  lat: number;
  lon: number;
}

/** An error with the backend's own message ("detail"), so the UI can show it. */
export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function get<T>(path: string, params: Record<string, string | number | undefined>, signal?: AbortSignal): Promise<T> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) query.set(key, String(value));
  }
  const response = await fetch(`/api${path}?${query}`, { signal });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new ApiError(response.status, typeof body.detail === "string" ? body.detail : `Request failed (${response.status})`);
  }
  return response.json();
}

export const api = {
  grid: (layer: Layer, date?: string, signal?: AbortSignal) => get<Grid>("/grid", { layer, date }, signal),
  weather: (lat: number, lon: number, date?: string, signal?: AbortSignal) =>
    get<Weather>("/weather", { lat, lon, date, days: 30 }, signal),
  backtest: (lat: number, lon: number, signal?: AbortSignal) =>
    get<Backtest>("/backtest", { lat, lon, threshold: 80 }, signal),
  mismatch: (lat: number, lon: number, signal?: AbortSignal) =>
    get<Mismatch>("/mismatch", { lat, lon, threshold: 80 }, signal),
  places: (q: string, signal?: AbortSignal) => get<Place[]>("/places", { q }, signal),
};
