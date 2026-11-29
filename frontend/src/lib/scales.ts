// Colour scales for the three map layers. Each is one hue going light -> dark
// (a "sequential" scale), so darker always means "more". Red is NOT used here:
// in this app red only ever means "trigger fired".

import type { Layer } from "../api";

export interface Stop {
  value: number;
  color: string; // hex
  alpha: number; // 0 = see-through, 1 = solid
}

export interface Scale {
  title: string;
  unit: string;
  stops: Stop[];
}

export const SCALES: Record<Layer, Scale> = {
  // Breaks follow IMD's own rain categories: very light < 2.5 mm, light < 15.6,
  // moderate < 64.5, heavy < 115.6, very heavy < 204.5, extremely heavy above.
  rain: {
    title: "Rain",
    unit: "mm",
    stops: [
      { value: 0, color: "#e0f2fe", alpha: 0 },
      { value: 2.5, color: "#bae6fd", alpha: 0.5 },
      { value: 15.6, color: "#60a5fa", alpha: 0.7 },
      { value: 64.5, color: "#2563eb", alpha: 0.82 },
      { value: 115.6, color: "#1e40af", alpha: 0.88 },
      { value: 204.5, color: "#172554", alpha: 0.92 },
    ],
  },
  // Breaks are tuned to India's real range (cold Himalaya to hot plains), so a normal day
  // shows visible differences instead of one flat orange. Yellow -> orange -> brown, never red.
  temp: {
    title: "Temperature",
    unit: "°C",
    stops: [
      { value: 0, color: "#fef9c3", alpha: 0.7 },
      { value: 12, color: "#fde047", alpha: 0.75 },
      { value: 20, color: "#fbbf24", alpha: 0.8 },
      { value: 26, color: "#f97316", alpha: 0.82 },
      { value: 32, color: "#c2410c", alpha: 0.85 },
      { value: 40, color: "#7c2d12", alpha: 0.9 },
    ],
  },
  // Clear sky stays see-through; thicker cloud gets a darker blue-grey, strong enough to
  // read on the light base map even on a mostly clear day.
  cloud: {
    title: "Cloud cover",
    unit: "%",
    stops: [
      { value: 0, color: "#e2e8f0", alpha: 0 },
      { value: 10, color: "#cbd5e1", alpha: 0.35 },
      { value: 30, color: "#94a3b8", alpha: 0.6 },
      { value: 60, color: "#64748b", alpha: 0.75 },
      { value: 100, color: "#334155", alpha: 0.88 },
    ],
  },
};

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Colour at `value`, blending linearly between the two nearest stops. Returns [r, g, b, a 0-255]. */
export function colorAt(scale: Scale, value: number): [number, number, number, number] {
  const { stops } = scale;
  if (value <= stops[0].value) return [...hexToRgb(stops[0].color), stops[0].alpha * 255];
  for (let k = 1; k < stops.length; k++) {
    const lo = stops[k - 1];
    const hi = stops[k];
    if (value <= hi.value) {
      const t = (value - lo.value) / (hi.value - lo.value);
      const a = hexToRgb(lo.color);
      const b = hexToRgb(hi.color);
      return [
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t,
        a[2] + (b[2] - a[2]) * t,
        (lo.alpha + (hi.alpha - lo.alpha) * t) * 255,
      ];
    }
  }
  const last = stops[stops.length - 1];
  return [...hexToRgb(last.color), last.alpha * 255];
}

/** CSS gradient for the legend bar. Stops are spaced EVENLY (not by value), because
 * the rain breaks are uneven (2.5, 15.6, 64.5...) and would bunch up at the left. */
export function cssGradient(scale: Scale): string {
  const n = scale.stops.length;
  const parts = scale.stops.map((s, k) => {
    const [r, g, b] = hexToRgb(s.color);
    // Legend shows each colour a bit more solid than on the map, so faint stops stay visible.
    return `rgba(${r},${g},${b},${Math.max(s.alpha, 0.25)}) ${(k / (n - 1)) * 100}%`;
  });
  return `linear-gradient(to right, ${parts.join(", ")})`;
}
