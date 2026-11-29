// City search. Waits until you stop typing for 300 ms, then asks our backend
// (/places), which looks the name up with Open-Meteo's free geocoder.

import { useEffect, useRef, useState } from "react";
import { api, type Place } from "../api";

interface Props {
  onPick: (place: Place) => void;
  autoFocus?: boolean; // the phone search opens on a tap, so the keyboard should come up at once
  className?: string;
}

export default function SearchBox({ onPick, autoFocus, className = "w-full sm:w-72" }: Props) {
  const [text, setText] = useState("");
  const [results, setResults] = useState<Place[]>([]);
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const query = text.trim();
    if (query.length < 2) {
      setResults([]);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setStatus("loading");
      api.places(query, controller.signal)
        .then((r) => { setResults(r); setActive(0); setStatus("idle"); })
        .catch((e) => { if (e.name !== "AbortError") setStatus("error"); });
    }, 300);
    // Typing again cancels the timer and any request in flight.
    return () => { clearTimeout(timer); controller.abort(); };
  }, [text]);

  // Close the list when clicking elsewhere.
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const pick = (place: Place) => {
    onPick(place);
    setText(place.name);
    setOpen(false);
  };

  return (
    <div ref={box} className={`relative ${className}`}>
      <svg className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
        <circle cx="9" cy="9" r="6" /><path d="m14 14 4 4" strokeLinecap="round" />
      </svg>
      <input
        type="search"
        autoFocus={autoFocus}
        value={text}
        placeholder="Search a city or town"
        aria-label="Search a city or town"
        onChange={(e) => { setText(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, results.length - 1)); }
          if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
          if (e.key === "Enter" && results[active]) pick(results[active]);
          if (e.key === "Escape") setOpen(false);
        }}
        className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm outline-none placeholder:text-slate-400 focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20"
      />
      {open && text.trim().length >= 2 && (
        <ul className="absolute left-0 right-0 top-11 z-40 max-h-72 overflow-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg" role="listbox">
          {status === "loading" && results.length === 0 && <li className="px-3 py-2 text-sm text-slate-500">Searching…</li>}
          {status === "error" && <li className="px-3 py-2 text-sm text-slate-500">Search is unavailable right now.</li>}
          {status === "idle" && results.length === 0 && <li className="px-3 py-2 text-sm text-slate-500">No places in India match.</li>}
          {results.map((place, k) => (
            <li key={`${place.lat},${place.lon}`} role="option" aria-selected={k === active}>
              <button
                type="button"
                onMouseEnter={() => setActive(k)}
                onClick={() => pick(place)}
                className={`block w-full px-3 py-2 text-left text-sm ${k === active ? "bg-brand/5" : ""}`}
              >
                <span className="font-medium text-slate-900">{place.name}</span>
                <span className="ml-2 text-slate-500">{[place.district, place.state].filter(Boolean).join(", ")}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
