// Insights: 20 years of real IMD rain replayed against the 15 sample policies.
// Top: the three findings and a simple picture of three payout rules.
// Lower down, or behind "Show ..." buttons: every rule, per-area and per-PIN history,
// the neighbour comparison and the IMD vs ERA5 check.

import { Fragment, useState } from "react";
import { api, type AreaMismatch, type Backtest, type Pincode, type RuleRow, type RulesCompare } from "../api";
import Findings, { CHOSEN_N, keyRules } from "../components/Findings";
import InfoTip from "../components/InfoTip";
import { Badge, Card, CardTitle, ErrorText, Page, PageHeader, Skeleton } from "../components/ui";
import { longDate, rupees, shortDate } from "../lib/format";
import { useLoad, type Load } from "../lib/useLoad";

const SAMPLE_PREMIUM = 699; // what the sample policies charge per year

const RULE_NAMES: Record<string, { name: string; text: string }> = {
  tiered: { name: "Own area only", text: "Pay on the rain in your own 25 km area (₹300 from 80 mm, ₹600 from 120 mm, ₹1,000 from 150 mm)" },
  tiered_neighbour: { name: "Any neighbour", text: "Pay on the heaviest rain in your area or any of the 8 areas around it" },
  flat_80: { name: "Own area, one amount", text: "₹300 on any day your own area gets 80 mm or more" },
  local_1in5: { name: "Higher local level", text: "Start paying only at rain your area sees about once in 5 years" },
};

function ruleLabel(r: RuleRow) {
  if (r.neighbour_level_mm !== null) {
    return { name: `Neighbour from ${r.neighbour_level_mm} mm`, text: `Own area from 80 mm; an area next door counts only from ${r.neighbour_level_mm} mm` };
  }
  return RULE_NAMES[r.rule] ?? { name: r.rule, text: r.description };
}

const perPolicy = (r: RuleRow) => r.cost_per_year_per_1000_policies_inr / 1000;

export default function InsightsPage() {
  const compare = useLoad((s) => api.rulesCompare(s), []);
  const pincodes = useLoad((s) => api.pincodes(s), []);
  const mismatch = useLoad((s) => api.areaMismatch(s), []);

  return (
    <Page>
      <PageHeader kicker="Full analysis" title="What 20 years of real rain tell us">
        We replayed every day of official rain from 2006 to 2025 against 15 sample policies in Hyderabad.
      </PageHeader>

      <Findings compare={compare} mismatch={mismatch} />
      <p className="mt-4 text-sm text-slate-500">
        We have no data on what people actually lost, so these numbers compare rain measurements with each other, not with real damage.
        <InfoTip text="A 'missed payout' means: rain at the person's exact address (estimated from the 4 nearest IMD measurements) was 80 mm or more, but the rule paid nothing. An 'extra payout' means the rule paid but that estimate stayed under 80 mm." />
      </p>

      <div className="mt-8">
        {!compare ? <Card><Skeleton h="h-6" /><div className="mt-4"><Skeleton h="h-40" /></div></Card>
          : compare.error ? <Card><ErrorText text={compare.error} /></Card>
          : <RulesSection c={compare.data!} />}
      </div>

      <Card className="mt-5">
        <CardTitle
          title="How often would each area have paid?"
          tip="Each 25 km area gets one rain number from IMD, so every sample policy in it has the same history. 'Fair price' is the average payout per year; a real insurer adds running costs and a safety margin."
        />
        {!pincodes ? <Skeleton h="h-40" /> : pincodes.error ? <ErrorText text={pincodes.error} /> : <AreaHistory pincodes={pincodes.data!} />}
      </Card>

      <h2 className="mb-3 mt-10 text-sm font-semibold text-slate-900">More detail</h2>
      <div className="grid gap-5 lg:grid-cols-2">
        <NeighbourCard mismatch={mismatch} />
        <Card>
          <CardTitle
            title="Rain gauges (IMD) vs a weather model (ERA5)"
            tip="IMD builds its rain map from thousands of rain gauges in India. ERA5 is a global computer weather model (about 31 km squares). Payouts here use IMD; ERA5 is only a cross-check."
          />
          {!compare ? <Skeleton h="h-40" /> : compare.error ? <ErrorText text={compare.error} /> : <Era5View c={compare.data!} />}
        </Card>
      </div>
    </Page>
  );
}

