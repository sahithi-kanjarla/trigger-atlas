// "Meet Ravi": five short steps following one sample policy through a real rainy day
// (IMD day 14 Oct 2020, the Hyderabad floods) to a recorded payout.
// The rain and payout numbers come live from GET /replay, not from this file.

import { useState } from "react";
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
  const [step, setStep] = useState(0);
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
          <b>Heavy Rain Cover, tiered</b>, for ₹699 a year. It pays a fixed amount on any day the official rain at his PIN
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
          ~25 km cell that 500081 falls in{neighbours ? <>, the same cell as {neighbours} other sample PIN codes</> : null}.
          Then it checks every active policy.
        </>
      ),
      picture: (
        <ol className="flex flex-wrap items-center gap-1.5 text-xs font-medium">
          {["fetch_weather", "validate", "evaluate_policies", "refresh_insights"].map((t, k) => (
            <li key={t} className="flex items-center gap-1.5">
              <span className="rounded-md bg-brand/10 px-2 py-1 font-mono text-brand">{t}</span>
              {k < 3 && <span className="text-slate-400">→</span>}
            </li>
          ))}
        </ol>
      ),
    },
    {
      title: "13 October 2020: a deep depression hits Hyderabad",
      body: (
        <>
          Record rain floods the city. For the IMD day ending 08:30 on 14 October, Ravi's cell measures{" "}
          <b>{rain === null ? "…" : `${rain.toFixed(1)} mm`}</b>, past even the top 150 mm level.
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
          <div className="mt-2"><FiredBadge>Trigger fired · {rain === null ? "…" : `${rain.toFixed(1)} mm`}</FiredBadge></div>
          <p className="mt-3 text-xs text-slate-500">IMD day 14 Oct 2020 · PIN 500081</p>
        </div>
      ),
    },
  ];

  const s = steps[step];
  return (
    <div>
      {/* Step dots */}
      <ol className="mb-5 flex gap-1.5" aria-label="Steps">
        {steps.map((st, k) => (
          <li key={st.title} className="flex-1">
            <button onClick={() => setStep(k)} aria-label={`Step ${k + 1}: ${st.title}`} aria-current={k === step ? "step" : undefined}
              className={`h-1.5 w-full rounded-full transition-colors ${k <= step ? "bg-brand" : "bg-slate-200 hover:bg-slate-300"}`} />
          </li>
        ))}
      </ol>

      <div className="grid min-h-[230px] items-center gap-6 sm:grid-cols-2">
        <div>
          <p className="text-xs font-semibold text-brand">Step {step + 1} of {steps.length}</p>
          <h3 className="mt-1 text-lg font-semibold text-slate-900">{s.title}</h3>
          <p className="mt-2 text-[15px] leading-relaxed text-slate-600">{s.body}</p>
        </div>
        <div className="flex justify-center rounded-xl bg-slate-50/60 p-5 sm:justify-start">{s.picture}</div>
      </div>

      <div className="mt-5 flex items-center justify-between">
        <button onClick={() => setStep(step - 1)} disabled={step === 0} className="h-10 rounded-lg px-4 text-sm font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-30">
          ← Back
        </button>
        {step < steps.length - 1 ? (
          <button onClick={() => setStep(step + 1)} className="h-10 rounded-lg bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-dark">Next →</button>
        ) : (
          <a href="#/hyderabad" className="flex h-10 items-center rounded-lg bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-dark">Replay any day yourself →</a>
        )}
      </div>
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
            {rain.toFixed(1)} mm
          </span>
        )}
      </div>
    </div>
  );
}
