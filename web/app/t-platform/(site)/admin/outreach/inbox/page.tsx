"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import { useApi } from "@/components/hooks";
import { errText } from "@/components/dashboard/marketing/kit";
import { useToast } from "@/components/toast";
import { Alert, Badge, Button, Empty, ErrorText, Loading, PageHeader, Pager, Select, Textarea, cx } from "@/components/ui";
import { type Paged, TypeSelect, typeLabel, useL } from "@/components/admin/outreach/kit";

type Tag = { id: number; name: string; color: string; uses?: number };
type Conv = { id: number; channelName: string; platform: string; name: string | null; type: string; lastText: string | null; lastAt: string; unread: number; handler: string; needsHuman: boolean; status: string; tags: Tag[]; externalId: string };
type Msg = { id: number; direction: "IN" | "OUT"; sender: string; text: string | null; createdAt: string };
type Thread = Conv & { messages: Msg[] };
const TAG_TONE: Record<string, "blue" | "green" | "amber" | "red" | "slate"> = { blue: "blue", green: "green", amber: "amber", red: "red", slate: "slate", violet: "blue" };

export default function InboxPage() {
  const { L, locale } = useL();
  const [platform, setPlatform] = useState(""), [type, setType] = useState(""), [tag, setTag] = useState(""), [unread, setUnread] = useState(false), [human, setHuman] = useState(false), [closed, setClosed] = useState(false);
  const [q, setQ] = useState(""), [qLive, setQLive] = useState(""), [page, setPage] = useState(1);
  const [sel, setSel] = useState<number | null>(null);
  useEffect(() => { const t = setTimeout(() => { setQ(qLive); setPage(1); }, 350); return () => clearTimeout(t); }, [qLive]);
  const tags = useApi<Tag[]>("platform/outreach/tags");
  const qs = new URLSearchParams({ page: String(page), size: "30", status: closed ? "CLOSED" : "OPEN", ...(platform && { platform }), ...(type && { type }), ...(tag && { tag }), ...(q && { q }), ...(unread && { unread: "true" }), ...(human && { needsHuman: "true" }) }).toString();
  const list = useApi<Paged<Conv>>(`platform/outreach/inbox?${qs}`);
  const { reload } = list;
  useEffect(() => { const t = setInterval(() => void reload(), 8000); return () => clearInterval(t); }, [reload]);
  const rows = list.data?.data ?? [];
  const ago = (iso: string) => new Date(iso).toLocaleString(locale === "ar" ? "ar-EG" : "en-GB", { hour: "2-digit", minute: "2-digit", day: "numeric", month: "short" });
  const platformName = (p: string) => (p === "WHATSAPP" ? "WhatsApp" : p === "FACEBOOK" ? "Messenger" : "Instagram");

  return (
    <>
      <div className={cx(sel !== null && "max-lg:hidden")}>
        <PageHeader title={L("صندوق الرسائل", "Inbox")} subtitle={L("كل الرسائل من كل الأرقام والصفحات في مكان واحد.", "Every message from every number and page in one place.")} />
        <div className="mb-3 flex gap-2 overflow-x-auto pb-1" role="group" aria-label={L("المنصة", "Platform")}>
          {[["", L("الكل", "All")], ["WHATSAPP", "WhatsApp"], ["FACEBOOK", "Messenger"], ["INSTAGRAM", "Instagram"]].map(([k, label]) => (
            <button key={k} onClick={() => { setPlatform(k); setPage(1); }} className={cx("min-h-11 shrink-0 rounded-full px-4 text-sm font-bold", platform === k ? "bg-ink text-white" : "bg-surface-2 text-ink")}>{label}</button>
          ))}
        </div>
        <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <input className="col-span-2 min-h-11 rounded-[10px] bg-surface px-3 text-sm ring-1 ring-line" value={qLive} placeholder={L("ابحث بالاسم أو الرقم أو الرسالة", "Search name, number or message")} onChange={(e) => setQLive(e.target.value)} />
          <TypeSelect value={type} onChange={(v) => { setType(v); setPage(1); }} />
          <Select value={tag} onChange={(e) => { setTag(e.target.value); setPage(1); }} aria-label={L("الوسم", "Tag")}><option value="">{L("كل الوسوم", "All tags")}</option>{(tags.data ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>
        </div>
        <div className="mb-3 flex flex-wrap gap-2 text-sm">
          <button onClick={() => { setUnread(!unread); setPage(1); }} aria-pressed={unread} className={cx("min-h-11 rounded-full px-4 font-semibold ring-1", unread ? "bg-brand text-white ring-brand" : "bg-surface ring-line")}>{L("غير مقروء", "Unread")}</button>
          <button onClick={() => { setHuman(!human); setPage(1); }} aria-pressed={human} className={cx("min-h-11 rounded-full px-4 font-semibold ring-1", human ? "bg-red-600 text-white ring-red-600" : "bg-surface ring-line")}>{L("يحتاج رد بشري", "Needs a person")}</button>
          <button onClick={() => { setClosed(!closed); setPage(1); }} aria-pressed={closed} className={cx("min-h-11 rounded-full px-4 font-semibold ring-1", closed ? "bg-ink text-white ring-ink" : "bg-surface ring-line")}>{L("المغلقة", "Closed")}</button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_1fr]">
        <div className={cx(sel !== null && "max-lg:hidden")}>
          <ErrorText error={list.error} />
          {list.loading && !list.data ? <Loading variant="list" /> : rows.length === 0 ? <Empty title={L("مفيش رسائل", "No conversations")}>{L("الردود على الإعلانات هتظهر هنا.", "Replies to your ads will show up here.")}</Empty> : (
            <>
              <ul className="space-y-2">
                {rows.map((c) => (
                  <li key={c.id}>
                    <button onClick={() => setSel(c.id)} className={cx("block w-full rounded-[14px] p-3 text-start ring-1 transition", sel === c.id ? "bg-brand/5 ring-brand" : "bg-surface ring-line hover:bg-surface-2")}>
                      <span className="flex items-center gap-2">
                        {c.unread > 0 && <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-brand" aria-label={L("غير مقروء", "unread")} />}
                        <b className="min-w-0 flex-1 truncate text-[14px] text-ink">{c.name ?? `+${c.externalId}`}</b>
                        <span className="shrink-0 text-[11px] text-muted">{ago(c.lastAt)}</span>
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-muted" dir="auto">{c.lastText}</span>
                      <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <Badge tone="slate">{platformName(c.platform)}</Badge>
                        <Badge tone="blue">{typeLabel(c.type, L)}</Badge>
                        {c.needsHuman && <Badge tone="red">{L("يحتاج رد", "Needs a person")}</Badge>}
                        {c.handler === "HUMAN" && !c.needsHuman && <Badge tone="amber">{L("أنا بكلمه", "You")}</Badge>}
                        {c.tags.map((t) => <Badge key={t.id} tone={TAG_TONE[t.color] ?? "slate"}>{t.name}</Badge>)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <Pager meta={list.data?.meta} onPage={setPage} />
            </>
          )}
        </div>
        <div className={cx(sel === null && "max-lg:hidden")}>
          {sel === null ? <div className="hidden rounded-[18px] bg-surface p-10 text-center text-sm text-muted ring-1 ring-line lg:block">{L("اختار محادثة", "Pick a conversation")}</div> : <ThreadView key={sel} id={sel} tags={tags.data ?? []} onBack={() => setSel(null)} onChanged={() => void reload()} />}
        </div>
      </div>
    </>
  );
}

function ThreadView({ id, tags, onBack, onChanged }: { id: number; tags: Tag[]; onBack: () => void; onChanged: () => void }) {
  const { L, locale } = useL();
  const toast = useToast();
  const t = useApi<Thread>(`platform/outreach/inbox/${id}`);
  const { reload } = t;
  useEffect(() => { const i = setInterval(() => void reload(), 6000); return () => clearInterval(i); }, [reload]);
  const [text, setText] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const count = t.data?.messages.length ?? 0;
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [count]);
  const act = async (path: string, body?: unknown) => {
    setErr("");
    try { await api(`platform/outreach/inbox/${id}/${path}`, { method: path === "tags" ? "PUT" : "POST", body }); void reload(); onChanged(); }
    catch (e) { setErr(errText(e, L("فشل", "Failed"))); }
  };
  const send = async () => {
    if (!text.trim()) return;
    setBusy(true); setErr("");
    try { await api(`platform/outreach/inbox/${id}/reply`, { method: "POST", body: { text } }); setText(""); void reload(); onChanged(); toast(L("اتبعتت", "Sent")); }
    catch (e) { setErr(errText(e, L("مقدرتش أبعت", "Could not send"))); } finally { setBusy(false); }
  };
  const d = t.data;
  if (!d) return <Loading variant="detail" />;
  const has = (tid: number) => d.tags.some((x) => x.id === tid);
  const who = (m: Msg) => (m.direction === "IN" ? L("هو", "Them") : m.sender === "ADMIN" ? L("أنت", "You") : m.sender === "AI" ? L("الذكاء الاصطناعي", "AI") : m.sender === "BOT" ? L("البوت", "Bot") : L("الحملة", "Campaign"));
  return (
    <div className="flex min-h-[70dvh] flex-col rounded-[18px] bg-surface ring-1 ring-line">
      <div className="flex items-center gap-2 border-b border-line p-3">
        <button onClick={onBack} aria-label={L("رجوع", "Back")} className="grid h-11 w-11 place-items-center rounded-[10px] text-ink hover:bg-surface-2 lg:hidden">←</button>
        <div className="min-w-0 flex-1"><b className="block truncate text-ink">{d.name ?? `+${d.externalId}`}</b><span className="block truncate text-xs text-muted">{d.channelName} · {typeLabel(d.type, L)}</span></div>
        <Badge tone={d.handler === "HUMAN" ? "amber" : "green"}>{d.handler === "HUMAN" ? L("بتكلمه إنت", "You are replying") : d.handler === "BOT" ? L("البوت", "Bot") : L("المساعد", "Assistant")}</Badge>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
        {d.handler === "HUMAN" ? <Button size="sm" variant="secondary" onClick={() => void act("handback")}>{L("رجّع للمساعد", "Hand back to the assistant")}</Button> : <Button size="sm" onClick={() => void act("takeover")}>{L("خد المحادثة", "Take over")}</Button>}
        <Button size="sm" variant="ghost" onClick={() => void act("close", { closed: d.status !== "CLOSED" })}>{d.status === "CLOSED" ? L("افتح تاني", "Reopen") : L("اقفل", "Close")}</Button>
        <div className="flex flex-wrap gap-1.5">{tags.map((tg) => <button key={tg.id} onClick={() => void act("tags", { tagIds: has(tg.id) ? d.tags.filter((x) => x.id !== tg.id).map((x) => x.id) : [...d.tags.map((x) => x.id), tg.id] })} aria-pressed={has(tg.id)} className={cx("min-h-9 rounded-full px-3 text-xs font-semibold ring-1", has(tg.id) ? "bg-ink text-white ring-ink" : "bg-surface ring-line")}>{tg.name}</button>)}</div>
      </div>
      <div className="flex-1 space-y-2 overflow-y-auto p-3" style={{ maxHeight: "55dvh" }}>
        {d.messages.map((m) => (
          <div key={m.id} className={cx("flex", m.direction === "OUT" ? "justify-end" : "justify-start")}>
            <div className={cx("max-w-[85%] rounded-[14px] px-3 py-2 text-[13.5px]", m.direction === "OUT" ? "bg-[#dcf8c6] text-black" : "bg-surface-2 text-ink")}>
              <p className="whitespace-pre-wrap break-words" dir="auto">{m.text}</p>
              <p className="mt-1 text-[10px] opacity-60">{who(m)} · {new Date(m.createdAt).toLocaleTimeString(locale === "ar" ? "ar-EG" : "en-GB", { hour: "2-digit", minute: "2-digit" })}</p>
            </div>
          </div>
        ))}
        <div ref={end} />
      </div>
      <div className="border-t border-line p-3">
        {err && <div className="mb-2"><Alert>{err}</Alert></div>}
        {d.handler !== "HUMAN" && <p className="mb-2 text-xs text-muted">{L("لما تبعت رد، المساعد بيسكت في المحادثة دي لحد ما ترجعها له.", "When you send a reply, the assistant stays silent in this chat until you hand it back.")}</p>}
        <div className="flex items-end gap-2">
          <Textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder={L("اكتب ردك…", "Write your reply…")} className="min-h-11 flex-1" />
          <Button onClick={() => void send()} loading={busy} disabled={!text.trim() || d.status === "CLOSED"}>{L("إرسال", "Send")}</Button>
        </div>
      </div>
    </div>
  );
}
