// "Meet Ravi": a five-step timeline following one sample policy through a real rainy day
// (IMD day 14 Oct 2020, the Hyderabad floods) to a recorded payout.
// The rain and payout numbers come live from GET /replay, not from this file.

import { api, type ReplayRow } from "../api";
import { rupees } from "../lib/format";
import { FLOOD_DAY } from "../lib/policy";
import { useLoad } from "../lib/useLoad";
import { Badge, FiredBadge } from "./ui";

const RAVI_PIN = "500081";
const TIERS = [
  { mm: 80, inr: 300 },
  { mm: 120, inr: 600 },
  { mm: 150, inr: 1000 },
];

export default function RaviWalkthrough() {
  const replay = useLoad((s) => api.replay(FLOOD_DAY, s), []);
  const ravi: ReplayRow | undefined = replay?.data?.results.find((r) => r.pincode === RAVI_PIN && r.holder_name.startsWith("Ravi"));
  // How many other sample PINs read their rain from the same IMD cell as Ravi's.
  const pincodes = useLoad((s) => api.pincodes(s), []);
  const home = pincodes?.data?.find((p) => p.pincode === RAVI_PIN);
  const neighbours = home ? pincodes!.data!.filter((p) => p.cell_lat === home.cell_lat && p.cell_lon === home.cell_lon).length - 1 : null;
  const rain = ravi?.rain_mm ?? null;

  const steps = [
    {
      title: "Meet Ravi",
      body: (
        <>
          Ravi is a delivery rider in <b>500081 (Madhapur)</b>, Hyderabad. On a day of very heavy rain, orders dry up,
          roads flood and he can't work. That day's income is simply gone.
        </>
      ),
      picture: (
        <div className="flex items-center gap-4">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-brand text-xl font-semibold text-white">RK</span>
          <div className="text-sm">
            <p className="font-semibold text-slate-900">Ravi Kumar</p>
            <p className="text-slate-500">Delivery rider · PIN 500081</p>
            <p className="mt-1 text-xs text-slate-400">Fictional sample policyholder</p>
          </div>
        </div>
      ),
    },
    {
      title: "He buys a rain cover",
      body: (
        <>
          <b>Heavy Rain Cover</b> for ₹699 a year. It pays a fixed amount on any day the official rain at his PIN
          code crosses a level. No claim form, no surveyor, no proof of loss: the rain number alone decides.
        </>
      ),
      picture: (
        <ul className="w-full max-w-xs space-y-1.5">
          {TIERS.map((t, k) => (
            <li key={t.mm} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm">
              <span className="text-slate-600">Rain {k === TIERS.length - 1 ? `${t.mm} mm or more` : `from ${t.mm} mm`}</span>
              <b className="tabular-nums text-slate-900">{rupees(t.inr)}</b>
            </li>
          ))}
        </ul>
      ),
    },
    {
      title: "Every morning, real data is checked",
      body: (
        <>
          IMD's rain day closes at 08:30 IST. Our daily job fetches IMD's gridded rainfall, validates it, and reads the
          25 km area that 500081 falls in{neighbours ? <>, the same area as {neighbours} other sample PIN codes</> : null}.
          Then it checks every active policy.
        </>
      ),
      picture: (
        <ol className="flex flex-col items-start gap-1 text-xs font-medium">
          {["fetch_weather", "validate", "evaluate_policies", "refresh_insights"].map((t, k) => (
            <li key={t} className="flex flex-col items-start gap-1">
              <span className="rounded-md bg-brand/10 px-2 py-1 font-mono text-brand">{t}</span>
              {k < 3 && <span className="pl-3 text-slate-400" aria-hidden>↓</span>}
            </li>
          ))}
        </ol>
      ),
    },
    {
      title: "13 October 2020: a deep depression hits Hyderabad",
      body: (
        <>
          Record rain floods the city. For the IMD day ending 08:30 on 14 October, Ravi's area measures{" "}
          <b>{rain === null ? "…" : `${Math.round(rain)} mm`}</b>, past even the top 150 mm level.
        </>
      ),
      picture: <Gauge rain={rain} />,
    },
    {
      title: "The payout is recorded, automatically",
      body: (
        <>
          The engine records <b>{ravi ? rupees(ravi.amount) : "…"}</b> for Ravi, with nobody filing anything. It can only
          happen once: the database refuses a second payout for the same policy and day. Had the reading been missing or
          impossible, it would have gone to a review queue instead of paying.
          <span className="mt-2 block text-xs text-slate-500">
            Ravi's sample policy really starts in June 2026, so this is a "what if" replay of a real day. No real money moves.
          </span>
        </>
      ),
      picture: (
        <div className="w-full max-w-xs rounded-xl border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500"><span>Payout · policy #{ravi?.policy_id ?? 1}</span><Badge tone="amber">what if</Badge></div>
          <p className="mt-2 text-3xl font-semibold tabular-nums text-slate-900">{ravi ? rupees(ravi.amount) : "…"}</p>
          <div className="mt-2"><FiredBadge>Trigger fired · {rain === null ? "…" : `${Math.round(rain)} mm`}</FiredBadge></div>
          <p className="mt-3 text-xs text-slate-500">IMD day 14 Oct 2020 · PIN 500081</p>
        </div>
      ),
    },
  ];

  // A vertical timeline: a numbered dot per step on a thin line, the words on the left,
  // the picture on the right (below the words on a phone).
  return (
    <div>
      <ol>
        {steps.map((st, k) => (
          <li key={st.title} className="relative grid grid-cols-[2.5rem_1fr] gap-x-4 pb-12 last:pb-0 sm:gap-x-6">
            {k < steps.length - 1 && <span className="absolute bottom-0 left-5 top-10 w-px bg-slate-200" aria-hidden />}
            <span className="relative flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-sm font-semibold text-brand">
              {k + 1}
            </span>
            <div className="grid min-w-0 gap-6 pt-1.5 md:grid-cols-2 md:gap-10">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">{st.title}</h3>
                <p className="mt-2 text-base leading-relaxed text-slate-600">{st.body}</p>
              </div>
              <div className="flex min-w-0 md:justify-start">{st.picture}</div>
            </div>
          </li>
        ))}
      </ol>
      <a href="#/hyderabad" className="ml-14 mt-10 inline-flex text-sm font-medium text-brand hover:text-brand-dark sm:ml-16">Replay any day yourself →</a>
    </div>
  );
}

