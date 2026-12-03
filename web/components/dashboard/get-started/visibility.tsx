"use client";

import { Icon } from "../../icons";
import { useL } from "./kit";

/** `weak` = started but not enough (yellow); not ok and not weak = missing (red). `onFix` opens a dialog to fill it in place; `fix` is a link for what cannot be done in a popup. */
export type Check = { ok: boolean; weak?: boolean; label: string; fix?: { href: string; label: string }; onFix?: () => void; fixLabel?: string };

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
        {checks.map((c) => {
          const bar = c.ok ? "bg-emerald-500" : c.weak ? "bg-amber-400" : "bg-red-500";
          return (
            <li key={c.label} className="relative flex items-center gap-2.5 overflow-hidden rounded-[12px] bg-surface py-2.5 pe-3 ps-4 text-sm ring-1 ring-line">
              <span className={`absolute inset-y-0 start-0 w-1.5 ${bar}`} aria-hidden />
              <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full ${c.ok ? "bg-emerald-600 text-white" : c.weak ? "bg-amber-400 text-white" : "bg-red-500 text-white"}`}>{c.ok ? <Icon name="check" className="h-3.5 w-3.5" /> : <span className="text-[11px] font-bold">!</span>}</span>
              <span className={`min-w-0 flex-1 ${c.ok ? "text-ink" : "font-semibold text-ink"}`}>{c.label}</span>
              {!c.ok && c.onFix ? <button type="button" onClick={c.onFix} className="shrink-0 rounded-full bg-amber-400 px-3.5 py-1.5 text-xs font-extrabold text-slate-900 shadow-sm transition hover:bg-amber-300 active:scale-95">{c.fixLabel ?? L("أكمل دلوقتي", "Complete now")}</button> : null}
              {!c.ok && !c.onFix && c.fix ? <a href={c.fix.href} target="_blank" rel="noopener noreferrer" className="shrink-0 rounded-full bg-amber-400 px-3.5 py-1.5 text-xs font-extrabold text-slate-900 shadow-sm transition hover:bg-amber-300">{c.fix.label}</a> : null}
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-xs text-muted">{L("ضغطة على «أكمل دلوقتي» بتفتحلك نافذة تكتب فيها الناقص، وبعد الحفظ بتتحدّث النقطة فوراً.", "«Complete now» opens a window where you add what is missing; after saving, the point updates right away.")}</p>
    </div>
  );
}
