// Layer switch (Rain / Temperature / Cloud) and the date picker with previous/next day.

import type { Layer } from "../api";

const LAYERS: { id: Layer; label: string; short: string }[] = [
  { id: "rain", label: "Rain", short: "Rain" },
  { id: "temp", label: "Temperature", short: "Temp" },
  { id: "cloud", label: "Cloud", short: "Cloud" },
];
export const FIRST_DATE = "2006-01-01"; // oldest IMD file we keep

const shiftDay = (iso: string, days: number) => {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

export function LayerSwitch({ layer, onChange }: { layer: Layer; onChange: (l: Layer) => void }) {
  return (
    <div className="inline-flex rounded-lg bg-slate-100 p-1" role="radiogroup" aria-label="Map layer">
      {LAYERS.map((l) => (
        <button
          key={l.id}
          role="radio"
          aria-checked={layer === l.id}
          onClick={() => onChange(l.id)}
          aria-label={l.label}
          className={`h-8 rounded-md px-2.5 text-sm sm:px-3 font-medium transition ${layer === l.id ? "bg-white text-brand shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
        >
          <span className="sm:hidden">{l.short}</span>
          <span className="hidden sm:inline">{l.label}</span>
        </button>
      ))}
    </div>
  );
}

export function DatePicker({ date, latest, onChange }: { date: string | undefined; latest: string | undefined; onChange: (d: string) => void }) {
  const arrow = "flex h-10 w-7 sm:w-9 items-center justify-center text-slate-500 hover:text-brand disabled:opacity-30";
  return (
    <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white">
      <button className={arrow} aria-label="Previous day" disabled={!date || date <= FIRST_DATE} onClick={() => date && onChange(shiftDay(date, -1))}>‹</button>
      <input
        type="date"
        aria-label="Date"
        value={date ?? ""}
        min={FIRST_DATE}
        max={latest}
        onChange={(e) => e.target.value && onChange(e.target.value)}
        className="h-10 bg-transparent px-1 text-sm tabular-nums text-slate-800 outline-none"
      />
      <button className={arrow} aria-label="Next day" disabled={!date || !latest || date >= latest} onClick={() => date && onChange(shiftDay(date, 1))}>›</button>
    </div>
  );
}

// Days worth a look. The hosted demo keeps full rain maps for exactly these (plus recent days).
// IMD labels a day by when its 24 hours END (08:30 IST), so the night of 13 Oct 2020 is "14 Oct".
export const KEY_DAYS = [
  { date: "2020-10-14", label: "14 Oct 2020 · Hyderabad floods" },
  { date: "2022-10-09", label: "9 Oct 2022 · Gachibowli 116 mm" },
  { date: "2024-09-01", label: "1 Sep 2024 · Telangana floods" },
];

export function KeyDayPicker({ date, onChange }: { date: string | undefined; onChange: (d: string) => void }) {
  return (
    <select
      aria-label="Jump to a key day"
      value={KEY_DAYS.some((d) => d.date === date) ? date : ""}
      onChange={(e) => e.target.value && onChange(e.target.value)}
      className="h-10 max-w-[11rem] rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-700 outline-none sm:max-w-none"
    >
      <option value="">Key days…</option>
      {KEY_DAYS.map((d) => <option key={d.date} value={d.date}>{d.label}</option>)}
    </select>
  );
}
