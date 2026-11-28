// Insights: 20 years of real IMD rain, replayed against our sample policies.
//   - which trigger rule balances missed payouts, extra payouts and cost (GET /rules/compare),
//   - how often each PIN would have paid and its fair premium (GET /backtest per PIN),
//   - how often neighbouring cells disagree (GET /mismatch),
//   - how IMD compares with the ERA5 model data (part of /rules/compare).

import { Fragment } from "react";
import { api, type Backtest, type Pincode, type RuleRow, type RulesCompare } from "../api";
import { Badge, Card, CardTitle, ErrorText, Page, PageHeader, Skeleton } from "../components/ui";
import { longDate, rupees, shortDate } from "../lib/format";
import { useLoad } from "../lib/useLoad";

const SAMPLE_PREMIUM = 699; // the tiered sample policies' premium
const CHOSEN_N = 100; // the neighbour level we settled on

const RULE_NAMES: Record<string, { name: string; text: string }> = {
  flat_80: { name: "Flat 80 mm", text: "₹300 on any day the policy's own cell has 80 mm or more" },
  tiered: { name: "Tiered", text: "80 / 120 / 150 mm → ₹300 / 600 / 1,000, own cell only" },
  tiered_neighbour: { name: "Tiered + any neighbour", text: "Tiers on the wettest of the own cell and its 8 neighbours" },
  local_1in5: { name: "Local 1-in-5-year level", text: "First tier moved up to the rain this cell sees about once in 5 years" },
};

function ruleLabel(r: RuleRow) {
  if (r.neighbour_level_mm !== null) {
    return { name: `Neighbour counts from ${r.neighbour_level_mm} mm`, text: `Own cell from 80 mm; a neighbouring cell only from ${r.neighbour_level_mm} mm` };
  }
  return RULE_NAMES[r.rule] ?? { name: r.rule, text: r.description };
}

