// The Hyderabad page. It opens on the 2020 floods and says, in one sentence, what the
// engine would have done that day. Below: the map beside who would have been paid, then a
// compact "behind the scenes": what the daily pipeline actually recorded, and the policy list.

import { useMemo, useState } from "react";
import { api, type PayoutRow, type Policy, type Product, type Replay, type ReplayRow, type ReviewRow } from "../api";
import { DatePicker } from "../components/Controls";
import HyderabadMap, { type PinStatus } from "../components/HyderabadMap";
import InfoTip from "../components/InfoTip";
import PolicyForm from "../components/PolicyForm";
import { Badge, ErrorText, FiredBadge, Page, Section, ShowMoreButton, Skeleton, SubTitle } from "../components/ui";
import { rupees, shortDate } from "../lib/format";
import { activeOn, FLOOD_DAY, tierText } from "../lib/policy";
import { useLoad, type Load } from "../lib/useLoad";

const HYDERABAD = { lat: 17.385, lon: 78.4867 };
const PIPELINE_START = "2026-06-01"; // the sample policies start here, so the daily job records from this day
const FIRST_ROWS = 5; // policy rows shown before "Show all"

export default function HyderabadPage() {
  // Static lists, loaded once. `refresh` is bumped after a new policy is added.
  const [refresh, setRefresh] = useState(0);
  const pincodes = useLoad((s) => api.pincodes(s), []);
  const products = useLoad((s) => api.products(s), []);
  const policies = useLoad((s) => api.policies(s), [refresh]);
  // The newest IMD day we have (for the date picker and "Latest day").
  const latest = useLoad((s) => api.weather(HYDERABAD.lat, HYDERABAD.lon, undefined, s).then((w) => w.selected.date), []);

  const [day, setDay] = useState(FLOOD_DAY); // open on the 2020 floods
  const [selectedPin, setSelectedPin] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const replay = useLoad((s) => api.replay(day, s), [day, refresh]);
  const payouts = useLoad((s) => api.payouts(day, s), [day, refresh]);
  const review = useLoad((s) => api.reviewQueue(day, s), [day, refresh]);

  // Colour each PIN on the map by what would have happened there that day.
  const status = useMemo(() => {
    const out: Record<string, PinStatus> = {};
    for (const r of replay?.data?.results ?? []) {
      const s: PinStatus = r.outcome === "pay" ? "paid" : r.outcome === "review" ? "review" : "not_paid";
      if (out[r.pincode] !== "paid") out[r.pincode] = s; // "paid" wins if a PIN has several policies
    }
    return out;
  }, [replay]);

  const pinArea = useMemo(() => Object.fromEntries((pincodes?.data ?? []).map((p) => [p.pincode, p.area])), [pincodes]);
  const allWhatIf = !!replay?.data && replay.data.results.every((r) => !r.active_on_date);

  const summary = replay?.data?.summary;
  const chip = (active: boolean) =>
    `inline-flex h-9 items-center rounded-full border px-3.5 text-sm font-medium transition-colors ${
      active ? "border-brand bg-brand/10 text-brand" : "border-slate-200 text-slate-600 hover:border-slate-300 hover:text-slate-900"
    }`;

  return (
    <Page>
      {/* The headline: one sentence about the chosen day. */}
      <header className="max-w-4xl">
        <h1 className="text-[28px] font-semibold leading-[1.2] tracking-tight text-slate-900 sm:text-[40px]">
          {!replay ? <span className="text-slate-300">Loading {shortDate(day)}…</span>
            : replay.error ? shortDate(day)
            : <Headline r={replay.data!} />}
        </h1>
        <p className="mt-4 text-base leading-relaxed text-slate-600">
          {allWhatIf && "The sample policies start in 2026, so this shows what they would have paid. "}
          Pick any day since 2006 to see who would have been paid.
        </p>
      </header>

      <div className="mt-8 flex flex-wrap items-center gap-2">
        <DatePicker date={day} latest={latest?.data} onChange={setDay} />
        <button onClick={() => setDay(FLOOD_DAY)} className={chip(day === FLOOD_DAY)}>14 Oct 2020 flood</button>
        {latest?.data && (
          <button onClick={() => setDay(latest.data!)} className={chip(day === latest.data)}>Latest day</button>
        )}
      </div>

      {replay?.error && <div className="mt-6"><ErrorText text={replay.error} /></div>}

      {/* Map (about 60%) and the list (about 40%), the same height; stacked on a phone. */}
      <div className="mt-8 grid gap-8 lg:h-[560px] lg:grid-cols-[3fr_2fr]">
        <div className="flex min-w-0 flex-col">
          <div className="relative h-[340px] overflow-hidden rounded-xl border border-slate-200 sm:h-[440px] lg:h-auto lg:flex-1">
            {pincodes?.error ? <div className="p-5"><ErrorText text={pincodes.error} /></div> : (
              <HyderabadMap pincodes={pincodes?.data ?? []} status={status} selectedPin={selectedPin} onSelectPin={setSelectedPin} />
            )}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[13px] text-slate-500">
            <span className="flex items-center gap-1.5"><Dot color="bg-fired" /> would be paid</span>
            <span className="flex items-center gap-1.5"><Dot color="bg-brand" /> not paid</span>
            <span className="flex items-center gap-1.5">
              <span className="h-3 w-4 border-[1.5px] border-dashed border-brand bg-brand/5" /> 25 km rain area
              <InfoTip text="IMD measures one rain number per 25 km square. Every PIN code inside a square gets the same number, so the same payout, even if the downpour only hit one corner." />
            </span>
          </div>
        </div>

        <div className="flex min-h-0 min-w-0 flex-col">
          <div className="flex items-baseline justify-between gap-3 border-b border-slate-200 pb-3">
            <h2 className="text-lg font-semibold text-slate-900">
              Who would have been paid
              <InfoTip text="A dry run: every sample policy is checked against that day's IMD rain, exactly as the daily job would. Nothing is saved." />
            </h2>
            {selectedPin
              ? <button onClick={() => setSelectedPin(null)} className="text-sm font-medium text-brand hover:text-brand-dark">Show all</button>
              : summary && <span className="text-[13px] text-slate-500">{summary.would_pay} of {summary.policies} paid</span>}
          </div>
          <div className="min-h-0 flex-1 lg:overflow-y-auto">
            {!replay ? <div className="pt-4"><Skeleton h="h-80" /></div> : replay.error ? <div className="pt-4"><ErrorText text={replay.error} /></div> : (
              <ResultList rows={replay.data!.results} pinArea={pinArea} selectedPin={selectedPin} onSelectPin={setSelectedPin} showWhatIf={!allWhatIf} />
            )}
          </div>
        </div>
      </div>

      {/* Behind the scenes: collapsed, for people who want to see the machinery. */}
      <Section
        title="Behind the scenes"
        intro="What the daily pipeline actually saved for this day, and the sample policies it checks."
        className="border-t border-slate-200 pt-12"
      >
        <SubTitle tip="Every morning one Airflow job runs these four steps. It saves real recorded payouts (at most one per policy per day) and holds back doubtful readings for a person to check instead of paying.">
          Recorded on {shortDate(day)}
        </SubTitle>
        <Pipeline />
        <div className="mt-4 max-w-2xl">
          <Recorded day={day} payouts={payouts} review={review} pinArea={pinArea} />
        </div>

        <div className="mt-10 flex flex-wrap items-center justify-between gap-3">
          <SubTitle tip="Fictional people on real Hyderabad PIN codes. The terms follow public weather-insurance products: a fixed amount on a heavy-rain day.">
            Sample policies
          </SubTitle>
          {!adding && products?.data && pincodes?.data && (
            <button onClick={() => setAdding(true)} className="mb-3 h-9 rounded-lg border border-slate-300 px-3.5 text-sm font-semibold text-slate-800 hover:border-slate-400 hover:bg-slate-50">+ Add policy</button>
          )}
        </div>
        {adding && products?.data && pincodes?.data && (
          <div className="mb-6">
            <PolicyForm
              pincodes={pincodes.data}
              products={products.data}
              onCancel={() => setAdding(false)}
              onCreated={() => { setAdding(false); setRefresh((n) => n + 1); }}
            />
          </div>
        )}
        {!policies ? <Skeleton h="h-64" /> : policies.error ? <ErrorText text={policies.error} /> : (
          <PolicyTable policies={policies.data!} products={products?.data ?? []} pinArea={pinArea} today={latest?.data} />
        )}
      </Section>
    </Page>
  );
}

