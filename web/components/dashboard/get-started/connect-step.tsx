"use client";

import { SocialWhyBanner } from "@/components/lawyer/banners";
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Picker } from "../ai-channels";
import { useAction } from "../../hooks";
import { useI18n } from "../../i18n-provider";
import { api } from "@/lib/client";
import { POINT_PRICES } from "@/lib/pricing";
import { useApi } from "../../hooks";
import { Alert, ErrorText, Input, Loading } from "../../ui";
import { Icon } from "../../icons";
import { useStepSave } from "./fields-step";
import { useL } from "./kit";
import { SavedChip } from "@/components/saved-chip";
import type { SaveStatus } from "@/lib/use-autosave";
import type { StepCtx } from "./fields-step";

type Channel = { id: string; platform: string; name: string; replyMode: string; commentMode: string; dmMode: string; stampText: string };
type Draft = { replyMode: string; commentMode: string; dmMode: string; stampText: string };
const PLATFORM: Record<string, [string, string]> = { FACEBOOK: ["فيسبوك", "Facebook"], INSTAGRAM: ["إنستجرام", "Instagram"], WHATSAPP: ["واتساب", "WhatsApp"] };

/**
 * The last step: connect WhatsApp, Facebook and Instagram, then choose for every connected screen how it answers messages, comments and the private message to commenters.
 * One engine per screen: AI (paid) or the free button chatbot (law offices only). Fixed text is free and has no engine.
 */
export function ConnectStep({ ctx }: { ctx: StepCtx }) {
  const { L } = useL();
  const q = useApi<{ lawyer: boolean; channels: Channel[] }>("tenant/channels");
  const lawyer = ctx.type === "LAWYER";
  useStepSave(ctx, async () => ((q.data?.channels.length ?? 0) > 0 ? true : "partial"));
  const router = useRouter();
  const sp = useSearchParams();
  const pendingId = sp.get("connect");
  const metaError = sp.get("metaError");
  const { t } = useI18n();
  const clinic = ctx.type === "CLINIC";
  // «اربط القنوات» goes straight to the Meta login (no detour through another screen); Meta sends the owner back here to pick the page / account
  const startMeta = useAction(async () => {
    try { sessionStorage.setItem("gs-meta-return", "/dashboard/start?tab=connect"); } catch { /* the return trip just lands on the channels screen */ }
    const r = await api<{ url: string }>(lawyer ? "lawyer/social/meta/start" : "store/ai/meta/start", { body: {} });
    window.location.assign(r.url);
  });
  const connect = lawyer ? "/dashboard/channels" : ctx.type === "CLINIC" ? "/dashboard/settings" : "/dashboard/ai?tab=channels";
  return (
    <div className="space-y-4">
      {lawyer ? <SocialWhyBanner /> : null}
      <Alert tone="blue">{lawyer ? L("اربط واتساب وفيسبوك وإنستجرام. البوت الذكي والبوستات اليومية مجانية للمحامين.", "Connect WhatsApp, Facebook and Instagram. The smart bot and the daily posts are free for lawyers.") : L("اربط واتساب وفيسبوك وإنستجرام عشان الرد الآلي يشتغل. الرد بالذكاء الاصطناعي بـ ١٠ قروش للرد (أو نقطة لكل ١٠ ردود).", "Connect WhatsApp, Facebook and Instagram so auto-replies can work. AI replies cost 0.10 EGP each (1 point per 10 replies).")}</Alert>
      <ErrorText error={startMeta.error} />
      {metaError ? <Alert tone="red">{t(`ai.metaError.${metaError}`)}</Alert> : null}
      {pendingId ? <Picker base={lawyer ? "lawyer/social" : "store/ai"} pendingId={pendingId} onDone={() => { router.replace("/dashboard/start?tab=connect"); void q.reload(); }} /> : null}
      <div className="flex flex-wrap items-center gap-3">
        {clinic
          ? <a href={connect} target="_blank" rel="noopener" className="inline-flex min-h-14 items-center gap-2.5 rounded-full bg-emerald-600 px-7 text-base font-extrabold text-white shadow-[0_12px_32px_-12px_rgba(5,150,105,.9)] ring-4 ring-emerald-500/20 transition hover:bg-emerald-700 active:scale-[.98]"><Icon name="chat" className="h-5 w-5" />{L("اربط القنوات", "Connect channels")}</a>
          : <button type="button" onClick={() => void startMeta.run()} disabled={startMeta.loading} className="inline-flex min-h-14 items-center gap-2.5 rounded-full bg-emerald-600 px-7 text-base font-extrabold text-white shadow-[0_12px_32px_-12px_rgba(5,150,105,.9)] ring-4 ring-emerald-500/20 transition hover:bg-emerald-700 active:scale-[.98] disabled:opacity-70"><Icon name="chat" className="h-5 w-5" />{startMeta.loading ? L("بنفتح فيسبوك…", "Opening Facebook…") : L("اربط القنوات", "Connect channels")}</button>}
        <button type="button" onClick={() => void q.reload()} className="inline-flex min-h-14 items-center gap-2 rounded-full border-2 border-emerald-600 bg-surface px-6 text-base font-bold text-emerald-700 transition hover:bg-emerald-50 active:scale-[.98]"><Icon name="check" className="h-5 w-5" />{L("حدّث القائمة", "Refresh list")}</button>
      </div>
      {!q.data ? (q.error ? <ErrorText error={q.error} /> : <Loading variant="detail" />) : q.data.channels.length === 0
        ? <Alert tone="amber">{L("لسه مفيش قناة مربوطة. اربط قناة بالزر فوق وارجع هنا لضبط الرد الآلي.", "No channel connected yet. Connect one with the button above and come back to set up auto-replies.")}</Alert>
        : q.data.channels.map((c) => <ChannelCard key={c.id} c={c} lawyer={q.data!.lawyer} onSaved={() => { void q.reload(); void ctx.markDone(); }} />)}
    </div>
  );
}

