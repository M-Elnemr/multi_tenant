import Link from "next/link";
import type { ReactNode } from "react";

export type DeskStat = { label: string; value: string; hint?: string; href?: string; hot?: boolean };
/** Colours of one workspace's desk: the band, the cells, the accent (eyebrow, hot figures, primary button) and the text. */
export type DeskTheme = { band: string; cell: string; accent: string; hot: string; text: string; glow: string };

export const DESK_LAW: DeskTheme = { band: "linear-gradient(135deg,#0b1730 0%,#14284f 100%)", cell: "#0f1f3f", accent: "#d9b97f", hot: "#e6c993", text: "#fbf5e6", glow: "#4d6cb3" };
/** The shop's own colour drives the band: ink mixed with the brand, so every shop keeps its identity. */
export const DESK_STORE: DeskTheme = { band: "linear-gradient(135deg,#12141a 0%,color-mix(in srgb,var(--brand) 38%,#12141a) 100%)", cell: "color-mix(in srgb,var(--brand) 14%,#14171e)", accent: "color-mix(in srgb,var(--brand) 55%,#ffffff)", hot: "#ffd9a8", text: "#f8f7f4", glow: "var(--brand)" };
export const DESK_SERVICE: DeskTheme = { band: "linear-gradient(135deg,#1b1233 0%,#33205f 100%)", cell: "#241745", accent: "#f0a6c2", hot: "#ffc4da", text: "#f7f1ff", glow: "#e0457b" };

/**
 * The top of a workspace home: one dark band with the date, the greeting, the main actions and the four figures that decide the day.
 * Same structure for every workspace; the colours come from the theme so each product keeps its own identity.
 */
export function DeskBand({ theme, eyebrow, title, subtitle, actions, stats, footer }: { theme: DeskTheme; eyebrow: string; title: string; subtitle?: string; actions?: ReactNode; stats: DeskStat[]; footer?: ReactNode }) {
  return (
    <section className="relative overflow-hidden rounded-[22px] px-5 py-6 sm:px-8 sm:py-8" style={{ background: theme.band, color: theme.text }}>
      <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-px" style={{ background: `linear-gradient(90deg, transparent, ${theme.accent}, transparent)` }} />
      <span aria-hidden className="pointer-events-none absolute -top-24 -end-16 h-72 w-72 rounded-full opacity-[.16]" style={{ background: `radial-gradient(circle, ${theme.glow}, transparent 65%)` }} />
      <div className="relative flex flex-wrap items-start justify-between gap-5">
        <div className="min-w-0">
          <p className="text-[12.5px] font-semibold uppercase tracking-[0.14em] rtl:tracking-normal" style={{ color: theme.accent }}>{eyebrow}</p>
          <h1 className="mt-2 font-display text-[1.65rem] font-bold leading-tight sm:text-[2.15rem]">{title}</h1>
          {subtitle && <p className="mt-1.5 text-[14px]" style={{ opacity: 0.74 }}>{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      <dl className={`relative mt-7 grid gap-px overflow-hidden rounded-[16px] bg-white/10 ${stats.length === 3 ? "grid-cols-1 sm:grid-cols-3" : stats.length === 2 ? "grid-cols-2" : "grid-cols-2 lg:grid-cols-4"}`}>
        {stats.map((k) => {
          const inner = (<>
            <dt className="truncate text-[12.5px] font-medium" style={{ opacity: 0.68 }}>{k.label}</dt>
            <dd className="mt-1.5 truncate font-display text-[1.7rem] font-semibold leading-none tnum sm:text-[2rem]" style={{ color: k.hot ? theme.hot : theme.text }}>{k.value}</dd>
            {k.hint && <p className="mt-1.5 truncate text-[12px]" style={{ opacity: 0.56 }}>{k.hint}</p>}
          </>);
          return k.href
            ? <Link key={k.label} href={k.href} className="block px-4 py-4 transition hover:bg-white/[.06] sm:px-5" style={{ background: theme.cell }}>{inner}</Link>
            : <div key={k.label} className="block px-4 py-4 sm:px-5" style={{ background: theme.cell }}>{inner}</div>;
        })}
      </dl>
      {footer && <div className="relative mt-4">{footer}</div>}
    </section>
  );
}

/** A primary / secondary button for the desk band's `actions`. */
export function DeskAction({ href, primary, theme, children }: { href: string; primary?: boolean; theme: DeskTheme; children: ReactNode }) {
  return primary
    ? <Link href={href} className="inline-flex h-11 items-center gap-2 rounded-[11px] px-4 text-sm font-semibold text-[#0b0d12] transition hover:brightness-105" style={{ background: theme.accent }}>{children}</Link>
    : <Link href={href} className="inline-flex h-11 items-center gap-2 rounded-[11px] bg-white/10 px-4 text-sm font-semibold transition hover:bg-white/15" style={{ color: theme.text }}>{children}</Link>;
}
