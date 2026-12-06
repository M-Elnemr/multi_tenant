"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api } from "@/lib/client";
import { dateTime } from "@/lib/format";
import { useAction, useApi, useMe } from "@/components/hooks";
import { useI18n } from "@/components/i18n-provider";
import { Icon } from "@/components/icons";
import { ChannelIcon } from "@/components/channel-icons";
import { Eyebrow } from "@/components/lawyer/kit";
import { Badge, Button, Empty, ErrorText, Loading, PageHeader, Textarea, cx } from "@/components/ui";
import { useToast } from "@/components/toast";

type Row = { id: string; channel: string; title: string; contactPhone?: string | null; status: string; needsHuman: boolean; unread: boolean; updatedAt: string; lastText?: string | null; lastRole?: string | null };
type List = { data: Row[]; counts: { unread: number; needsPerson: number; newInquiries: number } };
type M = { id: number; role: "user" | "assistant"; content: string; createdAt: string; byOwner: boolean };
type Detail = { id: string; channel: string; title: string; contactPhone?: string | null; status: string; needsHuman: boolean; messages: M[]; inquiries: { id: string; kind: string; status: string }[] };
const CHANNELS = ["WHATSAPP", "FACEBOOK", "INSTAGRAM", "WEB"] as const;
const FILTERS = ["all", "needs", "unread"] as const;

/** Every chat of the office on one screen: own WhatsApp, Messenger, Instagram and the website chat. Anyone with the «inbox» screen sees it; «read & write» may answer. */
export default function LawyerInboxPage() { return <Suspense fallback={<Loading />}><Inbox /></Suspense>; }