function ChannelCard({ c, lawyer, onSaved }: { c: Channel; lawyer: boolean; onSaved: () => void }) {
  const { L } = useL();
  const [d, setD] = useState<Draft>({ replyMode: c.replyMode || "OFF", commentMode: c.commentMode || "OFF", dmMode: c.dmMode || "OFF", stampText: c.stampText });
  const [status, setStatus] = useState<SaveStatus>("idle"), [err, setErr] = useState<unknown>(null);
  const comments = c.platform !== "WHATSAPP";
  // every change saves by itself (typing a moment after the last key); a change still waiting is sent when the screen closes
  const [waiting, setWaiting] = useState<{ draft: Draft; delay: number } | null>(null);
  const latest = useRef<Draft | null>(null);
  const send = async (next: Draft) => {
    setStatus("saving"); setErr(null);
    try { await api(`tenant/channels/${c.id}/automation`, { method: "PUT", body: next }); setStatus("saved"); onSaved(); } catch (e) { setErr(e); setStatus("error"); }
  };
  useEffect(() => {
    latest.current = waiting?.draft ?? null;
    if (!waiting) return;
    const id = setTimeout(() => { latest.current = null; setWaiting(null); void send(waiting.draft); }, waiting.delay);
    return () => clearTimeout(id);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting]);
  useEffect(() => () => { if (latest.current) void api(`tenant/channels/${c.id}/automation`, { method: "PUT", body: latest.current }).catch(() => undefined); }, [c.id]);
  const engine = lawyer ? "BOT" : "AI";
  const set = (k: keyof Draft, v: string) => {
    const next = { ...d, [k]: v };
    setD(next); setStatus("idle");
    // the fixed text is needed first
    setWaiting((next.commentMode === "STAMP" || next.dmMode === "STAMP") && !next.stampText.trim() ? null : { draft: next, delay: k === "stampText" ? 700 : 0 });
  };
  const uses = (m: string) => m === engine;
  const needsText = d.commentMode === "STAMP" || d.dmMode === "STAMP";
  const opts = (withFixed: boolean): [string, [string, string]][] => [["OFF", ["إيقاف", "Off"]], ...(withFixed ? [["STAMP", ["رد ثابت", "Fixed text"]] as [string, [string, string]]] : []), [engine, lawyer ? ["بوت بالأزرار (مجاني)", "Button bot (free)"] : ["ذكاء اصطناعي", "AI"]]];
  const row = (title: string, key: "replyMode" | "commentMode" | "dmMode", withFixed: boolean) => (
    <div className="space-y-1.5">
      <div className="text-sm font-semibold text-ink">{title}</div>
      <div className="flex flex-wrap gap-2">
        {opts(withFixed).map(([v, [ar, en]]) => (
          <button key={v} type="button" aria-pressed={d[key] === v} onClick={() => set(key, v)}
            className={`min-h-10 rounded-full px-4 text-sm font-semibold ring-1 transition ${d[key] === v ? "bg-ink text-white ring-ink" : "bg-surface-2 text-ink ring-line hover:bg-surface"}`}>{L(ar, en)}</button>
        ))}
      </div>
    </div>
  );
  const usesAi = !lawyer && [d.replyMode, d.commentMode, d.dmMode].some(uses);
  return (
    <div className="space-y-4 rounded-[16px] bg-surface-2 p-4 ring-1 ring-line">
      <div className="font-bold text-ink">{L(PLATFORM[c.platform]?.[0] ?? c.platform, PLATFORM[c.platform]?.[1] ?? c.platform)}{c.name ? ` · ${c.name}` : ""}</div>
      {[d.replyMode, d.commentMode, d.dmMode].every((m) => m === "OFF")
        ? <Alert tone="amber"><b>{L("الرد الآلي مقفول على القناة دي: مفيش أي رد هيتبعت لعملائك لحد ما تفعّله من تحت.", "Auto-reply is OFF on this channel: nothing is sent to your customers until you turn it on below.")}</b></Alert> : null}
      {row(L("الرد على الرسائل", "Reply to messages"), "replyMode", false)}
      {comments ? row(L("الرد على التعليقات", "Reply to comments"), "commentMode", true) : null}
      {comments ? row(L("رسالة خاصة لمن علّق", "Private message to people who comment"), "dmMode", true) : null}
      {needsText ? <div className="space-y-1"><div className="text-sm font-semibold text-ink">{L("نص الرد الثابت", "Fixed reply text")}</div><Input value={d.stampText} maxLength={500} onChange={(e) => set("stampText", e.target.value)} placeholder={L("مثال: شكراً لتعليقك، راسلنا على الخاص", "Example: Thanks for your comment, message us privately")} /></div> : null}
      {usesAi ? <Alert tone="amber">{L(`الذكاء الاصطناعي بيخصم ${POINT_PRICES.message ?? 0.1} جنيه عن كل رد، من رصيدك.`, `AI replies are charged to your balance: ${POINT_PRICES.message ?? 0.1} EGP each.`)}</Alert> : null}
      {lawyer ? <Alert tone="blue">{L("البوت الذكي والبوستات اليومية مجانية لمكتبك.", "The smart bot and the daily posts are free for your office.")}</Alert> : null}
      <ErrorText error={err} />
      <div className="flex justify-end"><SavedChip status={status} /></div>
    </div>
  );
}