/** The four daily pipeline steps, in order, each with a one-line plain-English (i). */
const PIPELINE_STEPS = [
  { task: "fetch_weather", text: "Downloads the day's official IMD rainfall (plus Open-Meteo temperature and cloud) and saves it." },
  { task: "validate", text: "Checks each reading is present and in a sensible range; doubtful ones are flagged, not used." },
  { task: "evaluate_policies", text: "Compares each active policy with its area's rain and records any payout, at most once per day." },
  { task: "refresh_insights", text: "Not built yet: will refresh the 20-year rule comparison. For now the API computes it once at start-up." },
];

function Pipeline() {
  return (
    <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-2 text-xs">
      {PIPELINE_STEPS.map((step, k) => (
        <li key={step.task} className="flex items-center gap-1.5">
          {k > 0 && <span className="text-slate-400" aria-hidden>→</span>}
          <span className="inline-flex items-center rounded-md bg-slate-100 py-1 pl-2 pr-1.5 font-mono text-slate-700">
            {step.task}
            <InfoTip text={step.text} label={`What ${step.task} does`} />
          </span>
        </li>
      ))}
    </ol>
  );
}

/** "On 14 Oct 2020, 190 mm fell. All 15 sample policyholders would have been paid ₹11,500 automatically, with no claims." */
function Headline({ r }: { r: Replay }) {
  const rains = r.results.map((x) => x.rain_mm).filter((x): x is number => x !== null).sort((a, b) => a - b);
  const typical = rains.length ? Math.round(rains[Math.floor(rains.length / 2)]) : null;
  const range = rains.length ? `${Math.round(rains[0])}–${Math.round(rains[rains.length - 1])} mm` : "";
  const { would_pay: paid, policies: n, total_amount: total } = r.summary;
  const who = paid === n ? `All ${n} sample policyholders` : `${paid} of ${n} sample policyholders`;
  return (
    <>
      On {shortDate(r.date)}, {typical === null ? "no rain reading was available" : `${typical} mm fell`}
      <InfoTip text={`The middle reading across the sample PIN codes (they ranged ${range}). IMD's rain day for ${shortDate(r.date)} runs from 08:30 IST the day before to 08:30 IST on this date.`} />
      {". "}
      {paid > 0
        ? <>{who} would have been paid <span className="text-fired">{rupees(total)}</span> automatically, with no claims.</>
        : typical !== null && typical < 80 ? "That's under 80 mm, so no one would have been paid." : "No one would have been paid."}
    </>
  );
}

