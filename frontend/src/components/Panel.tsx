// The side panel for a clicked place: that day's weather, the last 30 days of rain,
// "Would this have paid?" (20-year backtest) and the neighbour mismatch score.
// On a phone it becomes a sheet at the bottom of the screen.

import { useEffect, useState } from "react";
import { api, type Backtest, type Mismatch, type Weather } from "../api";
import InfoTip from "./InfoTip";
import RainChart from "./RainChart";

interface Props {
  point: { lat: number; lon: number; name?: string };
  date: string | undefined;
  onClose: () => void;
}

type Load<T> = { data?: T; error?: string };

const rupees = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const longDate = (iso: string) =>
  new Date(iso + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });

/** Run `fetcher` whenever `deps` change; cancel the old request if they change again. */
function useLoad<T>(fetcher: (signal: AbortSignal) => Promise<T>, deps: unknown[]): Load<T> | null {
  const [state, setState] = useState<Load<T> | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    setState(null); // null = loading
    fetcher(controller.signal)
      .then((data) => setState({ data }))
      .catch((e) => { if (e.name !== "AbortError") setState({ error: e.message }); });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}

export default function Panel({ point, date, onClose }: Props) {
  const { lat, lon } = point;
  const weather = useLoad((s) => api.weather(lat, lon, date, s), [lat, lon, date]);
  // The 20-year numbers don't depend on the chosen date, only on the place.
  const backtest = useLoad((s) => api.backtest(lat, lon, s), [lat, lon]);
  const mismatch = useLoad((s) => api.mismatch(lat, lon, s), [lat, lon]);

  return (
    <aside className="pointer-events-auto absolute inset-x-0 bottom-0 z-20 max-h-[62vh] overflow-y-auto rounded-t-2xl border border-slate-200 bg-white shadow-xl sm:inset-x-auto sm:bottom-3 sm:right-3 sm:top-3 sm:max-h-none sm:w-[380px] sm:rounded-2xl">
      <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-slate-100 bg-white/95 px-5 py-4 backdrop-blur">
        <div>
          <h2 className="text-base font-semibold text-slate-900">{point.name ?? "Selected place"}</h2>
          <p className="text-xs tabular-nums text-slate-500">
            {lat.toFixed(3)}° N, {lon.toFixed(3)}° E
          </p>
        </div>
        <button onClick={onClose} aria-label="Close panel" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
          <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2"><path d="m5 5 10 10M15 5 5 15" strokeLinecap="round" /></svg>
        </button>
      </div>

      <div className="space-y-6 px-5 py-5">
        <Today weather={weather} />
        <Section title="Last 30 days (mm)" tip="Daily rain from IMD. The dashed line is the 80 mm level: on any day a bar reaches it, an 80 mm policy here would have paid automatically.">
          {!weather ? <Skeleton h="h-44" /> : weather.error ? <ErrorText text={weather.error} /> : (
            <RainChart days={weather.data!.rain} triggerMm={weather.data!.selected.trigger_mm} selectedDate={weather.data!.selected.date} />
          )}
        </Section>
        <Section title="Would this have paid?" tip="We replay 20 complete years of real IMD rain at this spot (2006–2025) and count the years with at least one day of 80 mm or more.">
          <BacktestView load={backtest} />
        </Section>
        <Section title="Neighbour mismatch" tip="Basis risk: the payout follows the measurement, not your actual experience. Rain is very local, so a neighbour can get paid while you don't.">
          <MismatchView load={mismatch} />
        </Section>
      </div>
    </aside>
  );
}

function Today({ weather }: { weather: Load<Weather> | null }) {
  if (!weather) return <Skeleton h="h-24" />;
  if (weather.error) return <ErrorText text={weather.error} />;
  const s = weather.data!.selected;
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
        Rain on {longDate(s.date)}
        <InfoTip text="IMD's rain day runs from 08:30 IST the previous morning to 08:30 IST on this date. This is the official number a policy pays on." />
      </p>
      <div className="mt-1 flex items-end gap-3">
        <span className="text-4xl font-semibold tabular-nums tracking-tight text-slate-900">
          {s.rain_mm === null ? "–" : s.rain_mm}
        </span>
        <span className="pb-1.5 text-sm text-slate-500">mm</span>
        {s.rain_mm !== null && (
          s.trigger_fired ? (
            <span className="mb-1.5 ml-auto rounded-full bg-fired/10 px-2.5 py-1 text-xs font-semibold text-fired">● Trigger fired</span>
          ) : (
            <span className="mb-1.5 ml-auto rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
              {Math.max(0, s.trigger_mm - s.rain_mm).toFixed(1)} mm below trigger
            </span>
          )
        )}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Stat label="Temperature" value={s.temp_c === null ? null : `${s.temp_c} °C`} />
        <Stat label="Cloud cover" value={s.cloud_pct === null ? null : `${Math.round(s.cloud_pct)} %`} />
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2">
      <div className="text-[11px] text-slate-500">{label}</div>
      <div className="text-sm font-semibold tabular-nums text-slate-900">
        {value ?? <span className="font-normal text-slate-400" title="Only stored for days the daily pipeline fetched">Not stored for this day</span>}
      </div>
    </div>
  );
}

