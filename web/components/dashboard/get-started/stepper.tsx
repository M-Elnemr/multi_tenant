"use client";

import { Icon } from "../../icons";
import { cx } from "../../ui";
import { useL } from "./kit";

export type StepPill = { key: string; title: string; state: "done" | "skipped" | "todo" };

/**
 * The row of steps: tap any step to jump to it. Done steps are green with a tick, skipped ones are dashed, the open one is dark. On a phone the row scrolls sideways and keeps the
 * open step in view.
 */
export function Stepper({ steps, current, onPick }: { steps: StepPill[]; current: string; onPick: (key: string) => void }) {
  const { L } = useL();
  const at = steps.findIndex((x) => x.key === current);
  const nextKey = at >= 0 ? steps[at + 1]?.key : undefined;   // the step to go to next is green
  const done = steps.filter((s) => s.state === "done").length;
  return (
    <div>
      <div className="mb-2 flex items-center justify-between text-xs font-semibold text-muted">
        <span>{L(`${done} من ${steps.length} خطوات مكتملة`, `${done} of ${steps.length} steps complete`)}</span>
        <span className="tnum">{Math.round((done / Math.max(1, steps.length)) * 100)}%</span>
      </div>
      <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-[linear-gradient(90deg,#f59e0b,#ef4444)] transition-all duration-500" style={{ width: `${(done / Math.max(1, steps.length)) * 100}%` }} /></div>
      <ol className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-2" aria-label={L("خطوات البداية", "Getting started steps")}>
        {steps.map((s, i) => {
          const on = s.key === current, nxt = !on && s.key === nextKey;
          return (
            <li key={s.key} className="shrink-0">
              <button type="button" onClick={() => onPick(s.key)} aria-current={on ? "step" : undefined} ref={(el) => { if (on && el) el.scrollIntoView({ inline: "center", block: "nearest" }); }}
                className={cx("flex min-h-11 items-center gap-2 rounded-full px-3.5 text-sm font-semibold ring-1 transition",
                  on ? "bg-ink text-white ring-ink" : nxt ? "bg-emerald-500 text-white ring-emerald-600 shadow-[0_0_0_4px_rgb(16_185_129/.2)]" : s.state === "done" ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : s.state === "skipped" ? "bg-surface text-muted border border-dashed ring-line" : "bg-surface text-ink ring-line hover:bg-surface-2")}>
                <span className={cx("grid h-6 w-6 place-items-center rounded-full text-[11px] font-bold", on || nxt ? "bg-white/20" : s.state === "done" ? "bg-emerald-600 text-white" : "bg-surface-2")}>
                  {s.state === "done" && !nxt ? <Icon name="check" className="h-3.5 w-3.5" /> : i + 1}
                </span>
                <span className="whitespace-nowrap">{s.title}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
