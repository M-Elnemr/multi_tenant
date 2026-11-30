"use client";

import { useState } from "react";
import { api } from "@/lib/client";
import { useApi } from "../../hooks";
import { errText } from "../../dashboard/marketing/kit";
import { Alert, Button, Field, Modal, Select, Textarea } from "../../ui";
import { type Channel, typeLabel, useL } from "./kit";

type Preview = { selected: number; eligible: number; skipped: Record<string, number>; samples: string[]; problem: string | null; estimatedMinutes: number };

const CHIPS = ["{name}", "{city}", "{governorate}", "{type}", "{category}", "{أهلاً|مرحباً|السلام عليكم}"];

/**
 * The manual send step. Nothing leaves until "Start sending": first a preview of who will be skipped and why (already messaged, wrong type for the number, no mobile,
 * opted out) and three sample messages. One ad per number, ever: the skipped ones are the same dimmed rows you see in the groups.
 */
export function SendModal({ open, onClose, count, ids, groupId, filter, onStarted }: { open: boolean; onClose: () => void; count: number; ids: number[]; groupId?: number; filter: Record<string, string> | null; onStarted: (campaignId: number) => void }) {
  const { L } = useL();
  const channels = useApi<Channel[]>(open ? "platform/outreach/channels" : null);
  const usable = (channels.data ?? []).filter((c) => c.status === "CONNECTED");
  const [channelPick, setChannelPick] = useState("");
  const [edited, setEdited] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [shown, setShown] = useState<{ key: string; data: Preview } | null>(null);
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  // a single connected number is chosen for you; the text starts from a suggestion until you edit it
  const channelId = channelPick || (usable.length === 1 ? String(usable[0].id) : "");
  const channel = usable.find((c) => String(c.id) === channelId);
  const onlyLawyers = !!channel && channel.types.every((t) => t === "LAWYER");
  const starter = `{أهلاً|مرحباً|السلام عليكم} {name} 👋\n${L("بنوفر لـ{type} منصة مجانية لإدارة الشغل واستقبال العملاء.", "We offer a free platform to run your work and get clients.")}\n${L("جرّب التسجيل مجاناً:", "Try it free:")} ${onlyLawyers ? "https://elmustashar.net/register" : "https://elmanassa.shop/register"}`;
  const template = edited ?? (channel ? starter : "");
  // the preview only counts while the number and the text are the ones it was made for
  const key = `${channelId}|${template}`;
  const preview = shown && shown.key === key ? shown.data : null;

  // explicit ids send exactly those; "all matching" sends the filter (inside the group, when there is one)
  const body = () => ({ channelId: Number(channelId), template, name: name || undefined, ...(filter ? { filter, groupId } : { ids }) });
  const check = async () => {
    setBusy(true); setErr("");
    try { setShown({ key, data: await api<Preview>("platform/outreach/campaigns/preview", { method: "POST", body: body() }) }); }
    catch (e) { setErr(errText(e, L("مقدرتش أعمل معاينة", "Could not preview"))); } finally { setBusy(false); }
  };
  const start = async () => {
    setBusy(true); setErr("");
    try { const r = await api<{ id: number }>("platform/outreach/campaigns", { method: "POST", body: body() }); onStarted(r.id); }
    catch (e) { setErr(errText(e, L("مقدرتش أبدأ الحملة", "Could not start the campaign"))); } finally { setBusy(false); }
  };
  const why: Record<string, string> = {
    ALREADY_MESSAGED: L("اتبعتله رسالة قبل كده", "already messaged"), OPTED_OUT: L("طلب التوقف", "asked to stop"), NO_MOBILE: L("مفيش موبايل", "no mobile number"),
    TYPE_MISMATCH: L("نوعه مش من أنواع الرقم ده", "type not handled by this number"), ALREADY_QUEUED: L("مستني في حملة تانية", "waiting in another campaign"), DUPLICATE_NUMBER: L("نفس الرقم مكرر", "duplicate number"),
  };
  const skippedTotal = preview ? Object.values(preview.skipped).reduce((a, b) => a + b, 0) : 0;

  return (
    <Modal open={open} onClose={onClose} title={L(`إرسال رسالة لـ ${count}`, `Send a message to ${count}`)} wide>
      <div className="space-y-4">
        {channels.data && usable.length === 0 && <Alert tone="amber">{L("مفيش رقم واتساب متصل. اربط رقم من صفحة «أرقام الواتساب» الأول.", "No WhatsApp number is connected. Link one on the WhatsApp numbers page first.")}</Alert>}
        <Field label={L("ابعت من الرقم", "Send from")}>
          <Select value={channelId} onChange={(e) => setChannelPick(e.target.value)}>
            <option value="">{L("— اختار —", "— pick —")}</option>
            {usable.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.types.map((t) => typeLabel(t, L)).join("، ")}</option>)}
          </Select>
        </Field>
        <Field label={L("نص الرسالة", "Message")} hint={L("{name} بيتبدل باسم كل نشاط. {أ|ب|ج} كل واحد ياخد كلمة مختلفة. سطر «إيقاف الرسائل» بيتضاف تلقائي. رابط واحد بس.", "{name} is replaced per business. {a|b|c} gives each a different wording. The stop-messages line is added automatically. One link only.")}>
          <Textarea rows={6} value={template} onChange={(e) => setEdited(e.target.value)} />
        </Field>
        <div className="flex flex-wrap gap-2">{CHIPS.map((c) => <button key={c} type="button" onClick={() => setEdited(`${template}${template && !template.endsWith(" ") && !template.endsWith("\n") ? " " : ""}${c}`)} className="min-h-11 rounded-full bg-surface-2 px-3 text-xs font-semibold text-ink ring-1 ring-line" dir="auto">{c}</button>)}</div>
        <Field label={L("اسم الحملة (اختياري)", "Campaign name (optional)")}><input className="min-h-11 w-full rounded-[10px] bg-surface px-3 text-sm ring-1 ring-line" value={name} onChange={(e) => setName(e.target.value)} /></Field>

        {preview && (
          <div className="space-y-3 rounded-[16px] bg-surface-2 p-3.5">
            <p className="text-sm font-bold text-ink">{L(`هيتبعت لـ ${preview.eligible} من ${preview.selected}`, `Will be sent to ${preview.eligible} of ${preview.selected}`)}</p>
            {skippedTotal > 0 && <ul className="space-y-0.5 text-xs text-muted">{Object.entries(preview.skipped).map(([k, n]) => <li key={k}>• {n} — {why[k] ?? k}</li>)}</ul>}
            {preview.samples.map((s, i) => <div key={i} className="whitespace-pre-wrap rounded-[14px] bg-[#dcf8c6] p-3 text-[13px] text-black" dir="auto">{s}</div>)}
            {preview.problem && <Alert tone="red">{L("النص مش مسموح:", "The text is not allowed:")} {preview.problem}. {L("رابط واحد بس، من غير صياح أو إيموجي مكرر.", "One link, no shouting, no repeated emoji.")}</Alert>}
            <p className="text-xs text-muted">{L(`هيتبعت بالراحة زي إنسان (5 لـ 15 ثانية بين كل رسالة) ولا يتبعت بالليل (10م–8ص). المدة التقريبية ${Math.max(1, preview.estimatedMinutes)} دقيقة${channel && channel.dailyLimit > 0 ? `، والحد اليومي للرقم ${channel.dailyLimit}` : ""}.`, `Sent slowly like a person (5–15 s apart), never at night (10 pm–8 am). About ${Math.max(1, preview.estimatedMinutes)} minute(s)${channel && channel.dailyLimit > 0 ? `; this number's daily limit is ${channel.dailyLimit}` : ""}.`)}</p>
          </div>
        )}
        {err && <Alert>{err}</Alert>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>{L("إلغاء", "Cancel")}</Button>
          <Button variant={preview ? "secondary" : "primary"} onClick={() => void check()} loading={busy && !preview} disabled={!channelId || !template.trim()}>{L("معاينة", "Preview")}</Button>
          {preview && preview.eligible > 0 && !preview.problem && <Button onClick={() => void start()} loading={busy}>{L(`ابدأ الإرسال لـ ${preview.eligible}`, `Start sending to ${preview.eligible}`)}</Button>}
        </div>
      </div>
    </Modal>
  );
}
