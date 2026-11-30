"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { useApi } from "@/components/hooks";
import { errText } from "@/components/dashboard/marketing/kit";
import { useToast } from "@/components/toast";
import { Alert, Badge, Button, Empty, ErrorText, Field, Input, Loading, Modal, PageHeader, Select } from "@/components/ui";
import { type Channel, TypeChips, typeLabel, useL } from "@/components/admin/outreach/kit";

const TONE: Record<string, "green" | "amber" | "red" | "slate"> = { CONNECTED: "green", CONNECTING: "amber", DISCONNECTED: "slate", BANNED: "red" };

export default function ChannelsPage() {
  const { L } = useL();
  const toast = useToast();
  const list = useApi<Channel[]>("platform/outreach/channels");
  const kill = useApi<{ on: boolean }>("platform/outreach/kill-switch");
  const [modal, setModal] = useState<"" | "new" | "edit" | "qr" | "meta">("");
  const [cur, setCur] = useState<Channel | null>(null);
  const channels = list.data ?? [];

  const toggleKill = async () => {
    try { await api("platform/outreach/kill-switch", { method: "POST", body: { on: !kill.data?.on } }); void kill.reload(); toast(kill.data?.on ? L("رجّعنا الإرسال", "Sending is allowed again") : L("اتوقف كل الإرسال", "All sending is stopped")); }
    catch (e) { toast(errText(e, L("فشل", "Failed")), { tone: "error" }); }
  };

  return (
    <>
      <PageHeader title={L("أرقام الواتساب", "WhatsApp numbers")} subtitle={L("كل رقم ليه نوع نشاط (أو أكتر). الرقم بيكلّم ويعرف عن أنواعه بس.", "Each number has one or more business types. A number talks to, and knows about, its own types only.")}
        actions={<div className="flex flex-wrap gap-2"><Button onClick={() => setModal("new")}>{L("رقم واتساب", "WhatsApp number")}</Button><Button variant="secondary" onClick={() => setModal("meta")}>{L("صفحة فيسبوك / إنستجرام", "Facebook / Instagram")}</Button></div>} />
      <div className={`mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[16px] p-3.5 ring-1 ${kill.data?.on ? "bg-red-50 ring-red-300" : "bg-surface ring-line"}`}>
        <div className="min-w-0"><p className="text-sm font-bold text-ink">{kill.data?.on ? L("الإرسال متوقف بالكامل", "All sending is stopped") : L("زر الإيقاف الطارئ", "Emergency stop")}</p><p className="text-xs text-muted">{L("بيوقف كل الحملات فوراً على كل الأرقام.", "Pauses every campaign on every number at once.")}</p></div>
        <Button variant={kill.data?.on ? "secondary" : "danger"} onClick={() => void toggleKill()}>{kill.data?.on ? L("رجّع الإرسال", "Allow sending") : L("أوقف كل شيء", "Stop everything")}</Button>
      </div>
      <ErrorText error={list.error} />
      {list.loading && !list.data ? <Loading variant="cards" /> : channels.length === 0 ? (
        <Empty title={L("مفيش أرقام لسه", "No numbers yet")}>{L("ضيف رقم واتساب (يفضل شريحة جديدة مخصصة) وامسح الـ QR من واتساب ← الأجهزة المرتبطة.", "Add a WhatsApp number (preferably a spare SIM) and scan the QR from WhatsApp → Linked devices.")}</Empty>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {channels.map((c) => (
            <div key={c.id} className="rounded-[18px] bg-surface p-4 ring-1 ring-line">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0"><p className="truncate text-[15px] font-semibold text-ink">{c.name}</p><p className="text-xs text-muted" dir="ltr">{c.kind === "WHATSAPP" ? (c.phone ? `+${c.phone}` : L("مش مربوط", "not linked")) : c.kind === "FACEBOOK" ? "Facebook" : "Instagram"}</p></div>
                <Badge tone={TONE[c.status] ?? "slate"}>{c.status === "CONNECTED" ? L("متصل", "Connected") : c.status === "CONNECTING" ? L("بيتصل", "Connecting") : c.status === "BANNED" ? L("محظور", "Banned") : L("مفصول", "Disconnected")}</Badge>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">{c.types.map((t) => <Badge key={t} tone="blue">{typeLabel(t, L)}</Badge>)}</div>
              <p className="mt-3 text-xs text-muted">{c.kind !== "WHATSAPP" ? L(`الردود على التعليقات: ${c.commentMode}`, `Comment replies: ${c.commentMode}`) : c.dailyLimit > 0 ? L(`النهاردة: ${c.sentToday} من ${c.dailyLimit}`, `Today: ${c.sentToday} of ${c.dailyLimit}`) : L(`النهاردة: ${c.sentToday} (من غير حد)`, `Today: ${c.sentToday} (no limit)`)}</p>
              {!c.disposable && <p className="mt-2 rounded-[10px] bg-amber-50 p-2 text-xs text-amber-800">{L("ده رقم أساسي: ممكن يتحظر لو اتبعت منه إعلانات. الأفضل شريحة مخصصة.", "This is a main number: it can be banned for sending ads. A spare SIM is safer.")}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                {c.kind === "WHATSAPP" && c.status !== "CONNECTED" && <Button size="sm" onClick={() => { setCur(c); setModal("qr"); }}>{L("اربط الرقم (QR)", "Link (QR)")}</Button>}
                <Button size="sm" variant="secondary" onClick={() => { setCur(c); setModal("edit"); }}>{L("تعديل", "Edit")}</Button>
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="mt-8"><RecentComments /></div>
      <MetaConnect open={modal === "meta"} onClose={() => setModal("")} onDone={() => { setModal(""); void list.reload(); }} />
      <NewChannel open={modal === "new"} onClose={() => setModal("")} onCreated={(c) => { setModal("qr"); setCur(c); void list.reload(); }} />
      {cur && <QrModal open={modal === "qr"} channel={cur} onClose={() => { setModal(""); void list.reload(); }} />}
      {cur && modal === "edit" && <EditChannel key={cur.id} open channel={cur} onClose={() => setModal("")} onSaved={() => { setModal(""); void list.reload(); }} />}
    </>
  );
}

function NewChannel({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (c: Channel) => void }) {
  const { L } = useL();
  const [name, setName] = useState(""), [types, setTypes] = useState<string[]>([]), [disposable, setDisposable] = useState(true), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const create = async () => {
    setBusy(true); setErr("");
    try {
      const r = await api<{ id: number }>("platform/outreach/channels", { method: "POST", body: { name, types, disposable } });
      const c = await api<Channel>(`platform/outreach/channels/${r.id}`);
      setName(""); setTypes([]); onCreated(c);
    } catch (e) { setErr(errText(e, L("فشل إنشاء الرقم", "Could not add the number"))); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title={L("رقم واتساب جديد", "New WhatsApp number")}>
      <div className="space-y-4">
        <Field label={L("اسم للرقم", "A name for it")}><Input value={name} placeholder={L("مثلاً: رقم المحامين", "e.g. Lawyers number")} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label={L("الأنواع اللي الرقم ده بيكلمها (واحد أو أكتر)", "Business types this number talks to (one or more)")} hint={L("المساعد مش هيخلط معلومات نوع تاني إلا لو اخترته هنا.", "The assistant never mixes in another type's knowledge unless you pick it here.")}><TypeChips value={types} onChange={setTypes} /></Field>
        <label className="flex min-h-11 items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 h-5 w-5 accent-[var(--brand)]" checked={disposable} onChange={(e) => setDisposable(e.target.checked)} />{L("ده رقم مخصص للإعلانات (شريحة جديدة)", "This is a spare number used for ads (a new SIM)")}</label>
        <Alert tone="amber">{L("واتساب مش رسمي: الرقم ممكن يتحظر. استخدم شريحة مخصصة وسخّن الرقم تدريجياً (الحد اليومي بيزيد لوحده).", "This is unofficial WhatsApp: a number can be banned. Use a spare SIM and warm it up slowly (the daily limit grows by itself).")}</Alert>
        {err && <Alert>{err}</Alert>}
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>{L("إلغاء", "Cancel")}</Button><Button onClick={() => void create()} loading={busy} disabled={!name.trim() || types.length === 0}>{L("إنشاء وربط", "Create and link")}</Button></div>
      </div>
    </Modal>
  );
}

/** Shows the QR and checks every few seconds until the phone is linked. */
function QrModal({ open, channel, onClose }: { open: boolean; channel: Channel; onClose: () => void }) {
  const { L } = useL();
  const [state, setState] = useState<{ status: string; qr?: string; pairingCode?: string; phone?: string | null } | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!open) return;
    let stop = false;
    const tick = async () => {
      try { const r = await api<{ status: string; qr?: string; pairingCode?: string; phone?: string | null }>(`platform/outreach/channels/${channel.id}/qr`); if (!stop) { setState(r); setErr(""); } }
      catch (e) { if (!stop) setErr(errText(e, L("خدمة الربط مش بترد", "The link service is not answering"))); }
    };
    void tick();
    const t = setInterval(() => void tick(), 6000);
    return () => { stop = true; clearInterval(t); };
  }, [open, channel.id, L]);
  const connected = state?.status === "CONNECTED";
  return (
    <Modal open={open} onClose={onClose} title={L(`ربط ${channel.name}`, `Link ${channel.name}`)}>
      <div className="space-y-4 text-center">
        {connected ? <Alert tone="green">{L("الرقم اتربط ✔", "The number is linked ✔")} {state?.phone ? `+${state.phone}` : ""}</Alert> : (
          <>
            <p className="text-sm text-muted">{L("افتح واتساب على الموبايل ← الأجهزة المرتبطة ← ربط جهاز، وامسح الكود:", "On the phone open WhatsApp → Linked devices → Link a device, then scan:")}</p>
            {/* eslint-disable-next-line @next/next/no-img-element -- a one-off data: URL from the link service */}
            {state?.qr ? <img src={state.qr} alt="QR" className="mx-auto aspect-square w-full max-w-64 rounded-[14px] bg-white p-2" /> : <p className="py-8 text-sm text-muted">{L("بجهّز الكود…", "Preparing the code…")}</p>}
            {state?.pairingCode && <p className="text-sm">{L("أو اكتب الكود ده في واتساب:", "Or enter this code in WhatsApp:")} <b dir="ltr" className="tnum tracking-widest">{state.pairingCode}</b></p>}
          </>
        )}
        {err && <Alert>{err}</Alert>}
        <Button onClick={onClose}>{connected ? L("تمام", "Done") : L("إغلاق", "Close")}</Button>
      </div>
    </Modal>
  );
}

function EditChannel({ open, channel, onClose, onSaved }: { open: boolean; channel: Channel; onClose: () => void; onSaved: () => void }) {
  const { L } = useL();
  const toast = useToast();
  const [comment, setComment] = useState(channel.commentMode), [name, setName] = useState(channel.name), [types, setTypes] = useState(channel.types), [cap, setCap] = useState(channel.dailyCap == null ? "" : String(channel.dailyCap)), [mode, setMode] = useState(channel.replyMode);
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const save = async () => {
    setBusy(true); setErr("");
    try { await api(`platform/outreach/channels/${channel.id}`, { method: "PATCH", body: { name, types, dailyCap: cap === "" ? null : Number(cap), replyMode: mode, ...(channel.kind !== "WHATSAPP" && { commentMode: comment }) } }); toast(L("اتحفظ", "Saved")); onSaved(); }
    catch (e) { setErr(errText(e, L("فشل الحفظ", "Could not save"))); } finally { setBusy(false); }
  };
  const disconnect = async () => { try { await api(`platform/outreach/channels/${channel.id}/disconnect`, { method: "POST" }); onSaved(); } catch (e) { setErr(errText(e, L("فشل", "Failed"))); } };
  const remove = async () => { try { await api(`platform/outreach/channels/${channel.id}`, { method: "DELETE" }); onSaved(); } catch (e) { setErr(errText(e, L("مقدرتش أمسح", "Could not delete"))); } };
  return (
    <Modal open={open} onClose={onClose} title={L("تعديل الرقم", "Edit number")}>
      <div className="space-y-4">
        <Field label={L("الاسم", "Name")}><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label={L("الأنواع", "Types")}><TypeChips value={types} onChange={setTypes} /></Field>
        {channel.kind !== "WHATSAPP" && <Field label={L("الرد على التعليقات (بيذكر السعر دايماً)", "Comment replies (always states the price)")}><Select value={comment} onChange={(e) => setComment(e.target.value)}><option value="OFF">{L("بدون", "Off")}</option><option value="STAMP">{L("ختم ثابت", "Fixed stamp")}</option><option value="BOT">{L("بوت (مجاني)", "Bot (free)")}</option><option value="AI">AI</option></Select></Field>}
        {channel.kind === "WHATSAPP" && <Field label={L("الحد اليومي", "Daily limit")} hint={L("فاضي = بيزيد تدريجي من 10 لـ 100. صفر = من غير حد.", "Empty = grows from 10 to 100. 0 = no limit.")}><Input type="number" inputMode="numeric" min={0} max={1000} value={cap} onChange={(e) => setCap(e.target.value)} /></Field>}
        <Field label={L("الرد على الرسائل الواردة", "Replies to incoming messages")} hint={L("بوت بأزرار مجاني، أو ذكاء اصطناعي بتحكم صارم في الأسعار والأنواع. «بدون» = الرسائل بتستنى في الصندوق.", "A free numbered-menu bot, or the AI with strict price and type checks. Off = messages wait in the inbox.")}>
          <Select value={mode} onChange={(e) => setMode(e.target.value)}><option value="OFF">{L("بدون رد آلي", "No automatic reply")}</option><option value="AI">{L("ذكاء اصطناعي", "AI")}</option><option value="BOT">{L("بوت بأزرار (مجاني)", "Button bot (free)")}</option></Select>
        </Field>
        {err && <Alert>{err}</Alert>}
        <div className="flex flex-wrap justify-between gap-2">
          <div className="flex gap-2">{channel.status === "CONNECTED" && <Button variant="secondary" onClick={() => void disconnect()}>{L("فصل", "Disconnect")}</Button>}<Button variant="ghost" onClick={() => void remove()}>{L("مسح", "Delete")}</Button></div>
          <div className="flex gap-2"><Button variant="secondary" onClick={onClose}>{L("إلغاء", "Cancel")}</Button><Button onClick={() => void save()} loading={busy} disabled={types.length === 0 || !name.trim()}>{L("حفظ", "Save")}</Button></div>
        </div>
      </div>
    </Modal>
  );
}

type CommentRow = { id: number; channelName: string; platform: string; authorName: string | null; text: string; publicReply: string | null; mode: string; createdAt: string };

/** Comments the pages answered by themselves, with the public reply (which always states the price). */
function RecentComments() {
  const { L, locale } = useL();
  const res = useApi<{ data: CommentRow[] }>("platform/outreach/comments?size=10");
  const rows = res.data?.data ?? [];
  if (rows.length === 0) return null;
  return (
    <section>
      <h2 className="mb-2 font-display text-lg font-semibold text-ink">{L("آخر تعليقات اتردّ عليها", "Recent comments answered")}</h2>
      <ul className="space-y-2">{rows.map((r) => (
        <li key={r.id} className="rounded-[14px] bg-surface p-3 text-sm ring-1 ring-line">
          <div className="flex flex-wrap items-center gap-2"><Badge tone="slate">{r.platform === "FACEBOOK" ? "Facebook" : "Instagram"}</Badge><b className="text-ink">{r.authorName ?? "—"}</b><span className="ms-auto text-xs text-muted">{new Date(r.createdAt).toLocaleString(locale === "ar" ? "ar-EG" : "en-GB")}</span></div>
          <p className="mt-1 text-muted" dir="auto">{r.text}</p>
          <p className="mt-1 rounded-[10px] bg-surface-2 p-2 text-ink" dir="auto">↳ {r.publicReply}</p>
        </li>))}
      </ul>
    </section>
  );
}

function MetaConnect({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const { L } = useL();
  const [kind, setKind] = useState("FACEBOOK"), [id, setId] = useState(""), [token, setToken] = useState(""), [name, setName] = useState(""), [types, setTypes] = useState<string[]>([]), [comment, setComment] = useState("BOT"), [reply, setReply] = useState("BOT");
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const go = async () => {
    setBusy(true); setErr("");
    try { await api("platform/outreach/channels/meta", { method: "POST", body: { kind, externalId: id.trim(), token: token.trim(), name, types, commentMode: comment, replyMode: reply } }); setId(""); setToken(""); setName(""); setTypes([]); onDone(); }
    catch (e) { setErr(errText(e, L("مقدرتش أربط الصفحة", "Could not connect"))); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title={L("ربط صفحة فيسبوك أو حساب إنستجرام", "Connect a Facebook page or Instagram account")}>
      <div className="space-y-4">
        <Alert tone="amber">{L("الصفحة بترد بس على اللي كتبلها أو علّق (مفيش رسائل باردة). لازم تفعّل الـ webhook من تطبيق ميتا عشان توصل الرسائل والتعليقات.", "A page only answers people who wrote to it or commented (no cold messages). The Meta app's webhook must deliver its messages and comments.")}</Alert>
        <Field label={L("النوع", "Kind")}><Select value={kind} onChange={(e) => setKind(e.target.value)}><option value="FACEBOOK">Facebook</option><option value="INSTAGRAM">Instagram</option></Select></Field>
        <Field label={L("رقم الصفحة / الحساب (ID)", "Page / account ID")}><Input inputMode="numeric" dir="ltr" value={id} onChange={(e) => setId(e.target.value)} /></Field>
        <Field label={L("Page access token", "Page access token")}><Input type="password" dir="ltr" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} /></Field>
        <Field label={L("اسم (اختياري)", "Name (optional)")}><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label={L("الأنواع اللي الصفحة بتكلمها", "Business types this page talks to")}><TypeChips value={types} onChange={setTypes} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={L("الرد على التعليقات", "Comment replies")}><Select value={comment} onChange={(e) => setComment(e.target.value)}><option value="OFF">{L("بدون", "Off")}</option><option value="STAMP">{L("ختم ثابت", "Fixed stamp")}</option><option value="BOT">{L("بوت (مجاني)", "Bot (free)")}</option><option value="AI">AI</option></Select></Field>
          <Field label={L("الرد على الرسائل", "Message replies")}><Select value={reply} onChange={(e) => setReply(e.target.value)}><option value="OFF">{L("بدون", "Off")}</option><option value="BOT">{L("بوت (مجاني)", "Bot (free)")}</option><option value="AI">AI</option></Select></Field>
        </div>
        {err && <Alert>{err}</Alert>}
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>{L("إلغاء", "Cancel")}</Button><Button onClick={() => void go()} loading={busy} disabled={!id.trim() || token.trim().length < 20 || types.length === 0}>{L("ربط", "Connect")}</Button></div>
      </div>
    </Modal>
  );
}
