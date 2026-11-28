// "What is basis risk?" in one picture: two neighbouring PIN codes, about 5 km apart but in
// different IMD cells, on a real day when only one cell crossed 80 mm. The numbers come
// live from GET /replay for that day.

import { api } from "../api";
import { longDate, rupees } from "../lib/format";
import { useLoad } from "../lib/useLoad";

// Found by searching 20 years of IMD readings for days when these two PINs disagreed.
const DAY = "2022-10-09";
const LEFT = { pin: "500032", area: "Gachibowli" }; // IMD cell centred 78.25° E (west)
const RIGHT = { pin: "500081", area: "Madhapur" }; // IMD cell centred 78.50° E (east)

export default function BasisRiskCard() {
  const replay = useLoad((s) => api.replay(DAY, s), []);
  const row = (pin: string) => replay?.data?.results.find((r) => r.pincode === pin);
  const left = row(LEFT.pin);
  const right = row(RIGHT.pin);
  const mm = (v: number | null | undefined) => (v === null || v === undefined ? "…" : `${v.toFixed(0)} mm`);

  return (
    <div className="grid items-center gap-6 md:grid-cols-[1fr_1.1fr]">
      <div>
        <p className="text-[15px] leading-relaxed text-slate-600">
          The payout follows the <b className="text-slate-900">measurement</b>, not what happened at your door. IMD reports
          one rain number per ~25 km square. Rain is very local, so a storm can fill one square's number and barely touch
          the next, even if you live a few minutes' ride from the edge.
        </p>
        <p className="mt-3 text-[15px] leading-relaxed text-slate-600">
          On <b className="text-slate-900">{longDate(DAY)}</b>, the square holding {LEFT.area} measured {mm(left?.rain_mm)};
          the one holding {RIGHT.area}, about 5 km away, measured {mm(right?.rain_mm)}. A rider in {LEFT.area} would be
          paid; a rider in {RIGHT.area} would not, whatever the street outside actually looked like. That gap between the
          index and real life is called <b className="text-slate-900">basis risk</b>.
        </p>
      </div>

      <figure>
        <svg viewBox="0 0 360 230" className="w-full" role="img" aria-label={`Two neighbouring 25 km rain areas: ${LEFT.area} ${mm(left?.rain_mm)}, paid; ${RIGHT.area} ${mm(right?.rain_mm)}, not paid`}>
          {/* The two IMD squares */}
          <rect x="10" y="40" width="170" height="170" fill="#2563eb" fillOpacity="0.28" stroke="#1d4ed8" strokeWidth="1.5" strokeDasharray="5 4" />
          <rect x="180" y="40" width="170" height="170" fill="#bae6fd" fillOpacity="0.35" stroke="#1d4ed8" strokeWidth="1.5" strokeDasharray="5 4" />
          <text x="18" y="176" fontSize="10" fill="#1e40af">25 km rain area</text>
          <text x="342" y="176" fontSize="10" fill="#1e40af" textAnchor="end">25 km rain area</text>

          {/* The storm, mostly over the left square */}
          <g fill="#475569">
            <ellipse cx="95" cy="26" rx="44" ry="16" />
            <ellipse cx="62" cy="32" rx="26" ry="12" />
            <ellipse cx="130" cy="32" rx="28" ry="12" />
          </g>
          <g stroke="#1e3a8a" strokeWidth="2" strokeLinecap="round" opacity="0.7">
            {[50, 70, 90, 110, 130, 150].map((x) => <line key={x} x1={x} y1="50" x2={x - 6} y2="68" />)}
          </g>

          {/* The two homes, either side of the edge, ~5 km apart */}
          <Home x={150} y={128} />
          <Home x={210} y={128} />
          <line x1="158" y1="160" x2="202" y2="160" stroke="#64748b" strokeWidth="1" markerStart="url(#arr)" markerEnd="url(#arr)" />
          <text x="180" y="174" fontSize="10" textAnchor="middle" fill="#64748b">≈ 5 km</text>
          <defs>
            <marker id="arr" viewBox="0 0 6 6" refX="3" refY="3" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M0 0 6 3 0 6z" fill="#64748b" />
            </marker>
          </defs>

          {/* Readings and results */}
          <text x="24" y="110" fontSize="22" fontWeight="600" fill="#0f172a">{mm(left?.rain_mm)}</text>
          <text x="24" y="126" fontSize="11" fill="#334155">{LEFT.area} · {LEFT.pin}</text>
          <text x="336" y="110" fontSize="22" fontWeight="600" fill="#0f172a" textAnchor="end">{mm(right?.rain_mm)}</text>
          <text x="336" y="126" fontSize="11" fill="#334155" textAnchor="end">{RIGHT.area} · {RIGHT.pin}</text>

          <rect x="24" y="186" width="118" height="22" rx="11" fill="#dc2626" fillOpacity="0.12" />
          <text x="83" y="201" fontSize="11" fontWeight="600" fill="#dc2626" textAnchor="middle">● Paid {left && left.outcome === "pay" ? rupees(left.amount) : ""}</text>
          <rect x="218" y="186" width="118" height="22" rx="11" fill="#e2e8f0" />
          <text x="277" y="201" fontSize="11" fontWeight="500" fill="#475569" textAnchor="middle">No payout</text>
        </svg>
        <figcaption className="mt-1 text-center text-xs text-slate-500">
          Real IMD readings for {longDate(DAY)}. Same storm, neighbouring squares, different payouts.
        </figcaption>
      </figure>
    </div>
  );
}

/** A tiny house icon centred on (x, y). */
function Home({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x - 11} ${y - 12})`}>
      <path d="M11 0 22 9v15H0V9z" fill="#ffffff" stroke="#0f172a" strokeWidth="1.5" strokeLinejoin="round" />
      <rect x="8" y="14" width="6" height="10" fill="#0f172a" />
    </g>
  );
}