function BacktestView({ load }: { load: Load<Backtest> | null }) {
  if (!load) return <Skeleton h="h-24" />;
  if (load.error) return <ErrorText text={load.error} />;
  const b = load.data!;
  const paidYears = new Set(b.per_year.filter((y) => (y.max_rain_mm ?? 0) >= 80).map((y) => y.year));
  return (
    <div>
      <p className="text-sm text-slate-700">
        An 80 mm trigger would have paid in{" "}
        <b className="text-slate-900">{b.threshold?.years_paid ?? 0} of {b.years} years</b>
        <span className="text-slate-500"> ({b.first_year}–{b.last_year})</span>.
      </p>
      {/* One square per year: filled red = at least one day reached 80 mm that year. */}
      <div className="mt-3 grid grid-cols-10 gap-1" aria-label="Years with a payout">
        {b.per_year.map((y) => (
          <div
            key={y.year}
            title={`${y.year}: wettest day ${y.max_rain_mm ?? "–"} mm${paidYears.has(y.year) ? " (paid)" : ""}`}
            className={`flex h-7 items-center justify-center rounded text-[9px] tabular-nums ${paidYears.has(y.year) ? "bg-fired text-white" : "bg-slate-100 text-slate-500"}`}
          >
            {String(y.year).slice(2)}
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-center justify-between rounded-lg bg-brand/5 px-3 py-2.5">
        <span className="text-sm text-slate-700">
          Fair premium
          <InfoTip text="Average payout per year over 20 years for the tiered policy (80 mm → ₹300, 120 mm → ₹600, 150 mm+ → ₹1,000). A real insurer adds costs and a margin on top." />
        </span>
        <span className="text-sm font-semibold tabular-nums text-brand">{rupees(b.fair_premium_inr)} / year</span>
      </div>
      {b.wettest_day && (
        <p className="mt-2 text-xs text-slate-500">
          Wettest day: {b.wettest_day.rain_mm} mm on {longDate(b.wettest_day.date)}.
        </p>
      )}
    </div>
  );
}

function MismatchView({ load }: { load: Load<Mismatch> | null }) {
  if (!load) return <Skeleton h="h-16" />;
  if (load.error) return <ErrorText text={load.error} />;
  const m = load.data!;
  const total = m.both_fired_days + m.only_one_fired_days;
  if (m.mismatch_pct === null || total === 0) {
    return <p className="text-sm text-slate-600">No 80 mm days here or next door in 20 years, so nothing to compare.</p>;
  }
  return (
    <div>
      <div className="flex items-baseline gap-2">
        <span className="text-3xl font-semibold tabular-nums text-slate-900">{Math.round(m.mismatch_pct)}%</span>
        <span className="text-sm text-slate-500">of heavy-rain days</span>
      </div>
      <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-slate-100">
        <div className="bg-brand" style={{ width: `${100 - m.mismatch_pct}%` }} />
        <div className="ml-0.5 bg-slate-400" style={{ width: `${m.mismatch_pct}%` }} />
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] text-slate-500">
        <span>Both paid: {m.both_fired_days}</span>
        <span>Only one paid: {m.only_one_fired_days}</span>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-slate-500">
        We compare this ~25 km grid cell with each of its 8 neighbours over 20 years. On {Math.round(m.mismatch_pct)}% of
        the days 80 mm fell in either cell, it fell in only one of them, so two people a few km apart would have
        had different payouts. (Counts are cell-pair days.)
      </p>
    </div>
  );
}

function Section({ title, tip, children }: { title: string; tip: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold text-slate-900">
        {title}
        <InfoTip text={tip} />
      </h3>
      {children}
    </section>
  );
}

const Skeleton = ({ h }: { h: string }) => <div className={`${h} animate-pulse rounded-lg bg-slate-100`} />;
const ErrorText = ({ text }: { text: string }) => <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">{text}</p>;