export default function InsightsPage() {
  const compare = useLoad((s) => api.rulesCompare(s), []);
  const pincodes = useLoad((s) => api.pincodes(s), []);
  const mismatch = useLoad((s) => api.areaMismatch(s), []);

  return (
    <Page>
      <PageHeader kicker="Insights · 20 years of real rain" title="Which trigger rule is fairest, and what does it cost?">
        We replayed every day from 2006 to 2025 of official IMD rainfall against all 15 sample policies and asked:
        how often does each rule pay when it should, pay when it shouldn't, and what would it cost an insurer?
      </PageHeader>

      {!compare ? <Card><Skeleton h="h-6" /><p className="mt-3 text-sm text-slate-500">Replaying 20 years of rain for 15 policies…</p><div className="mt-4"><Skeleton h="h-72" /></div></Card>
        : compare.error ? <Card><ErrorText text={compare.error} /></Card>
        : <RulesSection c={compare.data!} />}

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Card>
          <CardTitle
            kicker="Basis risk"
            title="Neighbours often disagree"
            tip="For each IMD cell holding our policies, we compare it with each adjacent cell, day by day, over 20 years."
          />
          {!mismatch ? <Skeleton h="h-40" /> : mismatch.error ? <ErrorText text={mismatch.error} /> : (() => {
            const m = mismatch.data!;
            const pct = Math.round(m.mismatch_pct ?? 0);
            return (
              <div>
                <div className="flex items-baseline gap-2">
                  <span className="text-4xl font-semibold tabular-nums tracking-tight text-slate-900">{pct}%</span>
                  <span className="text-sm text-slate-500">of heavy-rain days hit only one of two neighbouring cells</span>
                </div>
                <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-slate-100" aria-hidden>
                  <div className="bg-brand" style={{ width: `${100 - pct}%` }} />
                  <div className="ml-0.5 bg-slate-400" style={{ width: `${pct}%` }} />
                </div>
                <div className="mt-1.5 flex justify-between text-[11px] text-slate-500">
                  <span>Both reached 80 mm: {m.both_fired_days}</span>
                  <span>Only one did: {m.only_one_fired_days}</span>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-slate-600">
                  On {pct}% of the days that 80 mm fell in a Hyderabad policy cell or the cell next to it
                  ({m.first_year}–{m.last_year}, {m.pairs_compared} cell pairs), it fell in only one of them. Two riders
                  a few kilometres apart, either side of a cell edge, would get different payouts for the same storm.
                </p>
                {m.pincodes_per_cell && (
                  <ul className="mt-3 space-y-1 text-xs text-slate-500">
                    {Object.entries(m.pincodes_per_cell).map(([cell, pins]) => (
                      <li key={cell}><span className="font-medium text-slate-700">Cell {cell.replace(",", "° N, ")}° E:</span> {pins.join(", ")}</li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })()}
        </Card>

        <Card>
          <CardTitle
            kicker="Data source check"
            title="IMD rain gauges vs ERA5 model"
            tip="ERA5 is a global weather model reanalysis (~31 km) served by Open-Meteo. IMD's grid is built from thousands of rain gauges across India. Payouts use IMD; ERA5 is only a cross-check."
          />
          {!compare ? <Skeleton h="h-40" /> : compare.error ? <ErrorText text={compare.error} /> : <Era5View c={compare.data!} />}
        </Card>
      </div>

      <Card className="mt-5">
        <CardTitle
          kicker="Backtest per PIN"
          title="How often would each PIN have paid?"
          tip="The tiered product replayed on each PIN's own IMD cell, 2006–2025. Fair premium = the average payout per year. A real insurer adds running costs, a safety margin and profit on top."
        />
        {!pincodes ? <Skeleton h="h-72" /> : pincodes.error ? <ErrorText text={pincodes.error} /> : <BacktestTable pincodes={pincodes.data!} />}
      </Card>
    </Page>
  );
}

function RulesSection({ c }: { c: RulesCompare }) {
  const byName = Object.fromEntries(c.rules.map((r) => [r.rule, r]));
  const tiered = byName.tiered;
  const anyNeighbour = byName.tiered_neighbour;
  const chosen = c.rules.find((r) => r.neighbour_level_mm === CHOSEN_N);
  const times = (r: RuleRow) => (r.cost_per_year_per_1000_policies_inr / tiered.cost_per_year_per_1000_policies_inr).toFixed(1);
  const maxCost = Math.max(...c.rules.map((r) => r.cost_per_year_per_1000_policies_inr));
  const base = c.rules.filter((r) => r.neighbour_level_mm === null);
  const levels = c.rules.filter((r) => r.neighbour_level_mm !== null);

  return (
    <Card>
      {/* The finding, in plain English, computed from the numbers below. */}
      {tiered && anyNeighbour && chosen && (
        <div className="mb-5 rounded-xl bg-brand/5 p-4 sm:p-5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-brand">The finding</p>
          <p className="mt-1 text-[15px] leading-relaxed text-slate-800">
            Paying on the policy's own 25 km cell <b>misses {tiered.missed_days} of the {c.yardstick_payout_days} heavy-rain days</b> we
            estimate at policyholders' homes. Counting any neighbouring cell fixes that, but adds {anyNeighbour.extra_days} payouts
            on days the home estimate stayed below 80 mm and costs <b>{times(anyNeighbour)}× as much</b>. Letting a neighbour count
            only from <b>{CHOSEN_N} mm</b> cuts misses to {chosen.missed_days} for {times(chosen)}× the cost: the balance we chose.
          </p>
        </div>
      )}

      <div className="mb-5 flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-relaxed text-amber-900">
        <span aria-hidden className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-200 text-xs font-bold">!</span>
        <p>
          <b>We have no real loss data.</b> Nobody told us who actually lost a day's income. "Missed" and "extra" compare one
          rain number with another: the policy's IMD cell against a home-rain estimate blended from the 4 nearest cells at the
          PIN's exact location. So this measures <b>disagreement between measurements, not actual damage</b>.
        </p>
      </div>

      <CardTitle
        title="Trigger rules compared"
        tip={c.how_missed_is_defined}
        right={<span className="text-xs text-slate-500">{c.policies} policies × {c.years} years ({c.first_year}–{c.last_year})</span>}
      />
      <div className="-mx-5 overflow-x-auto sm:-mx-6">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-y border-slate-100 bg-slate-50 text-xs text-slate-500">
            <tr>
              <th className="px-5 py-2 font-medium sm:px-6">Rule</th>
              <th className="px-3 py-2 text-right font-medium">Paid days</th>
              <th className="px-3 py-2 text-right font-medium">Missed <span className="font-normal">(should have paid)</span></th>
              <th className="px-3 py-2 text-right font-medium">Extra <span className="font-normal">(paid, home was dry-ish)</span></th>
              <th className="px-5 py-2 font-medium sm:px-6">Cost per year, per 1,000 policies</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {base.map((r) => <RuleTr key={r.rule} r={r} maxCost={maxCost} />)}
            <tr><td colSpan={5} className="bg-slate-50 px-5 py-1.5 text-xs font-medium text-slate-500 sm:px-6">Neighbour check with a higher level N for the adjacent cells</td></tr>
            {levels.map((r) => <RuleTr key={r.rule} r={r} maxCost={maxCost} chosen={r.neighbour_level_mm === CHOSEN_N} />)}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-slate-500">
        Days are policy-days (15 policies × 20 years). Cost uses each rule's tier amounts; ₹{SAMPLE_PREMIUM} is the sample tiered premium.
      </p>
    </Card>
  );
}

function RuleTr({ r, maxCost, chosen = false }: { r: RuleRow; maxCost: number; chosen?: boolean }) {
  const label = ruleLabel(r);
  const perPolicy = r.cost_per_year_per_1000_policies_inr / 1000;
  return (
    <tr className={chosen ? "bg-brand/[0.06]" : ""}>
      <td className={`px-5 py-2.5 sm:px-6 ${chosen ? "border-l-4 border-brand !pl-4 sm:!pl-5" : ""}`}>
        <div className="flex flex-wrap items-center gap-2 font-medium text-slate-900">
          {label.name}
          {chosen && <Badge tone="blue">Chosen balance</Badge>}
        </div>
        <div className="text-xs text-slate-500">{label.text}</div>
      </td>
      <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">{r.payout_days}</td>
      <td className="px-3 py-2.5 text-right tabular-nums font-medium text-slate-900">{r.missed_days}</td>
      <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">{r.extra_days}</td>
      <td className="px-5 py-2.5 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="h-2 flex-1 rounded-full bg-slate-100" aria-hidden>
            <div className={`h-2 rounded-full ${chosen ? "bg-brand" : "bg-brand/40"}`} style={{ width: `${(r.cost_per_year_per_1000_policies_inr / maxCost) * 100}%` }} />
          </div>
          <span className="w-36 text-right tabular-nums text-slate-900">
            {rupees(r.cost_per_year_per_1000_policies_inr)}
            <span className="block text-[11px] text-slate-500">≈ {rupees(perPolicy)} per policy</span>
          </span>
        </div>
      </td>
    </tr>
  );
}

function Era5View({ c }: { c: RulesCompare }) {
  const e = c.era5_comparison;
  if (!e) return <p className="text-sm text-slate-600">No ERA5 history stored yet. Run the backfill to fill it in.</p>;
  return (
    <div>
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-lg bg-slate-50 px-3 py-2.5">
          <div className="text-[11px] text-slate-500">Heavy days in IMD (≥ {e.heavy_mm} mm)</div>
          <div className="text-lg font-semibold tabular-nums text-slate-900">{e.imd_heavy_pin_days}</div>
          <div className="text-[11px] text-slate-500">ERA5 agreed on {e.era5_also_heavy}</div>
        </div>
        <div className="rounded-lg bg-slate-50 px-3 py-2.5">
          <div className="text-[11px] text-slate-500">Rain on those days (median)</div>
          <div className="text-lg font-semibold tabular-nums text-slate-900">
            {e.median_imd_mm_on_imd_heavy_days ?? "–"} <span className="text-sm font-normal text-slate-500">vs</span> {e.median_era5_mm_on_imd_heavy_days ?? "–"} mm
          </div>
          <div className="text-[11px] text-slate-500">IMD vs ERA5</div>
        </div>
      </div>
      <p className="mt-3 text-sm leading-relaxed text-slate-600">
        Over {e.pin_days_compared.toLocaleString("en-IN")} PIN-days ({shortDate(e.first_date)} – {shortDate(e.last_date)}) the
        two agree only loosely (daily correlation {e.daily_correlation.toFixed(2)}). ERA5 is a weather model that smooths out
        short, local downpours, so on IMD's heaviest days it saw a fraction of the rain. <b className="font-semibold text-slate-800">
        The data source decides who gets paid as much as the threshold does</b>, which is why payouts follow IMD and ERA5 is only a
        cross-check. (A short window: ERA5 history here starts in 2024.)
      </p>
    </div>
  );
}

function BacktestTable({ pincodes }: { pincodes: Pincode[] }) {
  // One request per PIN (15 small ones), all at once.
  const results = useLoad((s) => Promise.all(pincodes.map((p) => api.backtestPin(p.pincode, s))), [pincodes]);
  if (!results) return <Skeleton h="h-72" />;
  if (results.error) return <ErrorText text={results.error} />;

  // Group the PINs by IMD cell: every PIN in a cell reads the same rain, so the rows repeat.
  const groups = new Map<string, { pin: Pincode; b: Backtest }[]>();
  pincodes.forEach((pin, k) => {
    const key = `${pin.cell_lat}° N, ${pin.cell_lon}° E`;
    groups.set(key, [...(groups.get(key) ?? []), { pin, b: results.data![k] }]);
  });

  return (
    <div>
      <div className="-mx-5 overflow-x-auto sm:-mx-6">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-y border-slate-100 bg-slate-50 text-xs text-slate-500">
            <tr>
              <th className="px-5 py-2 font-medium sm:px-6">PIN code</th>
              <th className="px-3 py-2 font-medium">Years that paid (of 20)</th>
              <th className="px-3 py-2 font-medium">Wettest day</th>
              <th className="px-5 py-2 font-medium sm:px-6">Fair premium vs ₹{SAMPLE_PREMIUM} sample premium</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {[...groups.entries()].map(([cell, rows]) => (
              <Fragment key={cell}>
                <tr><td colSpan={4} className="bg-slate-50/70 px-5 py-1.5 text-xs font-medium text-brand sm:px-6">IMD cell {cell} · {rows.length} PIN{rows.length > 1 ? "s" : ""}, one rain number</td></tr>
                {rows.map(({ pin, b }) => (
                  <tr key={pin.pincode}>
                    <td className="px-5 py-2.5 sm:px-6"><span className="tabular-nums font-medium text-slate-900">{pin.pincode}</span> <span className="text-slate-500">{pin.area}</span></td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <YearStrip b={b} />
                        <span className="tabular-nums text-slate-700">{b.years_with_any_payout}</span>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-xs text-slate-600">{b.wettest_day ? `${b.wettest_day.rain_mm} mm · ${longDate(b.wettest_day.date)}` : "–"}</td>
                    <td className="px-5 py-2.5 sm:px-6"><PremiumBar fair={b.fair_premium_inr} /></td>
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-slate-500">
        Each square is one year, 2006–2025; filled = at least one payout that year. The fair premium is the average yearly payout
        of the tiered product. The gap up to ₹{SAMPLE_PREMIUM} is what an insurer would need for costs, bad years and margin.
      </p>
    </div>
  );
}

function YearStrip({ b }: { b: Backtest }) {
  return (
    <div className="flex gap-[2px]" aria-label={`${b.years_with_any_payout} of ${b.years} years paid`}>
      {b.per_year.map((y) => (
        <span key={y.year} title={`${y.year}: wettest day ${y.max_rain_mm ?? "–"} mm${y.payout_inr ? `, paid ${rupees(y.payout_inr)}` : ""}`}
          className={`h-4 w-[7px] rounded-[2px] ${y.payout_inr > 0 ? "bg-fired" : "bg-slate-200"}`} />
      ))}
    </div>
  );
}

function PremiumBar({ fair }: { fair: number }) {
  const pct = Math.min(100, (fair / SAMPLE_PREMIUM) * 100);
  return (
    <div className="flex items-center gap-3">
      <div className="relative h-2 flex-1 rounded-full bg-slate-100" aria-hidden>
        <div className="h-2 rounded-full bg-brand" style={{ width: `${pct}%` }} />
      </div>
      <span className="w-28 text-right tabular-nums text-slate-900">
        {rupees(fair)}<span className="text-slate-500"> / yr</span>
        <span className="block text-[11px] text-slate-500">{Math.round(pct)}% of premium</span>
      </span>
    </div>
  );
}
