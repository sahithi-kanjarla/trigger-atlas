// The Hyderabad insurance engine page:
//   1. a map of the 15 policy PIN codes and the IMD cells they read rain from,
//   2. "Replay a past day": a dry run (GET /replay) of every policy against one day's rain,
//   3. what the daily pipeline actually recorded that day (payouts + needs-review queue),
//   4. the policy list and an "Add policy" form.

import { useMemo, useState } from "react";
import { api, type PayoutRow, type Policy, type Product, type ReplayRow, type ReviewRow } from "../api";
import { DatePicker } from "../components/Controls";
import HyderabadMap, { type PinStatus } from "../components/HyderabadMap";
import InfoTip from "../components/InfoTip";
import PolicyForm from "../components/PolicyForm";
import { Badge, Card, CardTitle, ErrorText, FiredBadge, Page, PageHeader, Skeleton } from "../components/ui";
import { longDate, rupees, shortDate } from "../lib/format";
import { activeOn, FLOOD_DAY, tierText } from "../lib/policy";
import { useLoad, type Load } from "../lib/useLoad";

const HYDERABAD = { lat: 17.385, lon: 78.4867 };

export default function HyderabadPage() {
  // Static lists, loaded once. `refresh` is bumped after a new policy is added.
  const [refresh, setRefresh] = useState(0);
  const pincodes = useLoad((s) => api.pincodes(s), []);
  const products = useLoad((s) => api.products(s), []);
  const policies = useLoad((s) => api.policies(s), [refresh]);
  // The newest IMD day we have, so the page opens on "today" in data terms.
  const latest = useLoad((s) => api.weather(HYDERABAD.lat, HYDERABAD.lon, undefined, s).then((w) => w.selected.date), []);

  const [picked, setPicked] = useState<string>();
  const day = picked ?? latest?.data;
  const [selectedPin, setSelectedPin] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const replay = useLoad((s) => (day ? api.replay(day, s) : new Promise<never>(() => {})), [day, refresh]);
  const payouts = useLoad((s) => (day ? api.payouts(day, s) : new Promise<never>(() => {})), [day, refresh]);
  const review = useLoad((s) => (day ? api.reviewQueue(day, s) : new Promise<never>(() => {})), [day, refresh]);

  // Colour each PIN on the map by what would have happened there that day.
  const status = useMemo(() => {
    const out: Record<string, PinStatus> = {};
    for (const r of replay?.data?.results ?? []) {
      const s: PinStatus = r.outcome === "pay" ? "paid" : r.outcome === "review" ? "review" : "not_paid";
      if (out[r.pincode] !== "paid") out[r.pincode] = s; // "paid" wins if PIN has several policies
    }
    return out;
  }, [replay]);

  const pinArea = useMemo(() => Object.fromEntries((pincodes?.data ?? []).map((p) => [p.pincode, p.area])), [pincodes]);
  const cellCount = new Set((pincodes?.data ?? []).map((p) => `${p.cell_lat},${p.cell_lon}`)).size;

  return (
    <Page>
      <PageHeader kicker="Hyderabad insurance engine" title="15 sample policies, checked against real rain every day">
        Every morning the pipeline reads IMD's official rainfall for each policy's PIN code. If it crosses a tier,
        the payout is recorded automatically. The same policy is never paid twice for one day, and missing or
        impossible readings go to a review queue instead of paying.
      </PageHeader>

      {/* The day everything on this page is about. */}
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <DatePicker date={day} latest={latest?.data} onChange={setPicked} />
        <button
          onClick={() => setPicked(FLOOD_DAY)}
          className={`flex h-10 items-center gap-2 rounded-lg border px-3 text-sm font-medium transition-colors ${
            day === FLOOD_DAY ? "border-brand bg-brand text-white" : "border-brand/40 bg-brand/5 text-brand hover:bg-brand/10"
          }`}
        >
          <span aria-hidden>☔</span> 14 Oct 2020 · Hyderabad floods
        </button>
        {latest?.data && day !== latest.data && (
          <button onClick={() => setPicked(undefined)} className="h-10 rounded-lg px-3 text-sm font-medium text-slate-600 hover:bg-slate-100">
            Back to latest day
          </button>
        )}
        {replay?.data && (
          <p className="w-full text-xs text-slate-500 sm:ml-2 sm:w-auto">
            {replay.data.rain_window.replace(/^IMD day \S+: /, "IMD day = ")}
          </p>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-5">
        {/* Map */}
        <Card className="overflow-hidden !p-0 lg:col-span-3">
          <div className="relative h-[360px] sm:h-[460px]">
            {pincodes?.error ? <div className="p-5"><ErrorText text={pincodes.error} /></div> : (
              <HyderabadMap pincodes={pincodes?.data ?? []} status={status} selectedPin={selectedPin} onSelectPin={setSelectedPin} />
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-slate-100 px-4 py-3 text-xs text-slate-600">
            <span className="flex items-center gap-1.5"><Dot color="bg-brand" /> PIN code with a policy</span>
            <span className="flex items-center gap-1.5"><Dot color="bg-fired" /> would pay on {day ? shortDate(day) : "this day"}</span>
            <span className="flex items-center gap-1.5"><span className="h-3 w-4 border-[1.5px] border-dashed border-brand bg-brand/5" /> IMD rain cell (~25 km)</span>
            <p className="w-full text-slate-500">
              {pincodes?.data ? `${pincodes.data.length} PIN codes fall in just ${cellCount} IMD cells. ` : ""}
              Every PIN inside one square gets the same rain number, so the same payout, even if the downpour only hit one corner.
            </p>
          </div>
        </Card>

        {/* That day's numbers */}
        <div className="flex flex-col gap-5 lg:col-span-2">
          <Card>
            <CardTitle
              kicker="Replay a past day"
              title={day ? `Would they have paid on ${longDate(day)}?` : "Would they have paid?"}
              tip="A dry run: we check every policy against that day's IMD rain, exactly as the daily pipeline would. Nothing is written to the database."
            />
            {!replay ? <Skeleton h="h-24" /> : replay.error ? <ErrorText text={replay.error} /> : (
              <div className="grid grid-cols-3 gap-2">
                <Stat label="Would pay" value={`${replay.data!.summary.would_pay} of ${replay.data!.summary.policies}`} fired={replay.data!.summary.would_pay > 0} />
                <Stat label="Total" value={rupees(replay.data!.summary.total_amount)} fired={replay.data!.summary.would_pay > 0} />
                <Stat label="Needs review" value={String(replay.data!.summary.needs_review)} />
              </div>
            )}
            {replay?.data && replay.data.results.some((r) => !r.active_on_date) && (
              <p className="mt-3 text-xs leading-relaxed text-slate-500">
                <Badge tone="amber">what if</Badge> rows are policies that weren't in force on this day. They show what
                today's policies <i>would</i> have paid if they had existed then.
              </p>
            )}
          </Card>

          <Card>
            <CardTitle
              kicker="Recorded by the pipeline"
              title="Payouts and needs-review"
              tip="What the daily Airflow job actually wrote for this day: real recorded payouts (one per policy per day, at most) and readings held back for a human to check."
            />
            <Recorded payouts={payouts} review={review} pinArea={pinArea} />
          </Card>
        </div>
      </div>

      {/* Replay result per policy */}
      <Card className="mt-5">
        <CardTitle
          title={day ? `Every policy on ${longDate(day)}` : "Every policy"}
          tip="Rain is IMD's reading for the 25 km cell the PIN code falls in. Tap a dot on the map to highlight its policies."
          right={selectedPin && <button onClick={() => setSelectedPin(null)} className="text-sm font-medium text-brand hover:underline">Show all PINs</button>}
        />
        {!replay ? <Skeleton h="h-64" /> : replay.error ? <ErrorText text={replay.error} /> : (
          <ReplayTable rows={replay.data!.results} pinArea={pinArea} selectedPin={selectedPin} onSelectPin={setSelectedPin} />
        )}
      </Card>

      {/* Policies */}
      <Card className="mt-5">
        <CardTitle
          kicker="Sample data"
          title="Policies"
          tip="Fictional policyholders on real Hyderabad PIN codes. Terms follow public weather-index products: a fixed amount per heavy-rain day."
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
    </Page>
  );
}

const Dot = ({ color }: { color: string }) => <span className={`h-3 w-3 rounded-full border-2 border-white ring-1 ring-slate-200 ${color}`} />;

function Stat({ label, value, fired = false }: { label: string; value: string; fired?: boolean }) {
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2.5">
      <div className="text-[11px] text-slate-500">{label}</div>
      <div className={`text-lg font-semibold tabular-nums ${fired ? "text-fired" : "text-slate-900"}`}>{value}</div>
    </div>
  );
}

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
        Nothing recorded for this day. Either no active policy's rain reached 80 mm, or the day is before the
        sample policies started (1 June 2026). Use the replay above to see what <i>would</i> have happened.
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
            <Badge tone="amber">Needs review</Badge>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">{r.reason}</p>
        </li>
      ))}
    </ul>
  );
}

