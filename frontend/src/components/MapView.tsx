// The India map: OpenFreeMap base tiles, the Survey of India outline, and the weather
// overlay image. MapLibre owns the map; React only tells it what to show.

import { Map as MapLibreMap, Marker, NavigationControl, type ImageSource } from "maplibre-gl";
import { useEffect, useRef } from "react";
import type { Grid } from "../api";
import type { Overlay } from "../lib/overlay";

// Free vector tiles, no API key. "Positron" is a light, quiet basemap, so our colours stand out.
const STYLE_URL = "https://tiles.openfreemap.org/styles/positron";
const INDIA_BOUNDS: [[number, number], [number, number]] = [[67.5, 6.0], [98.5, 37.5]];
// The basemap's own country and disputed-area lines come from OpenStreetMap. We hide them
// and draw India's boundary as shown by the Survey of India (public/india-soi.geojson).
const HIDDEN_BASEMAP_LAYERS = ["boundary_2", "boundary_disputed"];

interface Props {
  overlay: Overlay | null;
  grid: Grid | null;
  selected: { lat: number; lon: number } | null;
  flyTo: { lat: number; lon: number; zoom: number; key: number } | null;
  onSelect: (lat: number, lon: number) => void;
  onHover: (point: { lat: number; lon: number } | null) => void;
}

export default function MapView({ overlay, selected, flyTo, onSelect, onHover }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const marker = useRef<Marker | null>(null);
  const ready = useRef(false);
  const pendingOverlay = useRef<Overlay | null>(null);
  // Keep the latest callbacks in refs, so the map's event handlers never go stale.
  const handlers = useRef({ onSelect, onHover });
  handlers.current = { onSelect, onHover };

  // Create the map once.
  useEffect(() => {
    const m = new MapLibreMap({
      container: container.current!,
      style: STYLE_URL,
      bounds: INDIA_BOUNDS,
      fitBoundsOptions: { padding: 20 },
      minZoom: 3,
      maxZoom: 17, // street level
      attributionControl: { compact: true },
    });
    map.current = m;
    m.addControl(new NavigationControl({ showCompass: false }), "top-right");

    m.on("load", async () => {
      for (const id of HIDDEN_BASEMAP_LAYERS) {
        if (m.getLayer(id)) m.setLayoutProperty(id, "visibility", "none");
      }
      // Put our layers under the first label layer, so place names stay readable on top.
      const firstLabel = m.getStyle().layers.find((l) => l.type === "symbol")?.id;

      const india = await (await fetch("/india-soi.geojson")).json();
      m.addSource("india", { type: "geojson", data: india });
      m.addSource("outside-india", { type: "geojson", data: outsideMask(india) });

      // The weather image. Starts as a 1x1 transparent pixel until the first grid arrives.
      m.addSource("weather", {
        type: "image",
        url: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
        coordinates: [[66, 39], [101, 39], [101, 6], [66, 6]],
      });
      m.addLayer(
        { id: "outside-india", type: "fill", source: "outside-india", paint: { "fill-color": "#f8fafc", "fill-opacity": 0.6 } },
        firstLabel,
      );
      m.addLayer(
        {
          id: "weather",
          type: "raster",
          source: "weather",
          paint: {
            "raster-resampling": "linear",
            // Fade the overlay as you zoom into streets, so roads stay readable.
            "raster-opacity": ["interpolate", ["linear"], ["zoom"], 5, 0.95, 9, 0.6, 12, 0.35],
            "raster-fade-duration": 0,
          },
        },
        firstLabel,
      );
      m.addLayer(
        { id: "india-outline", type: "line", source: "india", paint: { "line-color": "#334155", "line-width": ["interpolate", ["linear"], ["zoom"], 3, 0.8, 8, 1.6] } },
        firstLabel,
      );
      ready.current = true;
      if (pendingOverlay.current) showOverlay(m, pendingOverlay.current);
    });

    m.on("click", (e) => handlers.current.onSelect(e.lngLat.lat, e.lngLat.lng));
    m.on("mousemove", (e) => handlers.current.onHover({ lat: e.lngLat.lat, lon: e.lngLat.lng }));
    m.on("mouseout", () => handlers.current.onHover(null));
    return () => m.remove();
  }, []);

  // New overlay image (layer or date changed).
  useEffect(() => {
    if (!overlay) return;
    if (ready.current && map.current) showOverlay(map.current, overlay);
    else pendingOverlay.current = overlay;
  }, [overlay]);

  // Marker on the selected point.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (!selected) {
      marker.current?.remove();
      marker.current = null;
      return;
    }
    if (!marker.current) {
      const dot = document.createElement("div");
      dot.className = "h-4 w-4 rounded-full border-2 border-white bg-brand shadow-[0_0_0_4px_rgba(29,78,216,0.25)]";
      marker.current = new Marker({ element: dot });
    }
    marker.current.setLngLat([selected.lon, selected.lat]).addTo(m);
  }, [selected]);

  // Fly to a searched city.
  useEffect(() => {
    if (flyTo && map.current) map.current.flyTo({ center: [flyTo.lon, flyTo.lat], zoom: flyTo.zoom, speed: 1.4 });
  }, [flyTo]);

  // MapLibre sets "position: relative" on its own container, so the sizing lives on a wrapper.
  return (
    <div className="absolute inset-0">
      <div ref={container} className="h-full w-full" aria-label="Map of India" />
    </div>
  );
}

function showOverlay(m: MapLibreMap, overlay: Overlay) {
  (m.getSource("weather") as ImageSource).updateImage({ url: overlay.url, coordinates: overlay.coordinates });
}

// The two GeoJSON shapes we use (written out here instead of adding a types package).
type Ring = number[][];
interface IndiaOutline { features: { geometry: { coordinates: Ring[][] } }[] }

/** A world-sized polygon with India cut out of it, used to soften everything outside India. */
function outsideMask(india: IndiaOutline) {
  const world = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]];
  // The outer ring of each India polygon becomes a hole in the world polygon.
  const holes = india.features[0].geometry.coordinates.map((polygon) => polygon[0]);
  return { type: "Feature" as const, properties: {}, geometry: { type: "Polygon" as const, coordinates: [world, ...holes] } };
}
