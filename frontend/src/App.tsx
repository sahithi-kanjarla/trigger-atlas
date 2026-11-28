// The India map page: header controls, the map, the legend, the click panel and the
// first-visit explainer. All state lives here and flows down to the components.

import { useEffect, useState } from "react";
import { api, type Grid, type Layer, type Place } from "./api";
import { DatePicker, LayerSwitch } from "./components/Controls";
import Explainer from "./components/Explainer";
import Legend from "./components/Legend";
import MapView from "./components/MapView";
import Panel from "./components/Panel";
import SearchBox from "./components/SearchBox";
import { renderOverlay, valueAt, type Overlay } from "./lib/overlay";
import { SCALES } from "./lib/scales";

const SEEN_KEY = "trigger-atlas:explainer-seen";
const HYDERABAD = { lat: 17.385, lon: 78.4867, name: "Hyderabad" };

type Selected = { lat: number; lon: number; name?: string };

export default function App() {
  const [layer, setLayer] = useState<Layer>("rain");
  const [date, setDate] = useState<string>(); // undefined until the backend tells us the newest day
  const [latest, setLatest] = useState<string>();
  const [grid, setGrid] = useState<Grid | null>(null);
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const [gridError, setGridError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<Selected | null>(null);
  const [flyTo, setFlyTo] = useState<{ lat: number; lon: number; zoom: number; key: number } | null>(null);
  const [hover, setHover] = useState<{ lat: number; lon: number } | null>(null);
  const [showExplainer, setShowExplainer] = useState(() => !localStorage.getItem(SEEN_KEY));

  // Load the layer whenever the layer or the date changes.
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    api.grid(layer, date, controller.signal)
      .then((g) => {
        setGrid(g);
        setGridError(null);
        setOverlay(renderOverlay(g, SCALES[layer]));
        if (!date) { setDate(g.date); setLatest(g.date); }
      })
      .catch((e) => {
        if (e.name === "AbortError") return;
        setGrid(null);
        setOverlay(EMPTY_OVERLAY); // never leave another day's colours on screen
        setGridError(e.message);
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [layer, date]);

  const closeExplainer = () => {
    localStorage.setItem(SEEN_KEY, "1");
    setShowExplainer(false);
  };
  const goTo = (place: Selected, zoom: number) => {
    setSelected(place);
    setFlyTo({ lat: place.lat, lon: place.lon, zoom, key: Date.now() });
  };
  const hoverValue = grid && hover ? valueAt(grid, hover.lat, hover.lon) : null;

  return (
    <div className="flex h-full flex-col">
      <header className="z-30 border-b border-slate-200 bg-white">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <img src="/favicon.svg" alt="" className="h-7 w-7" />
            <div className="leading-tight">
              <h1 className="text-[15px] font-semibold tracking-tight text-slate-900">Trigger Atlas</h1>
              <p className="hidden text-[11px] text-slate-500 sm:block">Rain-triggered insurance, on real Indian weather</p>
            </div>
          </div>
          <button onClick={() => setShowExplainer(true)} className="ml-auto text-sm font-medium text-brand hover:underline sm:order-last">
            How it works
          </button>
          <div className="flex w-full flex-wrap items-center gap-2 sm:ml-6 sm:w-auto sm:flex-1">
            <SearchBox onPick={(p: Place) => goTo({ lat: p.lat, lon: p.lon, name: p.name }, 10)} />
            <DatePicker date={date} latest={latest} onChange={setDate} />
            <LayerSwitch layer={layer} onChange={setLayer} />
          </div>
        </div>
      </header>

      <main className="relative flex-1 overflow-hidden">
        <MapView
          overlay={overlay}
          grid={grid}
          selected={selected}
          flyTo={flyTo}
          onSelect={(lat, lon) => setSelected({ lat, lon })}
          onHover={setHover}
        />

        <div className="pointer-events-none absolute left-3 top-3 z-10 flex flex-col items-start gap-2">
          {loading && <span className="rounded-full bg-white px-3 py-1 text-xs text-slate-600 shadow-sm">Loading {SCALES[layer].title.toLowerCase()}…</span>}
          {gridError && <p className="max-w-xs rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 shadow-sm">{gridError}</p>}
          {!selected && (
            <div className="pointer-events-auto hidden rounded-lg bg-white/95 px-3 py-2 text-xs text-slate-600 shadow-sm sm:block">
              Tap anywhere to see that spot's rain, or{" "}
              <button className="font-medium text-brand hover:underline" onClick={() => goTo(HYDERABAD, 11)}>jump to Hyderabad</button>
            </div>
          )}
        </div>

        <div className={`absolute bottom-3 left-3 z-10 ${selected ? "hidden sm:block" : ""}`}>
          <Legend layer={layer} grid={grid} hoverValue={hoverValue} />
        </div>

        {selected && <Panel point={selected} date={date} onClose={() => setSelected(null)} />}
      </main>

      <footer className="border-t border-slate-200 bg-white px-4 py-2 text-center text-[11px] text-slate-500">
        Weather data is real. Policies are fictional samples. No real money moves.
        <span className="hidden sm:inline"> · Rain: IMD · Temperature & cloud: Open-Meteo · Boundary: Survey of India (via DataMeet)</span>
      </footer>

      {showExplainer && <Explainer onClose={closeExplainer} />}
    </div>
  );
}

// A 1x1 transparent image, shown when a layer has no data for the chosen day.
const EMPTY_OVERLAY: Overlay = {
  url: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  coordinates: [[66, 39], [101, 39], [101, 6], [66, 6]],
};
