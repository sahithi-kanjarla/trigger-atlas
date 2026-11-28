// Small building blocks shared by the pages, so every heading, section and "show more"
// looks and behaves the same. The layout rule: white space and thin dividers, not boxes.

import { useState, type ReactNode } from "react";
import InfoTip from "./InfoTip";

/** Page content: at most 1100px wide, centred, with generous padding. Used by every page except the full-screen map. */
export const Page = ({ children }: { children: ReactNode }) => (
  <div className="mx-auto w-full min-w-0 max-w-[1100px] px-5 pb-20 pt-12 sm:px-8 sm:pb-24 sm:pt-16">{children}</div>
);

/** The big title at the top of a page (40-48px), with one line under it. */
export function PageHeader({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <header className="max-w-3xl">
      <h1 className="text-[32px] font-semibold leading-[1.15] tracking-tight text-slate-900 sm:text-[44px]">{title}</h1>
      {children && <p className="mt-4 text-base leading-relaxed text-slate-600 sm:text-lg">{children}</p>}
    </header>
  );
}

/** A page section: 64-96px of space above it, a 24px title and an optional one-line intro. */
export function Section({ title, tip, intro, right, children, className = "" }: {
  title?: string; tip?: string; intro?: ReactNode; right?: ReactNode; children: ReactNode; className?: string;
}) {
  return (
    <section className={`mt-16 min-w-0 sm:mt-24 ${className}`}>
      {title && (
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
              {title}
              {tip && <InfoTip text={tip} />}
            </h2>
            {intro && <p className="mt-2 text-base leading-relaxed text-slate-600">{intro}</p>}
          </div>
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

/** Small grey text for labels and captions (13px). */
export const Label = ({ children, className = "" }: { children: ReactNode; className?: string }) => (
  <p className={`text-[13px] leading-snug text-slate-500 ${className}`}>{children}</p>
);

/**
 * The one "show more" pattern on the site: a small left-aligned text button with a chevron,
 * placed right under the thing it expands. The detail opens inline below it.
 */
export function ShowMore({ label, hideLabel, children }: { label: string; hideLabel?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <ShowMoreButton open={open} onToggle={() => setOpen(!open)} label={label} hideLabel={hideLabel} />
      {open && <div className="mt-6">{children}</div>}
    </div>
  );
}

/** Just the button, for lists that show their first few rows and grow in place (e.g. the policy table). */
export function ShowMoreButton({ open, onToggle, label, hideLabel }: { open: boolean; onToggle: () => void; label: string; hideLabel?: string }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className="mt-4 inline-flex items-center gap-1.5 rounded text-sm font-medium text-brand hover:text-brand-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/30"
    >
      {open ? (hideLabel ?? "Show less") : label}
      <svg viewBox="0 0 16 16" className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden>
        <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}

/** A short sub-heading inside a section (e.g. inside an opened "show more"). */
export const SubTitle = ({ children, tip }: { children: ReactNode; tip?: string }) => (
  <h3 className="mb-3 text-base font-semibold text-slate-900">
    {children}
    {tip && <InfoTip text={tip} />}
  </h3>
);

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

/** Shared button styles, so every primary/secondary button matches. */
export const buttonPrimary = "inline-flex h-11 items-center justify-center rounded-lg bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-dark focus:outline-none focus-visible:ring-4 focus-visible:ring-brand/25";
export const buttonSecondary = "inline-flex h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 hover:border-slate-400 hover:bg-slate-50 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand/25";
