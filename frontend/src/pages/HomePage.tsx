// "Start": the question this project asks, two ways in, the three findings, and who built it.
// Written for someone with 30 seconds who has never heard of weather insurance.

import Findings from "../components/Findings";
import { buttonPrimary, buttonSecondary, Label, Page, Section } from "../components/ui";

export default function HomePage() {
  return (
    <Page>
      <header className="max-w-3xl sm:pt-6">
        <h1 className="text-[34px] font-semibold leading-[1.1] tracking-tight text-slate-900 sm:text-[48px]">
          Rain insurance that pays automatically. <span className="text-slate-400">How fair is it?</span>
        </h1>
        <p className="mt-5 text-base leading-relaxed text-slate-600 sm:text-lg">
          A working weather-insurance engine on 20 years of official Indian rain data, and what it shows about who gets paid.
        </p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <a href="#/hyderabad" className={buttonPrimary}>See the 2020 flood replay →</a>
          <a href="#/map" className={buttonSecondary}>Explore the map</a>
        </div>
      </header>

      <Section title="What the data shows" intro="Every number below is computed live from 20 years of IMD rainfall in Hyderabad.">
        <Findings />
        <a href="#/insights" className="mt-6 inline-flex text-sm font-medium text-brand hover:text-brand-dark">See the full analysis →</a>
      </Section>

      <section className="mt-16 flex flex-col gap-3 border-t border-slate-200 pt-8 sm:mt-24 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-slate-900">About this project</p>
          <Label className="mt-1">Built by Sahithi Kanjarla as a proof-of-work project.</Label>
        </div>
        <div className="flex gap-5 text-sm font-medium">
          <a href="https://github.com/sahithi-kanjarla" target="_blank" rel="noreferrer" className="text-brand hover:text-brand-dark">GitHub ↗</a>
          <a href="https://www.linkedin.com/in/sahithi-kanjarla-569025289" target="_blank" rel="noreferrer" className="text-brand hover:text-brand-dark">LinkedIn ↗</a>
        </div>
      </section>
    </Page>
  );
}
