// The app shell: logo, top navigation, the current page, and the footer.
// Which page shows is decided by the URL hash (see lib/route.ts).

import { useEffect, useRef } from "react";
import { PAGES, useRoute } from "./lib/route";
import HomePage from "./pages/HomePage";
import HowItWorksPage from "./pages/HowItWorksPage";
import HyderabadPage from "./pages/HyderabadPage";
import InsightsPage from "./pages/InsightsPage";
import MapPage from "./pages/MapPage";

export default function App() {
  const path = useRoute();
  const scroller = useRef<HTMLDivElement>(null);

  // A new page starts at the top, not wherever the last page was scrolled to.
  useEffect(() => { scroller.current?.scrollTo(0, 0); }, [path]);

  return (
    <div className="flex h-full flex-col">
      <header className="z-30 border-b border-slate-200 bg-white">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 px-4 pt-3 sm:py-2.5">
          <a href="#/" className="flex items-center gap-2.5">
            <img src="/favicon.svg" alt="" className="h-7 w-7" />
            <div className="leading-tight">
              <span className="block text-[15px] font-semibold tracking-tight text-slate-900">Trigger Atlas</span>
              <span className="hidden text-[11px] text-slate-500 sm:block">Rain-triggered insurance, on real Indian weather</span>
            </div>
          </a>
          {/* On a phone the tabs get their own row and scroll sideways if they don't fit. */}
          <nav aria-label="Main" className="-mx-4 flex w-[calc(100%+2rem)] gap-1 overflow-x-auto px-3 sm:mx-0 sm:w-auto sm:px-0">
            {PAGES.map((page) => {
              const active = page.path === path;
              return (
                <a
                  key={page.path}
                  href={`#${page.path}`}
                  aria-current={active ? "page" : undefined}
                  className={`whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors sm:rounded-lg sm:border-b-0 sm:py-1.5 ${
                    active ? "border-brand text-brand sm:bg-brand/10" : "border-transparent text-slate-600 hover:text-slate-900 sm:hover:bg-slate-100"
                  }`}
                >
                  {page.label}
                </a>
              );
            })}
          </nav>
        </div>
      </header>

      <div ref={scroller} className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {path === "/" && <HomePage />}
        {path === "/map" && <MapPage />}
        {path === "/hyderabad" && <HyderabadPage />}
        {path === "/insights" && <InsightsPage />}
        {path === "/how-it-works" && <HowItWorksPage />}

        <footer className="mt-auto border-t border-slate-200 bg-white px-4 py-2 text-center text-[11px] text-slate-500">
          Weather data is real. Policies are fictional samples. No real money moves.
          <span className="hidden sm:inline"> · Rain: IMD · Temperature & cloud: Open-Meteo · Boundary: Survey of India (via DataMeet)</span>
        </footer>
      </div>
    </div>
  );
}