function RulesSection({ c }: { c: RulesCompare }) {
  const [showAll, setShowAll] = useState(false);
  const key = keyRules(c);
  const three = key ? [key.own, key.chosen, key.anyNeighbour] : c.rules.slice(0, 3);
  const maxMissed = Math.max(...three.map((r) => r.missed_days), 1);
  const maxCost = Math.max(...three.map(perPolicy));

  return (
    <Card>
      <CardTitle
        title="Three ways to decide who gets paid"
        tip={`Counted over ${c.policies} sample policies and ${c.years} years (${c.first_year}–${c.last_year}).`}
      />
      <div className="space-y-4">
        {three.map((r) => {
          const chosen = r.neighbour_level_mm === CHOSEN_N;
          const label = ruleLabel(r);
          return (
            <div key={r.rule} className={`grid gap-3 rounded-xl p-4 sm:grid-cols-[1.2fr_1fr_1fr] sm:items-center ${chosen ? "bg-brand/[0.06] ring-1 ring-brand/30" : "bg-slate-50"}`}>
              <div>
                <p className="flex flex-wrap items-center gap-2 font-semibold text-slate-900">
                  {label.name} {chosen && <Badge tone="blue">Best balance</Badge>}
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{label.text}</p>
              </div>
              <Bar label="Missed payouts" value={String(r.missed_days)} pct={(r.missed_days / maxMissed) * 100} tone="slate" />
              <Bar label="Cost per policy, per year" value={rupees(perPolicy(r))} pct={(perPolicy(r) / maxCost) * 100} tone={chosen ? "brand" : "light"} />
            </div>
          );
        })}
      </div>

      <button onClick={() => setShowAll(!showAll)} className="mt-4 text-sm font-medium text-brand hover:underline" aria-expanded={showAll}>
        {showAll ? "Hide other rules" : `Show all ${c.rules.length} rules`}
      </button>
      {showAll && <AllRulesTable c={c} />}
    </Card>
  );
}

function Bar({ label, value, pct, tone }: { label: string; value: string; pct: number; tone: "slate" | "brand" | "light" }) {
  const colour = { slate: "bg-slate-400", brand: "bg-brand", light: "bg-brand/35" }[tone];
  return (
    <div>
      <div className="flex items-baseline justify-between text-xs text-slate-500">
        <span>{label}</span>
        <span className="text-base font-semibold tabular-nums text-slate-900">{value}</span>
      </div>
      <div className="mt-1 h-2 rounded-full bg-white ring-1 ring-slate-200">
        <div className={`h-2 rounded-full ${colour}`} style={{ width: `${Math.max(pct, 2)}%` }} />
      </div>
    </div>
  );
}

function AllRulesTable({ c }: { c: RulesCompare }) {
  const base = c.rules.filter((r) => r.neighbour_level_mm === null);
  const levels = c.rules.filter((r) => r.neighbour_level_mm !== null);
  const row = (r: RuleRow) => {
    const chosen = r.neighbour_level_mm === CHOSEN_N;
    const label = ruleLabel(r);
    return (
      <tr key={r.rule} className={chosen ? "bg-brand/[0.06]" : ""}>
        <td className="px-5 py-2.5 sm:px-6">
          <div className="flex flex-wrap items-center gap-2 font-medium text-slate-900">{label.name}{chosen && <Badge tone="blue">Best balance</Badge>}</div>
          <div className="text-xs text-slate-500">{label.text}</div>
        </td>
        <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">{r.payout_days}</td>
        <td className="px-3 py-2.5 text-right font-medium tabular-nums text-slate-900">{r.missed_days}</td>
        <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">{r.extra_days}</td>
        <td className="px-5 py-2.5 text-right tabular-nums text-slate-900 sm:px-6">{rupees(perPolicy(r))}</td>
      </tr>
    );
  };
  return (
    <div className="-mx-5 mt-4 overflow-x-auto sm:-mx-6">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="border-y border-slate-100 bg-slate-50 text-xs text-slate-500">
          <tr>
            <th className="px-5 py-2 font-medium sm:px-6">Rule</th>
            <th className="px-3 py-2 text-right font-medium">Payouts</th>
            <th className="px-3 py-2 text-right font-medium">Missed</th>
            <th className="px-3 py-2 text-right font-medium">Extra <InfoTip text="Paid, although rain at the person's address was probably under 80 mm." /></th>
            <th className="px-5 py-2 text-right font-medium sm:px-6">Cost per policy / year</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {base.map(row)}
          <tr><td colSpan={5} className="bg-slate-50 px-5 py-1.5 text-xs font-medium text-slate-500 sm:px-6">Count an area next door only from a higher level</td></tr>
          {levels.map(row)}
        </tbody>
      </table>
      <p className="mt-3 px-5 text-xs text-slate-500 sm:px-6">
        Counted per person per day, over {c.policies} sample policies and {c.years} years. The sample policies cost {rupees(SAMPLE_PREMIUM)} a year.
      </p>
    </div>
  );
}

