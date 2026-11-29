// Colour key for the active map layer, plus where the numbers come from.

import type { Grid, Layer } from "../api";
import { cssGradient, SCALES } from "../lib/scales";
import InfoTip from "./InfoTip";

const SOURCE_TEXT: Record<string, string> = {
  imd: "IMD gridded rainfall",
  open_meteo: "Open-Meteo daily mean",
};

export default function Legend({ layer, grid, hoverValue }: { layer: Layer; grid: Grid | null; hoverValue: number | null }) {
  const scale = SCALES[layer];
  return (
    <div className="w-52 rounded-xl border border-slate-200 bg-white/95 p-2.5 shadow-sm backdrop-blur sm:w-64 sm:p-3">
      <div className="flex items-baseline justify-between text-xs">
        <span className="font-semibold text-slate-800">
          {scale.title} ({scale.unit})
          {grid && (
            <InfoTip
              text={`${grid.day_definition}. Each colour blends nearby ${Math.round(grid.step * 111)} km squares, so it shows the area's rain, not one street's.`}
            />
          )}
        </span>
        {hoverValue !== null && (
          <span className="tabular-nums text-slate-600">
            here: <b className="text-slate-900">{hoverValue}</b> {scale.unit}
          </span>
        )}
      </div>
      <div className="mt-2 h-2.5 rounded-full ring-1 ring-slate-200" style={{ background: cssGradient(scale) }} />
      <div className="mt-1 flex justify-between text-[10px] tabular-nums text-slate-500">
        {scale.stops.map((s) => (
          <span key={s.value}>{s.value}</span>
        ))}
      </div>
      {grid && (
        // On a phone the source line is hidden to keep the key small; the (i) tooltip still explains the data.
        <p className="mt-2 hidden text-[11px] text-slate-500 sm:block">
          {SOURCE_TEXT[grid.source] ?? grid.source} · {grid.step}° grid ·{" "}
          {grid.data_from === "postgres" ? "stored by the daily pipeline" : "IMD archive files"}
        </p>
      )}
    </div>
  );
}