/** A rain gauge: a bar for the day's rain against the three payout levels. */
function Gauge({ rain }: { rain: number | null }) {
  const top = 240; // mm at the top of the gauge
  const pos = (mm: number) => `${(Math.min(mm, top) / top) * 100}%`;
  const fired = rain !== null && rain >= TIERS[0].mm;
  return (
    <div className="flex items-end gap-4">
      <div className="relative h-48 w-14 overflow-hidden rounded-b-xl rounded-t-md border-2 border-slate-300 bg-white">
        {rain !== null && <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-blue-900 to-blue-400 transition-all duration-700" style={{ height: pos(rain) }} />}
        {TIERS.map((t) => (
          <div key={t.mm} className="absolute inset-x-0 border-t border-dashed border-white/90" style={{ bottom: pos(t.mm) }} />
        ))}
      </div>
      <div className="relative h-48 w-36 text-xs">
        {TIERS.map((t) => (
          <span key={t.mm} className="absolute left-0 -translate-y-1/2 tabular-nums text-slate-500" style={{ top: `calc(100% - ${pos(t.mm)})` }}>
            {t.mm} mm → {rupees(t.inr)}
          </span>
        ))}
        {rain !== null && (
          <span className={`absolute left-0 -translate-y-1/2 text-sm font-semibold tabular-nums ${fired ? "text-fired" : "text-slate-900"}`} style={{ top: `calc(100% - ${pos(rain)})` }}>
            {Math.round(rain)} mm
          </span>
        )}
      </div>
    </div>
  );
}
