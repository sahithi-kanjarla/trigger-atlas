// The app shell: a slim top navigation, the current page, and the footer.
// Which page shows is decided by the URL hash (see lib/route.ts).
// The header sits outside the scrolling area, so it always stays at the top ("sticky").

import { useEffect, useRef } from "react";
import { api } from "./api";
import { longDate } from "./lib/format";
import { useLoad } from "./lib/useLoad";
import { PAGES, useRoute } from "./lib/route";
import HomePage from "./pages/HomePage";
import HowItWorksPage from "./pages/HowItWorksPage";
import HyderabadPage from "./pages/HyderabadPage";
import InsightsPage from "./pages/InsightsPage";
import MapPage from "./pages/MapPage";

export default function App() {
  const path = useRoute();
  const scroller = useRef<HTMLDivElement>(null);
  const demo = useLoad((s) => api.demoStatus(s), [])?.data;

  // A new page starts at the top, not wherever the last page was scrolled to.
  useEffect(() => { scroller.current?.scrollTo(0, 0); }, [path]);

  return (
    <div className="flex h-full flex-col">
      <header className="z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1100px] flex-wrap items-center justify-between gap-x-6 px-5 sm:h-14 sm:flex-nowrap sm:px-8">
          <a href="#/" className="flex h-12 items-center gap-2 sm:h-auto">
            <img src="/favicon.svg" alt="" className="h-6 w-6" />
            <span className="text-[15px] font-semibold tracking-tight text-slate-900">Trigger Atlas</span>
          </a>
          {/* On a phone the links get their own row and scroll sideways if they don't fit. */}
          <nav aria-label="Main" className="-mx-5 flex w-[calc(100%+2.5rem)] gap-1 overflow-x-auto px-3 pb-1 sm:mx-0 sm:w-auto sm:p-0">
            {PAGES.map((page) => {
              const active = page.path === path;
              return (
                <a
                  key={page.path}
                  href={`#${page.path}`}
                  aria-current={active ? "page" : undefined}
                  className={`whitespace-nowrap rounded-md px-2.5 py-1.5 text-sm transition-colors ${
                    active ? "font-semibold text-brand" : "font-medium text-slate-500 hover:text-slate-900"
                  }`}
                >
                  {page.label}
                </a>
              );
            })}
          </nav>
        </div>
      </header>
      {demo?.demo_mode && <DemoNote lastDay={demo.last_run?.pipeline_day} />}

      <div ref={scroller} className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {path === "/" && <HomePage />}
        {path === "/map" && <MapPage />}
        {path === "/hyderabad" && <HyderabadPage />}
        {path === "/insights" && <InsightsPage />}
        {path === "/how-it-works" && <HowItWorksPage />}

        {/* On the full-screen map the footer shrinks to one slim line. */}
        <footer className="mt-auto border-t border-slate-200">
          <div className={`mx-auto flex max-w-[1100px] flex-col gap-1 px-5 text-[13px] text-slate-500 sm:flex-row sm:justify-between sm:gap-6 sm:px-8 ${path === "/map" ? "py-2" : "py-8"}`}>
            <p className={path === "/map" ? "hidden sm:block" : ""}>
              Weather data is real: rain from IMD, temperature and cloud from Open-Meteo, India boundary from Survey of India (via DataMeet).
            </p>
            <p className="shrink-0">Sample policies · No real money moves</p>
          </div>
        </footer>
      </div>
    </div>
  );
}

/** One quiet line on the hosted demo, so visitors know what is live and what is pre-computed. */
function DemoNote({ lastDay }: { lastDay?: string }) {
  return (
    <p className="border-b border-slate-200 bg-slate-50 px-5 py-1.5 text-center text-xs text-slate-600">
      Live demo, updated every morning{lastDay ? ` (last: rain day ${longDate(lastDay)})` : ""}. Read-only; 20-year history is
      pre-computed, and old rain maps are kept for key days only.
    </p>
  );
}