const Dot = ({ color }: { color: string }) => <span className={`h-3 w-3 rounded-full border-2 border-white ring-1 ring-slate-200 ${color}`} />;

function Recorded({ day, payouts, review, pinArea }: {
  day: string;
  payouts: Load<PayoutRow[]> | null;
  review: Load<ReviewRow[]> | null;
  pinArea: Record<string, string>;
}) {
  if (!payouts || !review) return <Skeleton h="h-20" />;
  if (payouts.error || review.error) return <ErrorText text={payouts.error ?? review.error!} />;
  const paid = payouts.data!;
  const held = review.data!;
  if (!paid.length && !held.length && day < PIPELINE_START) {
    return (
      <p className="text-sm leading-relaxed text-slate-600">
        The daily pipeline records real payouts from 1 June 2026, when the sample policies start. For past days like this one,
        see the replay above.
      </p>
    );
  }
  if (!paid.length && !held.length) {
    return (
      <p className="text-sm leading-relaxed text-slate-600">
        Nothing was saved for this day: no active policy reached 80 mm, or the daily job has not run for it yet.
      </p>
    );
  }
  return (
    <ul className="divide-y divide-slate-100 text-sm">
      {paid.map((p) => (
        <li key={`p${p.id}`} className="flex items-center justify-between gap-2 py-2">
          <span><b className="font-medium text-slate-900">{p.holder_name}</b> <span className="text-slate-500">· {p.pincode} {pinArea[p.pincode]}</span></span>
          <FiredBadge>{rupees(p.amount)} · {p.rain_mm} mm</FiredBadge>
        </li>
      ))}
      {held.map((r) => (
        <li key={`r${r.id}`} className="py-2">
          <div className="flex items-center justify-between gap-2">
            <span><b className="font-medium text-slate-900">{r.holder_name}</b> <span className="text-slate-500">· {r.pincode}</span></span>
            <Badge tone="amber">Being checked</Badge>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">{r.reason}</p>
        </li>
      ))}
    </ul>
  );
}

