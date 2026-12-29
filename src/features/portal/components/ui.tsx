import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Light-theme UI kit for the public client portal (Patch 3.P1, retokenized in
 * Patch 3.9P-B).
 *
 * These are portal-scoped on purpose: the shared `@/components/ui/*` primitives
 * are dark-themed and used by the internal `/panel`, so the public portal keeps
 * its own premium light look here without touching the operations panel.
 *
 * Color rules (docs/PORTAL_UI_POLISH_PLAN.md §3):
 * - Primary surfaces use the brand navy (`navy` / `navy-soft` from globals.css),
 *   never stock Tailwind blue.
 * - Orange is the conversion accent only: `btnAccent`, active indicators and the
 *   next-step highlight. Everything decorative stays navy or slate.
 */

// Primary = brand navy. Accent = MotoMas orange (the conversion CTA).
// CTA microinteraction: a 1px lift plus a slightly deeper shadow on hover.
export const btnPrimary =
  "inline-flex h-12 items-center justify-center gap-2 rounded-none bg-navy px-6 text-sm font-bold text-white transition-[background-color,box-shadow,transform] duration-150 hover:bg-navy-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy/40 focus-visible:ring-offset-2";
export const btnAccent =
  "inline-flex h-12 items-center justify-center gap-2 rounded-none bg-[#ff6e1a] px-6 text-sm font-bold text-[#050b18] transition-[background-color,box-shadow,transform] duration-150 hover:bg-[#ff833a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/50 focus-visible:ring-offset-2";
export const btnOutline =
  "inline-flex h-12 items-center justify-center gap-2 rounded-none border border-slate-300 bg-white px-6 text-sm font-bold text-slate-800 transition-[background-color,border-color,color] duration-150 hover:border-navy hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy/40 focus-visible:ring-offset-2";

export const inputClass =
  "h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-navy focus:ring-2 focus:ring-navy/20";
export const selectClass =
  "h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium text-slate-900 outline-none transition focus:border-navy focus:ring-2 focus:ring-navy/20";
export const labelClass =
  "mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-500";

/** Navy icon tile used across trust signals, tools and lookup headers. */
export const iconTile =
  "grid place-items-center rounded-xl bg-navy/5 text-navy";

export function PortalCard({
  className,
  elevated = false,
  children,
}: {
  className?: string;
  elevated?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-slate-200/80 bg-white",
        elevated ? "portal-card-shadow-elevated" : "portal-card-shadow",
        className,
      )}
    >
      {children}
    </div>
  );
}

type Tone = "blue" | "orange" | "slate" | "green" | "amber";

// "blue" renders as the brand navy tint; the tone key is kept so existing
// call sites don't churn.
const toneClasses: Record<Tone, string> = {
  blue: "border-navy/20 bg-navy/5 text-navy",
  orange: "border-orange-200 bg-orange-50 text-orange-700",
  slate: "border-slate-200 bg-slate-100 text-slate-600",
  green: "border-emerald-200 bg-emerald-50 text-emerald-700",
  amber: "border-amber-200 bg-amber-50 text-amber-700",
};

export function PortalBadge({
  tone = "slate",
  className,
  children,
}: {
  tone?: Tone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold uppercase tracking-wider",
        toneClasses[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function PortalSectionHeader({
  eyebrow,
  title,
  description,
  align = "left",
  tone = "blue",
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  align?: "left" | "center";
  tone?: Tone;
}) {
  return (
    <div className={cn("max-w-2xl", align === "center" && "mx-auto text-center")}>
      {eyebrow ? <PortalBadge tone={tone}>{eyebrow}</PortalBadge> : null}
      <h2 className="mt-4 text-balance text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
        {title}
      </h2>
      <span
        aria-hidden
        className={cn("portal-rule mt-4 block w-14", align === "center" && "mx-auto")}
      />
      {description ? (
        <p className="mt-4 text-base leading-7 text-slate-600">{description}</p>
      ) : null}
    </div>
  );
}

/**
 * Full-width page header for the portal's tool pages (request form, tracking).
 * Keeps those routes from opening with a form card floating in white space.
 */
export function PortalPageHeader({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  tone?: Tone;
  children?: ReactNode;
}) {
  return (
    <div className="border-b border-white/15 bg-[#050b18] text-white">
      <div className="mx-auto max-w-[1380px] px-4 py-10 sm:px-8 lg:py-14">
        <div className="animate-fade-up">
          <div aria-hidden="true" className="v5-orange-rule mb-4" />
          {eyebrow ? (
            <p className="text-xs font-bold text-[#ff833a]">{eyebrow}</p>
          ) : null}
          <h1 className="mt-1.5 text-balance text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
            {title}
          </h1>
          {description ? (
            <p className="mt-3 max-w-2xl text-base leading-7 text-[#c9d3e0]">
              {description}
            </p>
          ) : null}
          {children}
        </div>
      </div>
    </div>
  );
}
