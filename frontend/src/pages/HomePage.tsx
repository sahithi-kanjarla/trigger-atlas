// "Start here": what this project is in one sentence, the three findings, and where to go next.
// Written for someone with 30 seconds who has never heard of weather insurance.

import Findings from "../components/Findings";
import { Page } from "../components/ui";

export default function HomePage() {
  return (
    <Page>
      <div className="max-w-3xl">
        <p className="text-xs font-semibold uppercase tracking-wider text-brand">Trigger Atlas</p>
        <h1 className="mt-2 text-[26px] font-semibold leading-tight tracking-tight text-slate-900 sm:text-4xl">
          A mini weather-insurance engine on 20 years of real IMD rain, and what it shows about paying fairly.
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-slate-600 sm:text-base">
          The idea: when heavy rain is measured in your area, you are paid a fixed amount automatically. No claim form.
          It suits people like delivery riders, who lose a day's income when the city floods.
        </p>
      </div>

      <h2 className="mb-3 mt-8 text-sm font-semibold text-slate-900">What the data shows</h2>
      <Findings />

      <div className="mt-8 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <a href="#/hyderabad" className="flex h-11 items-center justify-center rounded-lg bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-dark">
          See the 2020 flood replay →
        </a>
        <a href="#/map" className="flex h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 hover:border-brand hover:text-brand">
          Explore the map
        </a>
        <a href="#/insights" className="flex h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 hover:border-brand hover:text-brand">
          See the full analysis
        </a>
      </div>
      <p className="mt-4 text-sm text-slate-500">
        New to this? <a href="#/how-it-works" className="font-medium text-brand hover:underline">Follow Ravi, a delivery rider, through one rainy day</a>.
      </p>
    </Page>
  );
}
