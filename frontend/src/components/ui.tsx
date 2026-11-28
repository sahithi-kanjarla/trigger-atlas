// Small building blocks shared by the pages, so every card, heading and loading state looks the same.

import type { ReactNode } from "react";
import InfoTip from "./InfoTip";

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 ${className}`}>{children}</section>;
}

export function CardTitle({ title, tip, kicker, right }: { title: string; tip?: string; kicker?: string; right?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
      <div>
        {kicker && <p className="text-[11px] font-semibold uppercase tracking-wider text-brand">{kicker}</p>}
        <h2 className="text-base font-semibold text-slate-900">
          {title}
          {tip && <InfoTip text={tip} />}
        </h2>
      </div>
      {right}
    </div>
  );
}

export function PageHeader({ kicker, title, children }: { kicker: string; title: string; children?: ReactNode }) {
  return (
    <div className="mb-6 max-w-3xl">
      <p className="text-xs font-semibold uppercase tracking-wider text-brand">{kicker}</p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 sm:text-[28px]">{title}</h1>
      {children && <div className="mt-2 text-[15px] leading-relaxed text-slate-600">{children}</div>}
    </div>
  );
}

export const Skeleton = ({ h }: { h: string }) => <div className={`${h} animate-pulse rounded-lg bg-slate-100`} />;

export const ErrorText = ({ text }: { text: string }) => (
  <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">{text}</p>
);

/** The one place red is allowed: a payout that fired. */
export const FiredBadge = ({ children = "Trigger fired" }: { children?: ReactNode }) => (
  <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-fired/10 px-2 py-0.5 text-xs font-semibold text-fired">● {children}</span>
);

export function Badge({ children, tone = "slate", title }: { children: ReactNode; tone?: "slate" | "blue" | "amber"; title?: string }) {
  const tones = {
    slate: "bg-slate-100 text-slate-600",
    blue: "bg-brand/10 text-brand",
    amber: "bg-amber-100 text-amber-800",
  };
  return <span title={title} className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${tones[tone]}`}>{children}</span>;
}

/** Page content width and padding, used by every page except the full-screen map. */
export const Page = ({ children }: { children: ReactNode }) => (
  <div className="mx-auto w-full min-w-0 max-w-6xl px-4 py-6 sm:px-6 sm:py-10">{children}</div>
);