function ReplayTable({ rows, pinArea, selectedPin, onSelectPin }: {
  rows: ReplayRow[]; pinArea: Record<string, string>; selectedPin: string | null; onSelectPin: (pin: string | null) => void;
}) {
  const shown = selectedPin ? rows.filter((r) => r.pincode === selectedPin) : rows;
  return (
    <div className="-mx-5 overflow-x-auto sm:-mx-6">
      <table className="w-full min-w-[520px] text-left text-sm">
        <thead className="border-y border-slate-100 bg-slate-50 text-xs text-slate-500">
          <tr>
            <th className="px-5 py-2 font-medium sm:px-6">Policyholder</th>
            <th className="px-3 py-2 font-medium">PIN code</th>
            <th className="px-3 py-2 text-right font-medium">Rain</th>
            <th className="px-5 py-2 font-medium sm:px-6">Result</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {shown.map((r) => (
            <tr key={r.policy_id} className={r.active_on_date ? "" : "bg-amber-50/40"}>
              <td className="px-5 py-2.5 sm:px-6">
                <span className="font-medium text-slate-900">{r.holder_name}</span>
                {!r.active_on_date && <span className="ml-2"><Badge tone="amber" title="This policy wasn't in force on this day">what if</Badge></span>}
              </td>
              <td className="px-3 py-2.5">
                <button onClick={() => onSelectPin(r.pincode === selectedPin ? null : r.pincode)} className="tabular-nums text-slate-700 hover:text-brand">
                  {r.pincode} <span className="text-slate-400">{pinArea[r.pincode]}</span>
                </button>
              </td>
              <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">{r.rain_mm === null ? "–" : `${r.rain_mm.toFixed(1)} mm`}</td>
              <td className="px-5 py-2.5 sm:px-6">
                {r.outcome === "pay" ? <FiredBadge>Pays {rupees(r.amount)}</FiredBadge>
                  : r.outcome === "review" ? <span className="flex flex-col items-start gap-0.5"><Badge tone="amber">Needs review</Badge><span className="text-xs text-slate-500">{r.reason}</span></span>
                  : <span className="text-slate-500">No payout</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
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
            <th className="px-3 py-2 font-medium">Cover <InfoTip text="Flat: ₹300 on any day with 80 mm or more. Tiered: 80 mm → ₹300, 120 mm → ₹600, 150 mm+ → ₹1,000." /></th>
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
                  {product?.name.replace("Heavy Rain Cover - ", "") ?? `#${p.product_id}`}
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
