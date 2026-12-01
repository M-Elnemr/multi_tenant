"use client";

import { Alert } from "../../ui";
import { Icon } from "../../icons";
import { useL } from "./kit";
import type { StepCtx } from "./fields-step";

/** The last step: connect WhatsApp and social media, then choose how each connected screen answers. (Per-screen automation settings arrive in the next release of this screen.) */
export function ConnectStep({ ctx }: { ctx: StepCtx }) {
  const { L } = useL();
  const link = "inline-flex min-h-11 items-center gap-2 rounded-full bg-surface-2 px-4 text-sm font-semibold text-ink ring-1 ring-line transition hover:bg-surface";
  const lawyer = ctx.type === "LAWYER";
  return (
    <div className="space-y-4">
      <Alert tone="blue">{lawyer ? L("اربط واتساب وفيسبوك وإنستجرام. البوت بالأزرار مجاني للمحامين.", "Connect WhatsApp, Facebook and Instagram. The button bot is free for lawyers.") : L("اربط واتساب وفيسبوك وإنستجرام عشان الرد الآلي يشتغل.", "Connect WhatsApp, Facebook and Instagram so auto-replies can work.")}</Alert>
      <div className="flex flex-wrap gap-2">
        <a href={lawyer ? "/dashboard/channels" : "/dashboard/ai?tab=channels"} target="_blank" rel="noopener" className={link}><Icon name="chat" className="h-4 w-4" />{L("اربط القنوات", "Connect channels")}</a>
        {!lawyer && ctx.type !== "CLINIC" ? <a href="/dashboard/ai?tab=settings" target="_blank" rel="noopener" className={link}><Icon name="sparkles" className="h-4 w-4 text-amber-600" />{L("إعدادات البائع الذكي", "AI seller settings")}</a> : null}
      </div>
      <button type="button" onClick={() => void ctx.markDone()} className="min-h-11 rounded-full bg-ink px-5 text-sm font-semibold text-white">{L("تمام، خلصت", "Done, finish")}</button>
    </div>
  );
}
