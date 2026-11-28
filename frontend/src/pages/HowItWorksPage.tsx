// "How it works": the three-step idea as a horizontal strip, Ravi's story as a timeline,
// and the one-picture explanation of basis risk.

import type { ReactNode } from "react";
import BasisRiskCard from "../components/BasisRiskCard";
import { STEPS } from "../components/Explainer";
import RaviWalkthrough from "../components/RaviWalkthrough";
import { Page, PageHeader, Section } from "../components/ui";

// Simple line icons (inline SVG, so no icon library is needed): a map pin, a calendar, a receipt.
const ICONS: ReactNode[] = [
  <path key="pin" d="M12 21s-6.5-5.8-6.5-11a6.5 6.5 0 1113 0C18.5 15.2 12 21 12 21zm0-8.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z" />,
  <path key="cal" d="M4.5 7.5h15M8 3.5v3M16 3.5v3M5.5 5.5h13a1 1 0 011 1v12a1 1 0 01-1 1h-13a1 1 0 01-1-1v-12a1 1 0 011-1zM8.5 13l2.5 2.5 4.5-5" />,
  <path key="rcpt" d="M6.5 3.5h11v17l-2.75-1.75L12 20.5l-2.75-1.75L6.5 20.5zM9.5 8.5h5M9.5 12h5M9.5 15.5h3" />,
];

export default function HowItWorksPage() {
  return (
    <Page>
      <PageHeader title="Insurance that pays when the rain gauge says so">
        This kind of cover is called <i>parametric</i> or <i>weather-index</i> insurance. It pays a fixed amount
        automatically when a weather measurement crosses a level. No claim form, no surveyor, no waiting.
      </PageHeader>

      {/* The three steps, side by side (stacked on a phone), joined by a thin line. */}
      <ol className="mt-12 grid gap-8 sm:mt-16 sm:grid-cols-3 sm:gap-10">
        {STEPS.map((step, k) => (
          <li key={step.title} className="relative">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand/10 text-brand">
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  {ICONS[k]}
                </svg>
              </span>
              {k < STEPS.length - 1 && <span className="hidden h-px flex-1 bg-slate-200 sm:block" aria-hidden />}
            </div>
            <p className="mt-4 text-[13px] font-medium text-slate-500">Step {k + 1}</p>
            <p className="mt-1 text-base font-semibold text-slate-900">{step.title}</p>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{step.text}</p>
          </li>
        ))}
      </ol>

      <Section title="Meet Ravi, a delivery rider in 500081" intro="One sample policy, followed through one real rainy day to a recorded payout.">
        <RaviWalkthrough />
      </Section>

      <Section title="What is basis risk?" intro="The catch: the payout follows the measurement, not what happened at your door.">
        <BasisRiskCard />
      </Section>
    </Page>
  );
}
