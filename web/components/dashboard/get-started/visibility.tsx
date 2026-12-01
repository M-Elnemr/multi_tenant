"use client";

import { Icon } from "../../icons";
import { useL } from "./kit";

export type Check = { ok: boolean; label: string; fix?: { href: string; label: string } };

/** A short list of what makes the business easy to find (Google, the directory), each item ticked or with a link to fix it, and a percentage. */
export function VisibilityChecklist({ title, checks }: { title: string; checks: Check[] }) {
  const { L } = useL();
  const done = checks.filter((c) => c.ok).length, pct = Math.round((done / Math.max(1, checks.length)) * 100);
  return (
    <div className="rounded-[16px] bg-surface-2 p-4 ring-1 ring-line">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="font-display text-base font-semibold text-ink">{title}</h3>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold tnum ${pct >= 80 ? "bg-emerald-100 text-emerald-800" : pct >= 50 ? "bg-amber-100 text-amber-800" : "bg-red-100 text-red-800"}`}>{pct}%</span>
      </div>
      <ul className="space-y-2">
        {checks.map((c) => (
          <li key={c.label} className="flex items-start gap-2.5 text-sm">
            <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full ${c.ok ? "bg-emerald-600 text-white" : "bg-surface text-faint ring-1 ring-line"}`}>{c.ok ? <Icon name="check" className="h-3.5 w-3.5" /> : null}</span>
            <span className={`min-w-0 flex-1 ${c.ok ? "text-ink" : "text-muted"}`}>{c.label}</span>
            {!c.ok && c.fix ? <a href={c.fix.href} target="_blank" rel="noopener noreferrer" className="shrink-0 text-xs font-semibold text-brand underline-offset-2 hover:underline">{c.fix.label}</a> : null}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted">{L("القائمة دي بتتحدّث لما ترجع للخطوة.", "This list updates when you return to the step.")}</p>
    </div>
  );
}
