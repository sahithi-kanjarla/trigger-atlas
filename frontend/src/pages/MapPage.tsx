// The India map page: search/date/layer toolbar, the map, the legend, the click panel and
// the first-visit explainer. All state lives here and flows down to the components.

import { useEffect, useState } from "react";
import { api, type Grid, type Layer, type Place } from "../api";
import { DatePicker, KeyDayPicker, LayerSwitch, PhoneDayPicker } from "../components/Controls";
import Explainer from "../components/Explainer";
import Legend from "../components/Legend";
import MapView from "../components/MapView";
import Panel from "../components/Panel";
import SearchBox from "../components/SearchBox";
import { renderOverlay, valueAt, type Overlay } from "../lib/overlay";
import { SCALES } from "../lib/scales";

const SEEN_KEY = "trigger-atlas:explainer-seen";
const HYDERABAD = { lat: 17.385, lon: 78.4867, name: "Hyderabad" };

type Selected = { lat: number; lon: number; name?: string };

export default function MapPage() {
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
  const [phoneSearch, setPhoneSearch] = useState(false); // phone only: search bar replaces the toolbar
  const panelOpen = selected !== null;

  // While the place panel is open, add one browser-history entry. Then the phone's Back
  // button (or swipe back) closes the panel and returns to the map instead of leaving the page.
  useEffect(() => {
    if (!panelOpen) return;
    if (!history.state?.panel) history.pushState({ panel: true }, "");
    const onBack = () => setSelected(null);
    window.addEventListener("popstate", onBack);
    return () => window.removeEventListener("popstate", onBack);
  }, [panelOpen]);

  // A page reload keeps history.state, so drop a leftover entry; otherwise the x would go back a page.
  useEffect(() => {
    if (history.state?.panel) history.replaceState(null, "");
  }, []);

  // The x button: undo our history entry, which fires popstate and closes the panel.
  const closePanel = () => {
    if (history.state?.panel) history.back();
    else setSelected(null);
  };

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
  const pickPlace = (p: Place) => goTo({ lat: p.lat, lon: p.lon, name: p.name }, 10);
  const hoverValue = grid && hover ? valueAt(grid, hover.lat, hover.lon) : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Desktop/tablet toolbar: everything in one row. */}
      <div className="z-20 hidden items-center gap-2 border-b border-slate-200 bg-white px-4 py-2.5 sm:flex">
        <SearchBox onPick={pickPlace} />
        <DatePicker date={date} latest={latest} onChange={setDate} />
        <KeyDayPicker date={date} onChange={setDate} />
        <LayerSwitch layer={layer} onChange={setLayer} />
      </div>

      {/* Phone toolbar: one short row. Search opens on tap; date and key days share one button. */}
      <div className="relative z-20 flex items-center gap-1.5 border-b border-slate-200 bg-white px-3 py-2 sm:hidden">
        {phoneSearch ? (
          <>
            <SearchBox onPick={(p) => { pickPlace(p); setPhoneSearch(false); }} autoFocus className="min-w-0 flex-1" />
            <button onClick={() => setPhoneSearch(false)} className="h-10 shrink-0 px-2 text-sm font-medium text-brand">Cancel</button>
          </>
        ) : (
          <>
            <button
              onClick={() => setPhoneSearch(true)}
              aria-label="Search a city or town"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600"
            >
              <svg className="h-4 w-4" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <circle cx="9" cy="9" r="6" /><path d="m14 14 4 4" strokeLinecap="round" />
              </svg>
            </button>
            <PhoneDayPicker date={date} latest={latest} onChange={setDate} />
            <LayerSwitch layer={layer} onChange={setLayer} />
          </>
        )}
      </div>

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
          {/* Temperature and cloud are only stored for recent days, so explain that and offer a fix. */}
          {gridError && layer !== "rain" ? (
            <div className="pointer-events-auto max-w-xs rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs text-slate-700 shadow-sm">
              <p>
                <b className="text-slate-900">No {SCALES[layer].title.toLowerCase()} map for this day.</b> We keep temperature and
                cloud for recent days only; rain goes back to 2006.
              </p>
              <div className="mt-2 flex gap-2">
                {latest && date !== latest && (
                  <button onClick={() => setDate(latest)} className="rounded-md bg-brand px-2.5 py-1 font-medium text-white">Show latest day</button>
                )}
                <button onClick={() => setLayer("rain")} className="rounded-md bg-slate-100 px-2.5 py-1 font-medium text-slate-700">Show rain</button>
              </div>
            </div>
          ) : gridError ? (
            <p className="max-w-xs rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 shadow-sm">{gridError}</p>
          ) : null}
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

        {selected && <Panel point={selected} date={date} onClose={closePanel} />}
      </main>

      {showExplainer && <Explainer onClose={closeExplainer} />}
    </div>
  );
}

// A 1x1 transparent image, shown when a layer has no data for the chosen day.
const EMPTY_OVERLAY: Overlay = {
  url: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  coordinates: [[66, 39], [101, 39], [101, 6], [66, 6]],
};
