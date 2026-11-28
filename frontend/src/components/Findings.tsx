// The three headline findings, in plain words, each with one big number and a small picture.
// Used on the Start page and at the top of Insights. Every number is loaded live from the API.

import type { ReactNode } from "react";
import { api, type AreaMismatch, type RulesCompare } from "../api";
import { useLoad, type Load } from "../lib/useLoad";
import InfoTip from "./InfoTip";
import { Skeleton } from "./ui";

// A real day when two areas ~5 km apart got very different rain (found in 20 years of IMD data).
export const LOCAL_DAY = "2022-10-09";
const WET = { pin: "500032", area: "Gachibowli" };
const DRY = { pin: "500081", area: "Madhapur" };
export const CHOSEN_N = 100; // the neighbour level we settled on

/** The three rules the summary compares: own area only, any neighbour, neighbour from 100 mm. */
export function keyRules(c: RulesCompare) {
  const own = c.rules.find((r) => r.rule === "tiered");
  const anyNeighbour = c.rules.find((r) => r.rule === "tiered_neighbour");
  const chosen = c.rules.find((r) => r.neighbour_level_mm === CHOSEN_N);
  if (!own || !anyNeighbour || !chosen) return null;
  const times = (cost: number) => cost / own.cost_per_year_per_1000_policies_inr;
  return { own, anyNeighbour, chosen, times };
}

/** `compare` and `mismatch` can be passed in by a page that loads them anyway, so each is fetched once. */
export default function Findings({ compare: given, mismatch: givenMismatch }: {
  compare?: Load<RulesCompare> | null;
  mismatch?: Load<AreaMismatch> | null;
}) {
  const day = useLoad((s) => api.replay(LOCAL_DAY, s), []);
  const ownMismatch = useLoad((s) => (givenMismatch === undefined ? api.areaMismatch(s) : Promise.resolve(null)), []);
  const mismatch = givenMismatch === undefined ? (ownMismatch as Load<AreaMismatch> | null) : givenMismatch;
  const own = useLoad((s) => (given === undefined ? api.rulesCompare(s) : Promise.resolve(null)), []);
  const compare = given === undefined ? (own as Load<RulesCompare> | null) : given;

  const rain = (pin: string) => day?.data?.results.find((r) => r.pincode === pin)?.rain_mm ?? null;
  const wet = rain(WET.pin);
  const dry = rain(DRY.pin);
  const pct = mismatch?.data?.mismatch_pct;
  const rules = compare?.data ? keyRules(compare.data) : null;
  const era5 = compare?.data?.era5_comparison;

  return (
    <div className="grid gap-4 md:grid-cols-3">
      <FindingCard
        n={1}
        title="Rain is very local"
        number={pct == null ? null : `${Math.round(pct)}%`}
        numberLabel="of heavy-rain days hit only one of two neighbouring areas"
        picture={wet !== null && dry !== null && (
          <div className="grid grid-cols-2 gap-1.5 text-center">
            <RainSquare mm={wet} place={WET.area} />
            <RainSquare mm={dry} place={DRY.area} />
          </div>
        )}
      >
        On 9 Oct 2022, {WET.area} got {wet === null ? "…" : Math.round(wet)} mm of rain. {DRY.area}, about 5 km away,
        got {dry === null ? "…" : Math.round(dry)} mm. A rider in one area gets paid and a rider in the other doesn't.
      </FindingCard>

      <FindingCard
        n={2}
        title="A simple fix"
        number={rules ? `${rules.own.missed_days} → ${rules.chosen.missed_days}` : null}
        numberLabel="missed payouts"
        tip="A missed payout: rain at the person's own address was probably 80 mm or more, but their policy paid nothing. Counted over 15 sample policies and 20 years."
        picture={rules && (
          <div className="space-y-1.5 text-xs">
            <CostBar label="Own area only" x={1} max={rules.times(rules.anyNeighbour.cost_per_year_per_1000_policies_inr)} />
            <CostBar label={`Neighbour from ${CHOSEN_N} mm`} x={rules.times(rules.chosen.cost_per_year_per_1000_policies_inr)} max={rules.times(rules.anyNeighbour.cost_per_year_per_1000_policies_inr)} strong />
            <CostBar label="Any neighbour" x={rules.times(rules.anyNeighbour.cost_per_year_per_1000_policies_inr)} max={rules.times(rules.anyNeighbour.cost_per_year_per_1000_policies_inr)} />
            <p className="pt-0.5 text-[11px] text-slate-500">Cost compared with paying on your own area only</p>
          </div>
        )}
      >
        {rules ? (
          <>Also pay when a neighbouring area gets {CHOSEN_N} mm or more. Missed payouts drop from {rules.own.missed_days} to{" "}
          {rules.chosen.missed_days}, for about {rules.times(rules.chosen.cost_per_year_per_1000_policies_inr).toFixed(1)}× the cost.
          Counting any rain next door would cost {Math.round(rules.times(rules.anyNeighbour.cost_per_year_per_1000_policies_inr))}×.</>
        ) : "Comparing ways to decide who gets paid…"}
      </FindingCard>

      <FindingCard
        n={3}
        title="The data source matters"
        number={era5?.median_imd_mm_on_imd_heavy_days != null && era5.median_era5_mm_on_imd_heavy_days != null
          ? `${Math.round(era5.median_imd_mm_on_imd_heavy_days)} vs ${Math.round(era5.median_era5_mm_on_imd_heavy_days)} mm` : null}
        numberLabel="rain on the same heavy days, by source"
        tip="IMD builds its rain map from thousands of rain gauges in India. ERA5 is a global computer weather model, widely used and free, but it smooths out short, local downpours."
        picture={era5?.median_imd_mm_on_imd_heavy_days != null && era5.median_era5_mm_on_imd_heavy_days != null && (
          <div className="flex h-20 items-end gap-3">
            <SourceBar label="IMD gauges" mm={era5.median_imd_mm_on_imd_heavy_days} max={era5.median_imd_mm_on_imd_heavy_days} strong />
            <SourceBar label="ERA5 model" mm={era5.median_era5_mm_on_imd_heavy_days} max={era5.median_imd_mm_on_imd_heavy_days} />
          </div>
        )}
      >
        On the heaviest days in India's official rain-gauge data (IMD), a popular global weather model saw only about a
        quarter of the rain. Pay on the wrong source and heavy-rain days get missed.
      </FindingCard>
    </div>
  );
}