function Inbox() {
  const { t, locale } = useI18n();
  const { canWrite } = useMe();
  const write = canWrite("inbox");
  const router = useRouter();
  const sp = useSearchParams();
  const selected = sp.get("c");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");
  const [channel, setChannel] = useState<string>("");
  const [q, setQ] = useState("");
  const [closed, setClosed] = useState(false);
  const qs = new URLSearchParams({ filter, ...(channel ? { channel } : {}), ...(q.trim() ? { q: q.trim() } : {}), ...(closed ? { closed: "true" } : {}) }).toString();
  const list = useApi<List>(`lawyer/inbox/conversations?${qs}`);
  const reloadList = list.reload;
  useEffect(() => { const id = setInterval(() => { if (!document.hidden) void reloadList(); }, 10_000); return () => clearInterval(id); }, [reloadList]);
  const pick = (id: string | null) => router.replace(id ? `/dashboard/inbox?c=${id}` : "/dashboard/inbox", { scroll: false });
  const rows = list.data?.data ?? [];
  return (
    <div className="space-y-4">
      <PageHeader eyebrow={<Eyebrow>{t("lw.eb.work")}</Eyebrow>} title={t("lw.nav.inbox")} subtitle={t("lw.inbox.subtitle")} />
      <div className={cx("grid gap-4 lg:grid-cols-[22rem_minmax(0,1fr)]", selected ? "" : "")}>
        <section className={cx("min-w-0 space-y-3", selected ? "hidden lg:block" : "")}>
          <div className="flex flex-wrap gap-1.5">
            {FILTERS.map((f) => <button key={f} type="button" onClick={() => setFilter(f)} aria-pressed={filter === f} className={cx("min-h-9 rounded-full px-3 text-[13px] font-semibold ring-1 transition", filter === f ? "bg-ink text-surface ring-ink" : "bg-surface text-ink-2 ring-line")}>
              {t(`lw.inbox.f.${f}`)}{f === "needs" && !!list.data?.counts.needsPerson ? ` (${list.data.counts.needsPerson})` : f === "unread" && !!list.data?.counts.unread ? ` (${list.data.counts.unread})` : ""}</button>)}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={() => setChannel("")} aria-pressed={!channel} className={cx("min-h-9 rounded-full px-3 text-[13px] font-semibold ring-1", !channel ? "bg-ink text-surface ring-ink" : "bg-surface text-ink-2 ring-line")}>{t("lw.inbox.allChannels")}</button>
            {CHANNELS.map((c) => <button key={c} type="button" onClick={() => setChannel(channel === c ? "" : c)} aria-pressed={channel === c} aria-label={t(`lw.inbox.ch.${c}`)} className={cx("inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold ring-1", channel === c ? "bg-ink text-surface ring-ink" : "bg-surface text-ink-2 ring-line")}><ChannelIcon channel={c} className="h-4 w-4" />{t(`lw.inbox.ch.${c}`)}</button>)}
          </div>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("lw.inbox.search")} aria-label={t("lw.inbox.search")} className="min-h-11 w-full rounded-[12px] bg-surface px-3 text-sm ring-1 ring-line focus:outline-none focus:ring-2 focus:ring-brand" />
          <label className="flex items-center gap-2 text-[13px] text-muted"><input type="checkbox" checked={closed} onChange={(e) => setClosed(e.target.checked)} />{t("lw.inbox.showClosed")}</label>
          <ErrorText error={list.error} />
          {list.loading && !list.data ? <Loading variant="cards" /> : rows.length === 0 ? <Empty compact icon="chat">{t("lw.inbox.empty")}</Empty> : (
            <ul className="divide-y divide-line overflow-hidden rounded-[16px] bg-surface ring-1 ring-line">
              {rows.map((r) => (
                <li key={r.id}>
                  <button type="button" onClick={() => pick(r.id)} className={cx("flex w-full items-start gap-3 px-3.5 py-3 text-start transition hover:bg-surface-2", selected === r.id && "bg-surface-2")}>
                    <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-surface-2 ring-1 ring-line"><ChannelIcon channel={r.channel} className="h-[18px] w-[18px]" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2"><b className={cx("truncate text-[14px]", r.unread ? "text-ink" : "font-semibold text-ink-2")}>{r.title}</b><span className="shrink-0 text-[11px] text-faint tnum">{dateTime(r.updatedAt, locale)}</span></span>
                      <span className="mt-0.5 flex items-center gap-1.5"><span className="line-clamp-1 flex-1 text-[12.5px] text-muted">{r.lastRole === "assistant" ? "↩ " : ""}{r.lastText}</span>
                        {r.needsHuman && <Badge tone="amber">{t("lw.inbox.needsYou")}</Badge>}{r.unread && <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-red-500" aria-label={t("lw.inbox.unread")} />}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className={cx("min-w-0", selected ? "" : "hidden lg:block")}>
          {selected ? <Thread id={selected} write={write} onBack={() => pick(null)} onChanged={() => void reloadList()} /> : <div className="grid min-h-[16rem] place-items-center rounded-[16px] bg-surface p-8 text-center text-sm text-muted ring-1 ring-line"><span><Icon name="chat" className="mx-auto mb-2 h-8 w-8 text-faint" />{t("lw.inbox.pickOne")}</span></div>}
        </section>
      </div>
    </div>
  );
}

function Thread({ id, write, onBack, onChanged }: { id: string; write: boolean; onBack: () => void; onChanged: () => void }) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const d = useApi<Detail>(`lawyer/inbox/conversations/${id}`);
  const reload = d.reload;
  const [text, setText] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { const timer = setInterval(() => { if (!document.hidden) void reload(); }, 8000); return () => clearInterval(timer); }, [reload]);
  const count = d.data?.messages.length ?? 0;
  useEffect(() => { box.current?.scrollTo({ top: box.current.scrollHeight }); }, [count, id]);
  const send = useAction(useCallback(async () => {
    const message = text.trim();
    if (!message) return;
    const r = await api<{ delivery: string; note?: string }>(`lawyer/inbox/conversations/${id}/reply`, { body: { message } });
    setText("");
    await reload(); onChanged();
    if (r.delivery === "FAILED") toast(r.note ?? t("lw.inbox.notSent")); else toast(t("lw.inbox.sent"));
  }, [text, id, reload, onChanged, toast, t]));
  const setClosed = useAction(async (closed: boolean) => { await api(`lawyer/inbox/conversations/${id}/status`, { body: { closed } }); await reload(); onChanged(); });
  const assistant = useAction(async () => { await api(`lawyer/inbox/conversations/${id}/assistant`, { body: {} }); await reload(); onChanged(); toast(t("lw.inbox.assistantBack")); });
  if (d.loading && !d.data) return <Loading variant="detail" />;
  if (!d.data) return <ErrorText error={d.error} />;
  const c = d.data;
  const wa = c.contactPhone ? c.contactPhone.replace(/\D/g, "") : "";
  return (
    <div className="flex min-h-[28rem] flex-col overflow-hidden rounded-[16px] bg-surface ring-1 ring-line lg:h-[calc(100dvh-14rem)]">
      <header className="flex flex-wrap items-center gap-2 border-b border-line px-3.5 py-3">
        <button type="button" onClick={onBack} aria-label={t("common.back")} className="grid h-9 w-9 place-items-center rounded-full text-muted hover:bg-surface-2 lg:hidden"><Icon name="arrow" className="h-4 w-4 rotate-180 flip-rtl" /></button>
        <ChannelIcon channel={c.channel} className="h-5 w-5" />
        <div className="min-w-0 flex-1"><p className="truncate font-display text-[15px] font-semibold text-ink">{c.title}</p>{c.contactPhone && <p dir="ltr" className="text-start text-xs text-muted tnum">{c.contactPhone}</p>}</div>
        {c.needsHuman && <Badge tone="amber">{t("lw.inbox.needsYou")}</Badge>}
        {c.contactPhone && <a href={`tel:${c.contactPhone}`} className="grid h-10 w-10 place-items-center rounded-full bg-surface-2 text-ink-2 ring-1 ring-line" aria-label={t("lw.call")}><Icon name="phone" className="h-4 w-4" /></a>}
        {wa && <a href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer" className="grid h-10 w-10 place-items-center rounded-full bg-[#25d366] text-white" aria-label="WhatsApp"><Icon name="chat" className="h-4 w-4" /></a>}
      </header>
      <div ref={box} className="flex-1 space-y-2 overflow-y-auto bg-surface-2/50 p-3.5">
        {c.messages.map((m) => (
          <div key={m.id} className={cx("flex", m.role === "user" ? "justify-start" : "justify-end")}>
            <div className={cx("max-w-[85%] rounded-2xl px-3.5 py-2 text-[14px] leading-relaxed", m.role === "user" ? "bg-surface text-ink ring-1 ring-line" : m.byOwner ? "bg-ink text-surface" : "bg-amber-50 text-ink ring-1 ring-amber-200")}>
              {m.role === "assistant" && <b className="mb-0.5 block text-[11px] font-semibold opacity-70">{m.byOwner ? t("lw.inbox.byYou") : t("lw.inbox.byAssistant")}</b>}
              <p dir="auto" className="whitespace-pre-wrap break-words">{m.content}</p>
              <span className="mt-1 block text-[10.5px] opacity-60 tnum">{dateTime(m.createdAt, locale)}</span>
            </div>
          </div>
        ))}
      </div>
      <footer className="space-y-2 border-t border-line p-3">
        {write ? (
          <>
            <Textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder={t("lw.inbox.write")} aria-label={t("lw.inbox.write")} onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void send.run(); }} />
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={() => void send.run()} loading={send.loading} disabled={!text.trim()}><Icon name="send" className="h-4 w-4" />{t("lw.inbox.send")}</Button>
              <Button variant="secondary" size="sm" loading={setClosed.loading} onClick={() => void setClosed.run(c.status !== "CLOSED")}>{c.status === "CLOSED" ? t("lw.inbox.reopen") : t("lw.inbox.close")}</Button>
              <Button variant="ghost" size="sm" loading={assistant.loading} onClick={() => void assistant.run()}>{t("lw.inbox.giveBack")}</Button>
            </div>
          </>
        ) : <p className="text-center text-[13px] text-muted">{t("lw.inbox.readOnly")}</p>}
        <ErrorText error={send.error ?? setClosed.error ?? assistant.error} />
      </footer>
    </div>
  );
}
