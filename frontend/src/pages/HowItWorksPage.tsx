// "How it works": the three-step idea, the Meet Ravi walkthrough, and what basis risk means.

import BasisRiskCard from "../components/BasisRiskCard";
import { STEPS } from "../components/Explainer";
import RaviWalkthrough from "../components/RaviWalkthrough";
import { Card, CardTitle, Page, PageHeader } from "../components/ui";

export default function HowItWorksPage() {
  return (
    <Page>
      <PageHeader kicker="How it works" title="Insurance that pays when the rain gauge says so">
        This kind of cover is called <i>parametric</i> or <i>weather-index</i> insurance. It pays a fixed amount
        automatically when a weather measurement crosses a level. No claim form, no surveyor, no waiting.
      </PageHeader>

      <ol className="grid gap-3 sm:grid-cols-3">
        {STEPS.map((step, k) => (
          <li key={step.title} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand text-sm font-semibold text-white">{k + 1}</span>
            <p className="mt-3 text-sm font-semibold text-slate-900">{step.title}</p>
            <p className="mt-1 text-sm leading-relaxed text-slate-600">{step.text}</p>
          </li>
        ))}
      </ol>

      <Card className="mt-5">
        <CardTitle kicker="A guided example" title="Meet Ravi, a delivery rider in 500081" />
        <RaviWalkthrough />
      </Card>

      <Card className="mt-5">
        <CardTitle kicker="The catch" title="What is basis risk?" />
        <BasisRiskCard />
      </Card>
    </Page>
  );
}