function ResultList({ rows, pinArea, selectedPin, onSelectPin, showWhatIf }: {
  rows: ReplayRow[]; pinArea: Record<string, string>; selectedPin: string | null;
  onSelectPin: (pin: string | null) => void; showWhatIf: boolean;
}) {
  const shown = selectedPin ? rows.filter((r) => r.pincode === selectedPin) : rows;
  return (
    <ul className="divide-y divide-slate-100 text-sm">
      {shown.map((r) => (
        <li key={r.policy_id}>
          <button onClick={() => onSelectPin(r.pincode === selectedPin ? null : r.pincode)}
            className="flex w-full items-center justify-between gap-3 py-2.5 pr-1 text-left hover:bg-slate-50/80">
            <span className="min-w-0">
              <span className="font-medium text-slate-900">{r.holder_name}</span>
              {showWhatIf && !r.active_on_date && <span className="ml-1.5"><Badge tone="amber" title="This policy wasn't active on this day">what if</Badge></span>}
              <span className="block truncate text-xs text-slate-500">
                {pinArea[r.pincode] ?? r.pincode} · {r.rain_mm === null ? "no reading" : `${Math.round(r.rain_mm)} mm`}
              </span>
            </span>
            {r.outcome === "pay" ? <FiredBadge>{rupees(r.amount)}</FiredBadge>
              : r.outcome === "review" ? <Badge tone="amber" title={r.reason ?? undefined}>Being checked</Badge>
              : <span className="text-xs text-slate-500">Not paid</span>}
          </button>
        </li>
      ))}
    </ul>
  );
}

function PolicyTable({ policies, products, pinArea, today }: { policies: Policy[]; products: Product[]; pinArea: Record<string, string>; today?: string }) {
  const [showAll, setShowAll] = useState(false);
  const productById = Object.fromEntries(products.map((p) => [p.id, p]));
  const shown = showAll ? policies : policies.slice(0, FIRST_ROWS);
  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-b border-slate-200 text-[13px] text-slate-500">
            <tr>
              <th className="py-2 pr-3 font-medium">Policyholder</th>
              <th className="px-3 py-2 font-medium">PIN code</th>
              <th className="px-3 py-2 font-medium">Cover <InfoTip text="Flat: ₹300 on any day with 80 mm or more. Stepped: ₹300 from 80 mm, ₹600 from 120 mm, ₹1,000 from 150 mm." /></th>
              <th className="px-3 py-2 font-medium">Dates</th>
              <th className="py-2 text-right font-medium">Premium</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {shown.map((p) => {
              const product = productById[p.product_id];
              return (
                <tr key={p.id}>
                  <td className="py-2.5 pr-3">
                    <div className="font-medium text-slate-900">{p.holder_name}</div>
                    <div className="text-xs text-slate-500">{p.role}</div>
                  </td>
                  <td className="px-3 py-2.5 tabular-nums text-slate-700">{p.pincode} <span className="text-slate-400">{pinArea[p.pincode]}</span></td>
                  <td className="px-3 py-2.5 text-slate-700" title={product ? tierText(product.tiers) : undefined}>
                    {productLabel(product?.name) ?? `#${p.product_id}`}
                  </td>
                  <td className="px-3 py-2.5 text-xs text-slate-600">
                    {shortDate(p.start_date)} – {shortDate(p.end_date)}
                    {today && <span className="ml-2">{activeOn(p, today) ? <Badge tone="blue">active</Badge> : <Badge>{p.start_date > today ? "starts later" : "ended"}</Badge>}</span>}
                  </td>
                  <td className="py-2.5 text-right tabular-nums text-slate-900">{rupees(p.premium)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {policies.length > FIRST_ROWS && (
        <ShowMoreButton open={showAll} onToggle={() => setShowAll(!showAll)} label={`Show all ${policies.length}`} hideLabel={`Show first ${FIRST_ROWS}`} />
      )}
    </div>
  );
}

/** "Heavy Rain Cover - Tiered" -> "Stepped" (plain word for the 80/120/150 mm levels). */
export const productLabel = (name?: string) =>
  name?.replace("Heavy Rain Cover - ", "").replace("Tiered", "Stepped");
