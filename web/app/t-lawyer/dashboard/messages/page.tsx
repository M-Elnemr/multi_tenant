"use client";

import Link from "next/link";
import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api } from "@/lib/client";
import { useAction, useApi, useMe } from "@/components/hooks";
import { useI18n } from "@/components/i18n-provider";
import { Eyebrow } from "@/components/lawyer/kit";
import { Avatar, Badge, Button, Empty, ErrorText, Loading, PageHeader, Textarea, cx } from "@/components/ui";

type Conv = { clientId: string; name: string; phone: string; lastBody: string; lastSender: "CLIENT" | "OFFICE"; lastAt: string; unread: number };
type Msg = { id: string; sender: "CLIENT" | "OFFICE"; body: string; createdAt: string; caseId?: string | null; caseTitle?: string | null };

/** Messages from clients through their portal, one conversation per client; the office answers here and the client's phone hears it. */
export default function MessagesPage() {
  return <Suspense fallback={<Loading />}><Messages /></Suspense>;
}

function Messages() {
  const { t, locale } = useI18n();
  const sp = useSearchParams();
  const router = useRouter();
  const { canWrite } = useMe();
  const write = canWrite("clients");
  const list = useApi<{ items: Conv[]; unread: number }>("lawyer/messages");
  const selected = sp.get("client") ?? list.data?.items[0]?.clientId ?? null;
  useEffect(() => { const h = setInterval(() => { void list.reload(); }, 30_000); return () => clearInterval(h); }, [list.reload]); // eslint-disable-line react-hooks/exhaustive-deps
  const fmt = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { dateStyle: "short", timeStyle: "short" });
  return (
    <div className="space-y-5">
      <PageHeader eyebrow={<Eyebrow>{t("lw.eb.cases")}</Eyebrow>} title={t("lw.nav.messages")} subtitle={t("lw.msg.subtitle")} stats={list.data ? [{ label: t("lw.nav.messages"), value: list.data.items.length }, { label: t("lw.inq.s.NEW"), value: list.data.unread }] : undefined} />
      {!list.data ? <Loading /> : list.data.items.length === 0 ? <Empty icon="chat" title={t("lw.msg.none")}>{t("lw.msg.noneHint")}</Empty> : (
        <div className="grid gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
          <ul className="max-h-[70vh] divide-y divide-line overflow-y-auto rounded-[18px] bg-surface shadow-card">
            {list.data.items.map((c) => (
              <li key={c.clientId}>
                <button type="button" onClick={() => router.replace(`/dashboard/messages?client=${c.clientId}`)} className={cx("flex w-full items-start gap-3 px-4 py-3 text-start transition hover:bg-surface-2", selected === c.clientId && "bg-surface-2")}>
                  <Avatar name={c.name} className="h-9 w-9 text-xs" />
                  <span className="min-w-0 flex-1"><span className="flex items-center justify-between gap-2"><span className="truncate text-[13.5px] font-semibold text-ink">{c.name}</span>{c.unread > 0 && <Badge tone="red">{c.unread}</Badge>}</span>
                    <span className="block truncate text-xs text-muted">{c.lastSender === "OFFICE" ? t("lw.msg.you") + ": " : ""}{c.lastBody}</span>
                    <span className="block text-[11px] text-faint">{fmt.format(new Date(c.lastAt))}</span></span>
                </button>
              </li>
            ))}
          </ul>
          {selected && <Thread key={selected} clientId={selected} write={write} onChange={() => void list.reload()} name={list.data.items.find((c) => c.clientId === selected)?.name ?? ""} />}
        </div>
      )}
    </div>
  );
}

function Thread({ clientId, name, write, onChange }: { clientId: string; name: string; write: boolean; onChange: () => void }) {
  const { t, locale } = useI18n();
  const msgs = useApi<Msg[]>(`lawyer/clients/${clientId}/messages`);
  const [body, setBody] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const send = useAction(async () => { await api(`lawyer/clients/${clientId}/messages`, { body: { body } }); setBody(""); await msgs.reload(); onChange(); });
  useEffect(() => { onChange(); }, [msgs.data?.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [msgs.data?.length]);
  const fmt = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { dateStyle: "short", timeStyle: "short" });
  return (
    <section className="flex flex-col rounded-[18px] bg-surface shadow-card">
      <div className="flex items-center justify-between gap-2 border-b border-line px-5 py-3"><p className="font-semibold text-ink">{name}</p><Link href={`/dashboard/clients/${clientId}`} className="text-xs font-semibold text-brand hover:underline">{t("lw.msg.openClient")}</Link></div>
      <div className="max-h-[55vh] min-h-64 flex-1 space-y-2 overflow-y-auto bg-surface-2 p-4">
        {msgs.data?.map((m) => (
          <div key={m.id} className={cx("flex", m.sender === "OFFICE" ? "justify-end" : "justify-start")}>
            <div className={cx("max-w-[80%] rounded-2xl px-3.5 py-2 text-[13.5px] leading-relaxed shadow-sm", m.sender === "OFFICE" ? "rounded-se-sm bg-[#14213d] text-white" : "rounded-ss-sm bg-surface text-ink")}>
              {m.caseTitle && <p className={cx("mb-0.5 text-[11px] font-semibold", m.sender === "OFFICE" ? "text-[#d9b97f]" : "text-brand")}>{m.caseTitle}</p>}
              <p className="whitespace-pre-line">{m.body}</p>
              <p className={cx("mt-1 text-[10.5px]", m.sender === "OFFICE" ? "text-white/55" : "text-faint")}>{fmt.format(new Date(m.createdAt))}</p>
            </div>
          </div>
        ))}
        <div ref={end} />
      </div>
      {write && (
        <form className="flex gap-2 border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); if (body.trim()) void send.run(); }}>
          <Textarea rows={2} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} placeholder={t("lw.msg.replyPh")} className="flex-1" />
          <Button type="submit" loading={send.loading} disabled={!body.trim()} className="self-end">{t("lwp.send")}</Button>
        </form>
      )}
      <div className="px-3 pb-2"><ErrorText error={send.error ?? msgs.error} /></div>
    </section>
  );
}
