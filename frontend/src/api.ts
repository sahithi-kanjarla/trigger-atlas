// Typed calls to our FastAPI backend. Every request goes to /api/..., which the Vite
// server forwards to FastAPI (see vite.config.ts). The browser never calls outside APIs.

export type Layer = "rain" | "temp" | "cloud";

export interface Grid {
  layer: Layer;
  date: string;
  unit: string;
  source: string;
  data_from: "postgres" | "imd_files" | "demo_cache"; // demo_cache = hosted demo (no IMD files)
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
  years_with_any_payout: number; // years with at least one payout under the tiered product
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

// ---- Hyderabad insurance engine ---------------------------------------------------
// Money arrives as strings ("300.00") because the backend keeps it exact (Decimal).

export interface Tier { min_rain_mm: number; payout_inr: number }
export interface Product { id: number; name: string; peril: string; tiers: Tier[] }

export interface Policy {
  id: number;
  holder_name: string;
  role: string;
  pincode: string;
  product_id: number;
  start_date: string;
  end_date: string;
  premium: string;
}
export type NewPolicy = Omit<Policy, "id">;

export interface Pincode {
  pincode: string;
  area: string;
  lat: number;
  lon: number;
  cell_lat: number; // centre of the IMD cell this PIN's rain is read from
  cell_lon: number;
  cell_size_deg: number;
}

export interface PayoutRow { id: number; policy_id: number; holder_name: string; pincode: string; date: string; rain_mm: number; amount: string }
export interface ReviewRow { id: number; policy_id: number; holder_name: string; pincode: string; date: string; reason: string }

export type Outcome = "pay" | "no_payout" | "review";
export interface ReplayRow {
  policy_id: number;
  holder_name: string;
  pincode: string;
  active_on_date: boolean; // false = the policy didn't exist that day ("what if")
  outcome: Outcome;
  rain_mm: number | null;
  amount: string;
  reason: string | null;
}
export interface Replay {
  date: string;
  rain_window: string;
  dry_run: boolean;
  summary: { policies: number; would_pay: number; total_amount: string; no_payout: number; needs_review: number };
  results: ReplayRow[];
}

// ---- Insights ----------------------------------------------------------------------

export interface RuleRow {
  rule: string;
  description: string;
  neighbour_level_mm: number | null;
  payout_days: number;
  missed_days: number;
  extra_days: number;
  missed_inr: number;
  extra_inr: number;
  total_inr: number;
  cost_per_year_per_1000_policies_inr: number;
}

export interface Era5Comparison {
  pin_days_compared: number;
  first_date: string;
  last_date: string;
  heavy_mm: number;
  imd_heavy_pin_days: number;
  era5_also_heavy: number;
  era5_heavy_pin_days: number;
  imd_also_heavy: number;
  median_imd_mm_on_imd_heavy_days: number | null;
  median_era5_mm_on_imd_heavy_days: number | null;
  daily_correlation: number;
}

export interface RulesCompare {
  policies: number;
  first_year: number;
  last_year: number;
  years: number;
  how_missed_is_defined: string;
  yardstick_payout_days: number;
  local_thresholds_mm: Record<string, number>;
  rules: RuleRow[];
  era5_comparison: Era5Comparison | null;
}

export interface AreaMismatch extends Mismatch {
  first_year: number;
  last_year: number;
  pairs_compared: number;
  pincodes_per_cell: Record<string, string[]> | null;
}

// ---- Demo ----------------------------------------------------------------------------

export interface DemoStatus {
  demo_mode: boolean; // true on the hosted demo: read-only, pre-computed history
  key_days: string[];
  last_run: { refreshed_at: string; pipeline_day: string; newest_rain_day: string | null; payouts_on_pipeline_day: number } | null;
}

/** An error with the backend's own message ("detail"), so the UI can show it. */
export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function readError(response: Response): Promise<ApiError> {
  const body = await response.json().catch(() => ({}));
  // FastAPI's own 422s give a list of problems; ours give one sentence.
  const detail = typeof body.detail === "string" ? body.detail
    : Array.isArray(body.detail) ? body.detail.map((d: { msg: string }) => d.msg).join("; ")
    : `Request failed (${response.status})`;
  return new ApiError(response.status, detail);
}

async function get<T>(path: string, params: Record<string, string | number | undefined>, signal?: AbortSignal): Promise<T> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) query.set(key, String(value));
  }
  const response = await fetch(`/api${path}?${query}`, { signal });
  if (!response.ok) throw await readError(response);
  return response.json();
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw await readError(response);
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

  products: (signal?: AbortSignal) => get<Product[]>("/products", {}, signal),
  pincodes: (signal?: AbortSignal) => get<Pincode[]>("/pincodes", {}, signal),
  policies: (signal?: AbortSignal) => get<Policy[]>("/policies", {}, signal),
  createPolicy: (policy: NewPolicy) => post<Policy>("/policies", policy),
  payouts: (date: string, signal?: AbortSignal) => get<PayoutRow[]>("/payouts", { date }, signal),
  reviewQueue: (date: string, signal?: AbortSignal) => get<ReviewRow[]>("/review-queue", { date }, signal),
  replay: (date: string, signal?: AbortSignal) => get<Replay>("/replay", { date }, signal),

  rulesCompare: (signal?: AbortSignal) => get<RulesCompare>("/rules/compare", {}, signal),
  backtestPin: (pincode: string, signal?: AbortSignal) => get<Backtest>("/backtest", { pincode, threshold: 80 }, signal),
  areaMismatch: (signal?: AbortSignal) => get<AreaMismatch>("/mismatch", { threshold: 80 }, signal),

  demoStatus: (signal?: AbortSignal) => get<DemoStatus>("/demo/status", {}, signal),
};
