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
    <div className="w-64 rounded-xl border border-slate-200 bg-white/95 p-3 shadow-sm backdrop-blur">
      <div className="flex items-baseline justify-between text-xs">
        <span className="font-semibold text-slate-800">
          {scale.title} ({scale.unit})
          {grid && (
            <InfoTip
              text={`${grid.day_definition}. Each colour blends nearby ${grid.step}° grid cells (about ${Math.round(grid.step * 111)} km), so it shows the area's rain, not one street's.`}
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
        <p className="mt-2 text-[11px] text-slate-500">
          {SOURCE_TEXT[grid.source] ?? grid.source} · {grid.step}° grid ·{" "}
          {grid.data_from === "postgres" ? "stored by the daily pipeline" : "IMD archive files"}
        </p>
      )}
    </div>
  );
}
