// Last 30 days of rain as bars, with the 80 mm trigger as a dashed line.
// Bars are blue; a bar turns red only when it reached the trigger (red = "trigger fired").

import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

interface Props {
  days: { date: string; rain_mm: number | null }[];
  triggerMm: number;
  selectedDate: string;
}

const shortDate = (iso: string) =>
  new Date(iso + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" });

export default function RainChart({ days, triggerMm, selectedDate }: Props) {
  const wettest = Math.max(0, ...days.map((d) => d.rain_mm ?? 0));
  // Always leave room above the trigger line, so you can see how far below it the rain was.
  const top = Math.ceil(Math.max(triggerMm * 1.25, wettest * 1.1) / 20) * 20;
  return (
    <div className="h-44 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={days} margin={{ top: 8, right: 4, bottom: 0, left: -12 }} barCategoryGap={2}>
          <CartesianGrid vertical={false} stroke="#eef2f7" />
          <XAxis
            dataKey="date"
            tickFormatter={shortDate}
            interval={6}
            tick={{ fontSize: 10, fill: "#64748b" }}
            axisLine={{ stroke: "#e2e8f0" }}
            tickLine={false}
          />
          <YAxis domain={[0, top]} tick={{ fontSize: 10, fill: "#64748b" }} axisLine={false} tickLine={false} width={36} />
          <Tooltip
            cursor={{ fill: "rgba(29,78,216,0.06)" }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const d = payload[0].payload as Props["days"][number];
              return (
                <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs shadow-md">
                  <div className="text-slate-500">{shortDate(d.date)}</div>
                  <div className="font-semibold tabular-nums text-slate-900">
                    {d.rain_mm === null ? "No data" : `${d.rain_mm} mm`}
                  </div>
                  {d.rain_mm !== null && d.rain_mm >= triggerMm && <div className="font-medium text-fired">Trigger fired</div>}
                </div>
              );
            }}
          />
          <ReferenceLine
            y={triggerMm}
            stroke="#334155"
            strokeDasharray="4 3"
            label={{ value: `${triggerMm} mm trigger`, position: "insideTopLeft", dx: 4, fontSize: 10, fill: "#334155" }}
          />
          <Bar dataKey="rain_mm" radius={[4, 4, 0, 0]} isAnimationActive={false}>
            {days.map((d) => (
              <Cell
                key={d.date}
                fill={(d.rain_mm ?? 0) >= triggerMm ? "#dc2626" : "#3b82f6"}
                fillOpacity={d.date === selectedDate ? 1 : 0.75}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
