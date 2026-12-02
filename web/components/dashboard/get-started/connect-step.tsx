"use client";

import { SocialWhyBanner } from "@/components/lawyer/banners";
import { useState } from "react";
import { api } from "@/lib/client";
import { POINT_PRICES } from "@/lib/pricing";
import { useApi } from "../../hooks";
import { useToast } from "../../toast";
import { Alert, ErrorText, Input, Loading } from "../../ui";
import { Icon } from "../../icons";
import { SaveBar, useL } from "./kit";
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
  const link = "inline-flex min-h-11 items-center gap-2 rounded-full bg-surface-2 px-4 text-sm font-semibold text-ink ring-1 ring-line transition hover:bg-surface";
  const lawyer = ctx.type === "LAWYER";
  const connect = lawyer ? "/dashboard/channels" : ctx.type === "CLINIC" ? "/dashboard/settings" : "/dashboard/ai?tab=channels";
  return (
    <div className="space-y-4">
      {lawyer ? <SocialWhyBanner /> : null}
      <Alert tone="blue">{lawyer ? L("اربط واتساب وفيسبوك وإنستجرام. البوت بالأزرار مجاني للمحامين.", "Connect WhatsApp, Facebook and Instagram. The button bot is free for lawyers.") : L("اربط واتساب وفيسبوك وإنستجرام عشان الرد الآلي يشتغل. الرد بالذكاء الاصطناعي بـ ١٠ قروش للرد (أو نقطة لكل ١٠ ردود).", "Connect WhatsApp, Facebook and Instagram so auto-replies can work. AI replies cost 0.10 EGP each (1 point per 10 replies).")}</Alert>
      <p className="rounded-[12px] bg-surface-2 p-3 text-xs text-muted ring-1 ring-line">{L("أزرار الرد السريع (زي «أيوه / لا شكراً» و«تمام / تعديل الطلب») بتظهر مع الردود على واتساب الرسمي وفيسبوك وإنستجرام وتيليجرام. على واتساب برقمك الخاص (QR) الردود بتوصل كنص عادي.", "Quick-reply buttons (like «Yes / No thanks» and «Confirm / Edit order») appear with replies on official WhatsApp, Facebook, Instagram and Telegram. On WhatsApp with your own number (QR) replies arrive as plain text.")}</p>
      <div className="flex flex-wrap gap-2"><a href={connect} target="_blank" rel="noopener" className={link}><Icon name="chat" className="h-4 w-4" />{L("اربط القنوات", "Connect channels")}</a><button type="button" onClick={() => void q.reload()} className={link}>{L("حدّث القائمة", "Refresh list")}</button></div>
      {!q.data ? (q.error ? <ErrorText error={q.error} /> : <Loading variant="detail" />) : q.data.channels.length === 0
        ? <Alert tone="amber">{L("لسه مفيش قناة مربوطة. اربط قناة بالزر فوق وارجع هنا لضبط الرد الآلي.", "No channel connected yet. Connect one with the button above and come back to set up auto-replies.")}</Alert>
        : q.data.channels.map((c) => <ChannelCard key={c.id} c={c} lawyer={q.data!.lawyer} onSaved={() => { void q.reload(); void ctx.markDone(); }} />)}
      <button type="button" onClick={() => void ctx.markDone()} className="min-h-11 rounded-full bg-ink px-5 text-sm font-semibold text-white">{L("تمام، خلصت", "Done, finish")}</button>
    </div>
  );
}

function ChannelCard({ c, lawyer, onSaved }: { c: Channel; lawyer: boolean; onSaved: () => void }) {
  const { L } = useL();
  const toast = useToast();
  const [d, setD] = useState<Draft>({ replyMode: c.replyMode || "OFF", commentMode: c.commentMode || "OFF", dmMode: c.dmMode || "OFF", stampText: c.stampText });
  const [saving, setSaving] = useState(false), [saved, setSaved] = useState(false), [err, setErr] = useState<unknown>(null);
  const comments = c.platform !== "WHATSAPP";
  const engine = lawyer ? "BOT" : "AI";
  const set = (k: keyof Draft, v: string) => { setD((x) => ({ ...x, [k]: v })); setSaved(false); };
  const uses = (m: string) => m === engine;
  const needsText = d.commentMode === "STAMP" || d.dmMode === "STAMP";
  const opts = (withFixed: boolean): [string, [string, string]][] => [["OFF", ["إيقاف", "Off"]], ...(withFixed ? [["STAMP", ["رد ثابت", "Fixed text"]] as [string, [string, string]]] : []), [engine, lawyer ? ["بوت بالأزرار (مجاني)", "Button bot (free)"] : ["ذكاء اصطناعي", "AI"]]];
  const save = async () => {
    setSaving(true); setErr(null);
    try { await api(`tenant/channels/${c.id}/automation`, { method: "PUT", body: d }); setSaved(true); toast(L("اتحفظ", "Saved")); onSaved(); } catch (e) { setErr(e); } finally { setSaving(false); }
  };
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
      {row(L("الرد على الرسائل", "Reply to messages"), "replyMode", false)}
      {comments ? row(L("الرد على التعليقات", "Reply to comments"), "commentMode", true) : null}
      {comments ? row(L("رسالة خاصة لمن علّق", "Private message to people who comment"), "dmMode", true) : null}
      {needsText ? <div className="space-y-1"><div className="text-sm font-semibold text-ink">{L("نص الرد الثابت", "Fixed reply text")}</div><Input value={d.stampText} maxLength={500} onChange={(e) => set("stampText", e.target.value)} placeholder={L("مثال: شكراً لتعليقك، راسلنا على الخاص", "Example: Thanks for your comment, message us privately")} /></div> : null}
      {usesAi ? <Alert tone="amber">{L(`الذكاء الاصطناعي بيخصم ${POINT_PRICES.message ?? 0.1} جنيه عن كل رد، من رصيدك.`, `AI replies are charged to your balance: ${POINT_PRICES.message ?? 0.1} EGP each.`)}</Alert> : null}
      {lawyer ? <Alert tone="blue">{L("البوت بالأزرار مجاني، ومفيش ذكاء اصطناعي للمحامين.", "The button bot is free; AI is not offered to law offices.")}</Alert> : null}
      <ErrorText error={err} />
      <SaveBar onSave={() => void save()} saving={saving} saved={saved} disabled={needsText && !d.stampText.trim()} />
    </div>
  );
}
