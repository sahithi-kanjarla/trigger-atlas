// The Hyderabad map: our 15 policy PIN codes as dots, and the IMD 0.25° (~25 km) grid cells
// their rain is read from, drawn as dashed squares. Several dots sit in one square, which is
// the point: everyone in a square gets the same rain number, and so the same payout.

import { GeoJSONSource, Map as MapLibreMap, NavigationControl } from "maplibre-gl";
import { useEffect, useRef } from "react";
import type { Pincode } from "../api";
import { HIDDEN_BASEMAP_LAYERS, LABEL_FONT, STYLE_URL } from "../lib/basemap";

/** What happened at one PIN on the chosen day (from the replay). */
export type PinStatus = "paid" | "not_paid" | "review";

interface Props {
  pincodes: Pincode[];
  status: Record<string, PinStatus>; // pincode -> outcome on the chosen day
  selectedPin: string | null;
  onSelectPin: (pin: string | null) => void;
}

const BLUE = "#1d4ed8";
const RED = "#dc2626"; // only for "trigger fired"
const GREY = "#94a3b8";

export default function HyderabadMap({ pincodes, status, selectedPin, onSelectPin }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const ready = useRef(false);
  const latest = useRef({ pincodes, status, selectedPin, onSelectPin });
  latest.current = { pincodes, status, selectedPin, onSelectPin };

  // Create the map once.
  useEffect(() => {
    const m = new MapLibreMap({
      container: container.current!,
      style: STYLE_URL,
      center: [78.45, 17.4],
      zoom: 9.5,
      minZoom: 7,
      maxZoom: 17,
      attributionControl: { compact: true },
      cooperativeGestures: false,
    });
    map.current = m;
    m.addControl(new NavigationControl({ showCompass: false }), "top-right");

    // "style.load", not "load": don't wait for every basemap tile before showing the PINs.
    m.once("style.load", () => {
      for (const id of HIDDEN_BASEMAP_LAYERS) {
        if (m.getLayer(id)) m.setLayoutProperty(id, "visibility", "none");
      }
      const empty = { type: "FeatureCollection" as const, features: [] };
      m.addSource("cells", { type: "geojson", data: empty });
      m.addSource("cell-labels", { type: "geojson", data: empty });
      m.addSource("pins", { type: "geojson", data: empty });

      m.addLayer({ id: "cell-fill", type: "fill", source: "cells", paint: { "fill-color": BLUE, "fill-opacity": 0.05 } });
      m.addLayer({ id: "cell-line", type: "line", source: "cells", paint: { "line-color": BLUE, "line-width": 1.5, "line-dasharray": [3, 2], "line-opacity": 0.7 } });
      m.addLayer({
        id: "cell-label", type: "symbol", source: "cell-labels",
        layout: { "text-field": ["get", "label"], "text-font": LABEL_FONT, "text-size": 12, "text-anchor": "top-left", "text-offset": [0.5, 0.5] },
        paint: { "text-color": BLUE, "text-halo-color": "#ffffff", "text-halo-width": 1.5 },
      });
      m.addLayer({
        id: "pin-dot", type: "circle", source: "pins",
        paint: {
          "circle-radius": ["case", ["boolean", ["get", "selected"], false], 9, 6.5],
          "circle-color": ["match", ["get", "status"], "paid", RED, "review", GREY, BLUE],
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": ["case", ["boolean", ["get", "selected"], false], 3, 2],
        },
      });
      m.addLayer({
        id: "pin-label", type: "symbol", source: "pins",
        layout: {
          "text-field": ["get", "pincode"], "text-font": LABEL_FONT, "text-size": 11,
          "text-anchor": "left", "text-offset": [0.9, 0], "text-allow-overlap": false,
        },
        paint: { "text-color": "#0f172a", "text-halo-color": "#ffffff", "text-halo-width": 1.5 },
      });

      ready.current = true;
      draw(m, latest.current.pincodes, latest.current.status, latest.current.selectedPin, true);
    });

    m.on("click", "pin-dot", (e) => {
      const pin = e.features?.[0]?.properties?.pincode as string | undefined;
      if (pin) latest.current.onSelectPin(pin === latest.current.selectedPin ? null : pin);
    });
    m.on("mouseenter", "pin-dot", () => { m.getCanvas().style.cursor = "pointer"; });
    m.on("mouseleave", "pin-dot", () => { m.getCanvas().style.cursor = ""; });
    return () => m.remove();
  }, []);

  // Redraw when the data, the day's outcomes or the selection change.
  const firstDraw = useRef(true);
  useEffect(() => {
    if (!ready.current || !map.current) return;
    draw(map.current, pincodes, status, selectedPin, firstDraw.current);
    if (pincodes.length) firstDraw.current = false;
  }, [pincodes, status, selectedPin]);

  return (
    <div className="absolute inset-0">
      <div ref={container} className="h-full w-full" aria-label="Map of Hyderabad PIN codes and their 25 km rain areas" />
    </div>
  );
}

function draw(m: MapLibreMap, pincodes: Pincode[], status: Record<string, PinStatus>, selectedPin: string | null, fit: boolean) {
  if (!pincodes.length) return;

  // Group the PINs by the cell they read rain from.
  const cells = new Map<string, { lat: number; lon: number; half: number; pins: string[] }>();
  for (const p of pincodes) {
    const key = `${p.cell_lat},${p.cell_lon}`;
    if (!cells.has(key)) cells.set(key, { lat: p.cell_lat, lon: p.cell_lon, half: p.cell_size_deg / 2, pins: [] });
    cells.get(key)!.pins.push(p.pincode);
  }

  const squares = [...cells.values()].map((c) => ({
    type: "Feature" as const,
    properties: {},
    geometry: {
      type: "Polygon" as const,
      coordinates: [[
        [c.lon - c.half, c.lat - c.half], [c.lon + c.half, c.lat - c.half],
        [c.lon + c.half, c.lat + c.half], [c.lon - c.half, c.lat + c.half], [c.lon - c.half, c.lat - c.half],
      ]],
    },
  }));
  // Label each square in its top-left corner, away from the dots.
  const labels = [...cells.values()].map((c) => ({
    type: "Feature" as const,
    properties: { label: `25 km area · ${c.pins.length} PIN${c.pins.length > 1 ? "s" : ""}` },
    geometry: { type: "Point" as const, coordinates: [c.lon - c.half, c.lat + c.half] },
  }));
  const pins = pincodes.map((p) => ({
    type: "Feature" as const,
    properties: { pincode: p.pincode, status: status[p.pincode] ?? "none", selected: p.pincode === selectedPin },
    geometry: { type: "Point" as const, coordinates: [p.lon, p.lat] },
  }));

  (m.getSource("cells") as GeoJSONSource).setData({ type: "FeatureCollection", features: squares });
  (m.getSource("cell-labels") as GeoJSONSource).setData({ type: "FeatureCollection", features: labels });
  (m.getSource("pins") as GeoJSONSource).setData({ type: "FeatureCollection", features: pins });

  if (fit) {
    const all = [...cells.values()];
    const west = Math.min(...all.map((c) => c.lon - c.half));
    const east = Math.max(...all.map((c) => c.lon + c.half));
    const south = Math.min(...all.map((c) => c.lat - c.half));
    const north = Math.max(...all.map((c) => c.lat + c.half));
    m.fitBounds([[west, south], [east, north]], { padding: 24, duration: 0 });
  }
}
