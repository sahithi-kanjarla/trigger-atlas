// The first-visit "how it works" card. Shown once (remembered in localStorage),
// and again whenever you press "How it works".

export const STEPS = [
  { title: "Choose a place and a rain level", text: "Search a city or tap anywhere in India. Our sample policies use 80 mm of rain in a day." },
  { title: "We watch real weather data every day", text: "Official IMD rainfall for all of India arrives each morning and is checked automatically." },
  { title: "If rain crosses the level, the payout is recorded", text: "Automatically, with no claim form and no surveyor. (Here it is only recorded: no real money moves.)" },
];

export default function Explainer({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/30 p-3 backdrop-blur-[2px] sm:items-center" role="dialog" aria-modal="true" aria-labelledby="explainer-title">
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-wider text-brand">Weather-index insurance</p>
        <h2 id="explainer-title" className="mt-1 text-xl font-semibold text-slate-900">Insurance that pays when the rain gauge says so</h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          A heavy-rain day can wipe out a delivery rider's or street vendor's income. This kind of cover pays a fixed amount
          automatically when the measured rain crosses a level.
        </p>
        <ol className="mt-6 space-y-4">
          {STEPS.map((step, k) => (
            <li key={step.title} className="flex gap-4">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand text-sm font-semibold text-white">{k + 1}</span>
              <div>
                <p className="text-sm font-semibold text-slate-900">{step.title}</p>
                <p className="text-sm text-slate-600">{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
        <button onClick={onClose} autoFocus className="mt-7 h-11 w-full rounded-lg bg-brand text-sm font-semibold text-white hover:bg-brand-dark focus:outline-none focus:ring-4 focus:ring-brand/25">
          Explore the map
        </button>
      </div>
    </div>
  );
}