function FindingCard({ n, title, number, numberLabel, tip, picture, children }: {
  n: number; title: string; number: string | null; numberLabel: string; tip?: string; picture: ReactNode; children: ReactNode;
}) {
  return (
    <article className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-wider text-brand">{n} · {title}</p>
      <div className="mt-3">
        {number === null ? <Skeleton h="h-10 w-32" /> : (
          <p className="text-[34px] font-semibold leading-none tracking-tight tabular-nums text-slate-900">{number}</p>
        )}
        <p className="mt-1.5 text-sm text-slate-500">
          {numberLabel}
          {tip && <InfoTip text={tip} />}
        </p>
      </div>
      <div className="mt-4">{picture || <Skeleton h="h-20" />}</div>
      <p className="mt-4 text-sm leading-relaxed text-slate-600">{children}</p>
    </article>
  );
}

/** One area's rain as a coloured square: darker blue = more rain (same scale idea as the map). */
function RainSquare({ mm, place }: { mm: number; place: string }) {
  const heavy = mm >= 80;
  return (
    <div className={`rounded-lg px-2 py-3 ${heavy ? "bg-blue-700 text-white" : "bg-sky-100 text-slate-800"}`}>
      <div className="text-lg font-semibold tabular-nums">{Math.round(mm)} mm</div>
      <div className={`text-[11px] ${heavy ? "text-blue-100" : "text-slate-500"}`}>{place}</div>
      <div className="mt-1 text-[11px] font-semibold">
        {heavy ? <span className="rounded-full bg-white px-1.5 py-0.5 text-fired">● Paid</span> : <span className="text-slate-500">Not paid</span>}
      </div>
    </div>
  );
}

function CostBar({ label, x, max, strong = false }: { label: string; x: number; max: number; strong?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <span className={`w-32 shrink-0 ${strong ? "font-semibold text-slate-900" : "text-slate-600"}`}>{label}</span>
      <div className="h-2 flex-1 rounded-full bg-slate-100">
        <div className={`h-2 rounded-full ${strong ? "bg-brand" : "bg-brand/35"}`} style={{ width: `${(x / max) * 100}%` }} />
      </div>
      <span className="w-9 text-right tabular-nums text-slate-700">{x.toFixed(1)}×</span>
    </div>
  );
}

function SourceBar({ label, mm, max, strong = false }: { label: string; mm: number; max: number; strong?: boolean }) {
  return (
    <div className="flex h-full flex-1 items-end gap-2">
      <div className={`w-8 rounded-t ${strong ? "bg-blue-700" : "bg-sky-300"}`} style={{ height: `${Math.max(6, (mm / max) * 100)}%` }} />
      <div className="pb-0.5 text-xs leading-tight">
        <div className="font-semibold tabular-nums text-slate-900">{Math.round(mm)} mm</div>
        <div className="text-slate-500">{label}</div>
      </div>
    </div>
  );
}
