// The Hyderabad page. It opens on the 2020 floods and says, in one sentence, what the
// engine would have done that day. Below: the map, who would have been paid, and then
// "behind the scenes": what the daily pipeline actually recorded, and the policy list.

import { useMemo, useState } from "react";
import { api, type PayoutRow, type Policy, type Product, type Replay, type ReplayRow, type ReviewRow } from "../api";
import { DatePicker } from "../components/Controls";
import HyderabadMap, { type PinStatus } from "../components/HyderabadMap";
import InfoTip from "../components/InfoTip";
import PolicyForm from "../components/PolicyForm";
import { Badge, Card, CardTitle, ErrorText, FiredBadge, Page, Skeleton } from "../components/ui";
import { rupees, shortDate } from "../lib/format";
import { activeOn, FLOOD_DAY, tierText } from "../lib/policy";
import { useLoad, type Load } from "../lib/useLoad";

const HYDERABAD = { lat: 17.385, lon: 78.4867 };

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

  return (
    <Page>
      {/* The headline: one sentence about the chosen day. */}
      <div className="max-w-3xl">
        <p className="text-xs font-semibold uppercase tracking-wider text-brand">Hyderabad · replay a real day</p>
        <h1 className="mt-2 text-[24px] font-semibold leading-snug tracking-tight text-slate-900 sm:text-[30px]">
          {!replay ? <span className="text-slate-300">Loading {shortDate(day)}…</span>
            : replay.error ? shortDate(day)
            : <Headline r={replay.data!} />}
        </h1>
        <p className="mt-2 text-[15px] text-slate-600">
          {allWhatIf && "The sample policies start in 2026, so this shows what they would have paid. "}
          Pick any day since 2006 to see who would have been paid.
        </p>
      </div>

      <div className="mb-5 mt-5 flex flex-wrap items-center gap-2">
        <DatePicker date={day} latest={latest?.data} onChange={setDay} />
        <button
          onClick={() => setDay(FLOOD_DAY)}
          className={`flex h-10 items-center gap-2 rounded-lg border px-3 text-sm font-medium transition-colors ${
            day === FLOOD_DAY ? "border-brand bg-brand text-white" : "border-brand/40 bg-brand/5 text-brand hover:bg-brand/10"
          }`}
        >
          <span aria-hidden>☔</span> 2020 floods
        </button>
        {latest?.data && day !== latest.data && (
          <button onClick={() => setDay(latest.data!)} className="h-10 rounded-lg px-3 text-sm font-medium text-slate-600 hover:bg-slate-100">
            Latest day
          </button>
        )}
      </div>

      {replay?.error && <div className="mb-5"><ErrorText text={replay.error} /></div>}

      <div className="grid gap-5 lg:grid-cols-5">
        {/* Map */}
        <Card className="overflow-hidden !p-0 lg:col-span-3">
          <div className="relative h-[340px] sm:h-[480px]">
            {pincodes?.error ? <div className="p-5"><ErrorText text={pincodes.error} /></div> : (
              <HyderabadMap pincodes={pincodes?.data ?? []} status={status} selectedPin={selectedPin} onSelectPin={setSelectedPin} />
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-slate-100 px-4 py-3 text-xs text-slate-600">
            <span className="flex items-center gap-1.5"><Dot color="bg-fired" /> would be paid</span>
            <span className="flex items-center gap-1.5"><Dot color="bg-brand" /> not paid</span>
            <span className="flex items-center gap-1.5">
              <span className="h-3 w-4 border-[1.5px] border-dashed border-brand bg-brand/5" /> 25 km rain area
              <InfoTip text="IMD measures one rain number per 25 km square. Every PIN code inside a square gets the same number, so the same payout, even if the downpour only hit one corner." />
            </span>
          </div>
        </Card>

        {/* Who would have been paid */}
        <Card className="lg:col-span-2">
          <CardTitle
            title="Who would have been paid"
            tip="A dry run: every sample policy is checked against that day's IMD rain, exactly as the daily job would. Nothing is saved."
            right={selectedPin && <button onClick={() => setSelectedPin(null)} className="text-sm font-medium text-brand hover:underline">Show all</button>}
          />
          {!replay ? <Skeleton h="h-80" /> : replay.error ? <ErrorText text={replay.error} /> : (
            <ResultList rows={replay.data!.results} pinArea={pinArea} selectedPin={selectedPin} onSelectPin={setSelectedPin} showWhatIf={!allWhatIf} />
          )}
        </Card>
      </div>

      {/* Behind the scenes */}
      <h2 className="mb-3 mt-10 text-sm font-semibold text-slate-900">Behind the scenes</h2>
      <div className="grid gap-5 lg:grid-cols-5">
        <Card className="lg:col-span-2">
          <CardTitle
            title={`Recorded on ${shortDate(day)}`}
            tip="What the daily job actually saved for this day: real recorded payouts (at most one per policy per day), and readings held back for a person to check instead of paying."
          />
          <Recorded payouts={payouts} review={review} pinArea={pinArea} />
        </Card>

        <Card className="lg:col-span-3">
          <CardTitle
            title="Sample policies"
            tip="Fictional people on real Hyderabad PIN codes. The terms follow public weather-insurance products: a fixed amount on a heavy-rain day."
            right={!adding && products?.data && pincodes?.data && (
              <button onClick={() => setAdding(true)} className="h-9 rounded-lg bg-brand px-3.5 text-sm font-semibold text-white hover:bg-brand-dark">+ Add policy</button>
            )}
          />
          {adding && products?.data && pincodes?.data && (
            <div className="mb-4">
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
        </Card>
      </div>
    </Page>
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

function Recorded({ payouts, review, pinArea }: {
  payouts: Load<PayoutRow[]> | null;
  review: Load<ReviewRow[]> | null;
  pinArea: Record<string, string>;
}) {
  if (!payouts || !review) return <Skeleton h="h-20" />;
  if (payouts.error || review.error) return <ErrorText text={payouts.error ?? review.error!} />;
  const paid = payouts.data!;
  const held = review.data!;
  if (!paid.length && !held.length) {
    return (
      <p className="text-sm leading-relaxed text-slate-600">
        Nothing was saved for this day. Either no active policy reached 80 mm, or the day is before the sample policies began (1 June 2026).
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
    <ul className="-mx-2 divide-y divide-slate-100 text-sm">
      {shown.map((r) => (
        <li key={r.policy_id}>
          <button onClick={() => onSelectPin(r.pincode === selectedPin ? null : r.pincode)}
            className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-2 text-left hover:bg-slate-50">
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
  const productById = Object.fromEntries(products.map((p) => [p.id, p]));
  return (
    <div className="-mx-5 overflow-x-auto sm:-mx-6">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="border-y border-slate-100 bg-slate-50 text-xs text-slate-500">
          <tr>
            <th className="px-5 py-2 font-medium sm:px-6">Policyholder</th>
            <th className="px-3 py-2 font-medium">PIN code</th>
            <th className="px-3 py-2 font-medium">Cover <InfoTip text="Flat: ₹300 on any day with 80 mm or more. Stepped: ₹300 from 80 mm, ₹600 from 120 mm, ₹1,000 from 150 mm." /></th>
            <th className="px-3 py-2 font-medium">Dates</th>
            <th className="px-5 py-2 text-right font-medium sm:px-6">Premium</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {policies.map((p) => {
            const product = productById[p.product_id];
            return (
              <tr key={p.id}>
                <td className="px-5 py-2.5 sm:px-6">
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
                <td className="px-5 py-2.5 text-right tabular-nums text-slate-900 sm:px-6">{rupees(p.premium)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** "Heavy Rain Cover - Tiered" -> "Stepped" (plain word for the 80/120/150 mm levels). */
export const productLabel = (name?: string) =>
  name?.replace("Heavy Rain Cover - ", "").replace("Tiered", "Stepped");
