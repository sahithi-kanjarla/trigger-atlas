// Small helpers for describing products and policies in plain words.

import type { Policy, Tier } from "../api";
import { rupees } from "./format";

/** "80 mm → ₹300, 120 mm → ₹600, 150 mm+ → ₹1,000" (the last level gets a "+"). */
export function tierText(tiers: Tier[]): string {
  return tiers
    .map((t, k) => `${t.min_rain_mm} mm${k === tiers.length - 1 && tiers.length > 1 ? "+" : ""} → ${rupees(t.payout_inr)}`)
    .join(", ");
}

/** Is the policy in force on this ISO date? (Same rule as the backend: start and end both count.) */
export const activeOn = (p: Policy, day: string) => p.start_date <= day && day <= p.end_date;

/** The day this flood replay is famous for. IMD's day ending 08:30 IST on 14 Oct holds the rain of 13 Oct. */
export const FLOOD_DAY = "2020-10-14";
