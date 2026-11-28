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

  const imd = era5?.median_imd_mm_on_imd_heavy_days ?? null;
  const model = era5?.median_era5_mm_on_imd_heavy_days ?? null;
  const maxTimes = rules ? rules.times(rules.anyNeighbour.cost_per_year_per_1000_policies_inr) : 1;

  return (
    <div className="grid gap-4 md:grid-cols-3 md:gap-5">
      <FindingCard
        title="Rain is very local"
        number={pct == null ? null : `${Math.round(pct)}%`}
        label="of heavy-rain days hit only one of two neighbouring areas"
        tip={`On 9 Oct 2022, ${WET.area} got ${wet === null ? "…" : Math.round(wet)} mm of rain. ${DRY.area}, about 5 km away, got ${dry === null ? "…" : Math.round(dry)} mm. A rider in one area gets paid and a rider in the other doesn't.`}
        picture={wet !== null && dry !== null && (
          <div className="grid grid-cols-2 gap-1.5">
            <RainSquare mm={wet} place={WET.area} />
            <RainSquare mm={dry} place={DRY.area} />
          </div>
        )}
      />

      <FindingCard
        title="A simple fix"
        number={rules ? `${rules.own.missed_days} → ${rules.chosen.missed_days}` : null}
        label={rules ? `missed payouts if a neighbour's ${CHOSEN_N} mm also counts, for ${rules.times(rules.chosen.cost_per_year_per_1000_policies_inr).toFixed(1)}× the cost` : "missed payouts"}
        tip={`A missed payout: rain at the person's own address was probably 80 mm or more, but their policy paid nothing. Counted over 15 sample policies and 20 years. Counting any rain next door would cost ${Math.round(maxTimes)}× as much.`}
        picture={rules && (
          <div className="space-y-1.5 text-[12px]">
            <CostBar label="Own area only" x={1} max={maxTimes} />
            <CostBar label={`Neighbour ${CHOSEN_N} mm`} x={rules.times(rules.chosen.cost_per_year_per_1000_policies_inr)} max={maxTimes} strong />
            <CostBar label="Any neighbour" x={maxTimes} max={maxTimes} />
          </div>
        )}
      />

      <FindingCard
        title="The data source matters"
        number={imd !== null && model !== null ? `${Math.round(imd)} vs ${Math.round(model)} mm` : null}
        label="rain on the same heavy days: IMD rain gauges vs the ERA5 weather model"
        tip="IMD builds its rain map from thousands of rain gauges in India. ERA5 is a global computer weather model, widely used and free, but it smooths out short, local downpours. Pay on ERA5 and heavy-rain days get missed."
        picture={imd !== null && model !== null && (
          <div className="space-y-1.5 text-[12px]">
            <SourceBar label="IMD gauges" mm={imd} max={imd} strong />
            <SourceBar label="ERA5 model" mm={model} max={imd} />
          </div>
        )}
      />
    </div>
  );
}

function FindingCard({ title, number, label, tip, picture }: {
  title: string; number: string | null; label: string; tip?: string; picture: ReactNode;
}) {
  return (
    <article className="flex min-w-0 flex-col rounded-xl border border-slate-200 bg-white p-6">
      <p className="text-[13px] font-medium text-slate-500">{title}</p>
      <div className="mt-3">
        {number === null ? <Skeleton h="h-10 w-32" /> : (
          <p className="text-[36px] font-semibold leading-none tracking-tight tabular-nums text-slate-900">{number}</p>
        )}
        <p className="mt-2 text-sm leading-snug text-slate-600">
          {label}
          {tip && <InfoTip text={tip} />}
        </p>
      </div>
      <div className="mt-auto pt-5">{picture || <Skeleton h="h-14" />}</div>
    </article>
  );
}

/** One area's rain as a small coloured tile: darker blue = more rain (same scale idea as the map). */
function RainSquare({ mm, place }: { mm: number; place: string }) {
  const heavy = mm >= 80;
  return (
    <div className={`rounded-md px-2.5 py-2 text-[12px] ${heavy ? "bg-blue-700 text-white" : "bg-sky-100 text-slate-700"}`}>
      <div className="flex items-baseline justify-between gap-1">
        <span className="text-sm font-semibold tabular-nums">{Math.round(mm)} mm</span>
        {heavy ? <span className="rounded-full bg-white px-1.5 font-semibold text-fired">● Paid</span> : <span className="text-slate-500">Not paid</span>}
      </div>
      <div className={heavy ? "text-blue-100" : "text-slate-500"}>{place}</div>
    </div>
  );
}

function CostBar({ label, x, max, strong = false }: { label: string; x: number; max: number; strong?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <span className={`w-28 shrink-0 ${strong ? "font-semibold text-slate-900" : "text-slate-500"}`}>{label}</span>
      <div className="h-1.5 flex-1 rounded-full bg-slate-100">
        <div className={`h-1.5 rounded-full ${strong ? "bg-brand" : "bg-slate-300"}`} style={{ width: `${(x / max) * 100}%` }} />
      </div>
      <span className="w-8 text-right tabular-nums text-slate-600">{x.toFixed(1)}×</span>
    </div>
  );
}

function SourceBar({ label, mm, max, strong = false }: { label: string; mm: number; max: number; strong?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <span className={`w-20 shrink-0 ${strong ? "font-semibold text-slate-900" : "text-slate-500"}`}>{label}</span>
      <div className="h-1.5 flex-1 rounded-full bg-slate-100">
        <div className={`h-1.5 rounded-full ${strong ? "bg-brand" : "bg-slate-300"}`} style={{ width: `${Math.max(4, (mm / max) * 100)}%` }} />
      </div>
      <span className="w-12 text-right tabular-nums text-slate-600">{Math.round(mm)} mm</span>
    </div>
  );
}