/** One row per 25 km area (all PINs in it share one rain number), with "Show each PIN code" for the full list. */
function AreaHistory({ pincodes }: { pincodes: Pincode[] }) {
  const [showPins, setShowPins] = useState(false);
  // Group the PINs by 25 km area. Every PIN in an area reads the same rain, so its 20-year
  // history is identical: one request per area (3) instead of one per PIN (15).
  const pinGroups = new Map<string, Pincode[]>();
  for (const pin of pincodes) {
    const key = `${pin.cell_lat},${pin.cell_lon}`;
    pinGroups.set(key, [...(pinGroups.get(key) ?? []), pin]);
  }
  const groupList = [...pinGroups.values()];
  const results = useLoad((s) => Promise.all(groupList.map((g) => api.backtestPin(g[0].pincode, s))), [pincodes]);
  if (!results) return <Skeleton h="h-40" />;
  if (results.error) return <ErrorText text={results.error} />;

  const groups = new Map<string, { pin: Pincode; b: Backtest }[]>();
  groupList.forEach((g, k) => groups.set(g[0].pincode, g.map((pin) => ({ pin, b: results.data![k] }))));
  const areas = [...groups.values()];
  const places = (rows: { pin: Pincode }[]) => {
    const names = rows.map((r) => r.pin.area);
    return names.length <= 3 ? names.join(", ") : `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`;
  };

  return (
    <div>
      <ul className="divide-y divide-slate-100">
        {areas.map((rows) => {
          const b = rows[0].b; // same rain for every PIN in the area
          return (
            <li key={rows[0].pin.pincode} className="grid gap-3 py-3 sm:grid-cols-[1.3fr_1fr_1fr] sm:items-center">
              <div>
                <p className="font-medium text-slate-900">{places(rows)}</p>
                <p className="text-xs text-slate-500">{rows.length} sample PIN code{rows.length > 1 ? "s" : ""} · one rain number</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Paid in <b className="text-slate-900">{b.years_with_any_payout} of {b.years}</b> years</p>
                <div className="mt-1"><YearStrip b={b} /></div>
              </div>
              <div>
                <p className="text-xs text-slate-500">Fair price <b className="text-slate-900">{rupees(b.fair_premium_inr)}</b> a year vs {rupees(SAMPLE_PREMIUM)} charged</p>
                <PremiumBar fair={b.fair_premium_inr} />
              </div>
            </li>
          );
        })}
      </ul>
      <button onClick={() => setShowPins(!showPins)} className="mt-2 text-sm font-medium text-brand hover:underline" aria-expanded={showPins}>
        {showPins ? "Hide PIN codes" : "Show each PIN code"}
      </button>
      {showPins && (
        <div className="-mx-5 mt-3 overflow-x-auto sm:-mx-6">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="border-y border-slate-100 bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="px-5 py-2 font-medium sm:px-6">PIN code</th>
                <th className="px-3 py-2 font-medium">Years paid</th>
                <th className="px-3 py-2 font-medium">Wettest day</th>
                <th className="px-5 py-2 text-right font-medium sm:px-6">Fair price / year</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {areas.map((rows) => (
                <Fragment key={rows[0].pin.pincode}>
                  {rows.map(({ pin, b }) => (
                    <tr key={pin.pincode}>
                      <td className="px-5 py-2 sm:px-6"><span className="font-medium tabular-nums text-slate-900">{pin.pincode}</span> <span className="text-slate-500">{pin.area}</span></td>
                      <td className="px-3 py-2 tabular-nums text-slate-700">{b.years_with_any_payout} of {b.years}</td>
                      <td className="px-3 py-2 text-xs text-slate-600">{b.wettest_day ? `${Math.round(b.wettest_day.rain_mm)} mm · ${longDate(b.wettest_day.date)}` : "–"}</td>
                      <td className="px-5 py-2 text-right tabular-nums text-slate-900 sm:px-6">{rupees(b.fair_premium_inr)}</td>
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function NeighbourCard({ mismatch }: { mismatch: Load<AreaMismatch> | null }) {
  return (
    <Card>
      <CardTitle
        title="Rain next door"
        tip="For each 25 km area with sample policies, we compare it with each area touching it, day by day, over 20 years."
      />
      {!mismatch ? <Skeleton h="h-40" /> : mismatch.error ? <ErrorText text={mismatch.error} /> : (() => {
        const m = mismatch.data!;
        const pct = Math.round(m.mismatch_pct ?? 0);
        return (
          <div>
            <p className="text-sm leading-relaxed text-slate-600">
              On {m.both_fired_days + m.only_one_fired_days} occasions from {m.first_year} to {m.last_year}, 80 mm fell in a Hyderabad
              sample area or the area next to it. Only {m.both_fired_days} times did both get it. The other {m.only_one_fired_days} times
              ({pct}%), only one did, so two people a few km apart, either side of the line, would be paid differently.
            </p>
            <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-slate-100" aria-hidden>
              <div className="bg-brand" style={{ width: `${100 - pct}%` }} />
              <div className="ml-0.5 bg-slate-400" style={{ width: `${pct}%` }} />
            </div>
            <div className="mt-1.5 flex justify-between text-[11px] text-slate-500">
              <span>Both areas: {m.both_fired_days}</span>
              <span>Only one: {m.only_one_fired_days}</span>
            </div>
            {m.pincodes_per_cell && (
              <p className="mt-3 text-xs text-slate-500">
                Our 15 sample PIN codes fall in just {Object.keys(m.pincodes_per_cell).length} of these 25 km areas.
              </p>
            )}
          </div>
        );
      })()}
    </Card>
  );
}

function Era5View({ c }: { c: RulesCompare }) {
  const e = c.era5_comparison;
  if (!e) return <p className="text-sm text-slate-600">No ERA5 history stored yet. Run the backfill to fill it in.</p>;
  return (
    <div>
      <p className="text-sm leading-relaxed text-slate-600">
        From {shortDate(e.first_date)} to {shortDate(e.last_date)}, IMD's gauges showed 80 mm or more at a sample PIN code
        on {e.imd_heavy_pin_days} occasions. On those days IMD measured about <b className="text-slate-900">{Math.round(e.median_imd_mm_on_imd_heavy_days ?? 0)} mm</b> and
        the ERA5 model about <b className="text-slate-900">{Math.round(e.median_era5_mm_on_imd_heavy_days ?? 0)} mm</b>. ERA5 agreed it was a heavy day {e.era5_also_heavy} times.
      </p>
      <p className="mt-3 text-sm leading-relaxed text-slate-600">
        A model smooths out short, local downpours. That's why payouts here follow IMD, and ERA5 is only a cross-check.
      </p>
      <p className="mt-3 text-xs text-slate-500">
        A small sample: ERA5 history here starts in 2024. Day-to-day, the two agree only loosely (correlation {e.daily_correlation.toFixed(2)}).
      </p>
    </div>
  );
}

function YearStrip({ b }: { b: Backtest }) {
  return (
    <div className="flex gap-[2px]" aria-label={`${b.years_with_any_payout} of ${b.years} years paid`}>
      {b.per_year.map((y) => (
        <span key={y.year} title={`${y.year}: wettest day ${y.max_rain_mm === null ? "–" : Math.round(y.max_rain_mm)} mm${y.payout_inr ? `, paid ${rupees(y.payout_inr)}` : ""}`}
          className={`h-4 w-[7px] rounded-[2px] ${y.payout_inr > 0 ? "bg-fired" : "bg-slate-200"}`} />
      ))}
    </div>
  );
}

function PremiumBar({ fair }: { fair: number }) {
  const pct = Math.min(100, (fair / SAMPLE_PREMIUM) * 100);
  return (
    <div className="mt-1.5 h-2 rounded-full bg-slate-100" aria-hidden>
      <div className="h-2 rounded-full bg-brand" style={{ width: `${pct}%` }} />
    </div>
  );
}
