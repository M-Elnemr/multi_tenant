"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/client";
import { dateTime } from "@/lib/format";
import { useAction, useApi, useMe } from "@/components/hooks";
import { useI18n } from "@/components/i18n-provider";
import { Icon } from "@/components/icons";
import { ChannelIcon } from "@/components/channel-icons";
import { Eyebrow } from "@/components/lawyer/kit";
import { Badge, Button, Empty, ErrorText, Loading, PageHeader, Tabs } from "@/components/ui";
import { useToast } from "@/components/toast";

type Inq = { id: string; kind: "CALLBACK" | "HUMAN" | "MESSAGE"; name: string; phone: string; topic: string; area: string; channel: string; conversationId?: string | null; status: "NEW" | "CONTACTED" | "DONE"; note: string; createdAt: string; handledByName?: string | null };
type Res = { data: Inq[]; counts: { newCount: number; contacted: number; done: number } };
type Tab = "NEW" | "CONTACTED" | "DONE" | "ALL";

/** «استعلامات العملاء»: people who asked for a call back or to talk to the lawyer, from the assistant or the website chat. */
export default function InquiriesPage() {
  const { t, locale } = useI18n();
  const toast = useToast();
  const { canWrite } = useMe();
  const write = canWrite("inbox");
  const [tab, setTab] = useState<Tab>("NEW");
  const r = useApi<Res>(`lawyer/inbox/inquiries?status=${tab}`);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const upd = useAction(async (i: Inq, status: Inq["status"]) => { await api(`lawyer/inbox/inquiries/${i.id}`, { method: "PUT", body: { status, note: notes[i.id] ?? i.note } }); await r.reload(); toast(t("auto.saved")); });
  const c = r.data?.counts;
  return (
    <div className="space-y-4">
      <PageHeader eyebrow={<Eyebrow>{t("lw.eb.work")}</Eyebrow>} title={t("lw.nav.inquiries")} subtitle={t("lw.inq.subtitle")} stats={c ? [{ label: t("lw.inq.s.NEW"), value: c.newCount }, { label: t("lw.inq.s.CONTACTED"), value: c.contacted }, { label: t("lw.inq.s.DONE"), value: c.done }] : undefined} />
      <Tabs<Tab> value={tab} onChange={setTab} tabs={[{ key: "NEW", label: t("lw.inq.s.NEW"), count: c?.newCount }, { key: "CONTACTED", label: t("lw.inq.s.CONTACTED"), count: c?.contacted }, { key: "DONE", label: t("lw.inq.s.DONE"), count: c?.done }, { key: "ALL", label: t("lw.inq.s.ALL") }]} />
      <ErrorText error={r.error ?? upd.error} />
      {r.loading && !r.data ? <Loading variant="cards" /> : (r.data?.data.length ?? 0) === 0 ? <Empty icon="phone">{t("lw.inq.empty")}</Empty> : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {r.data!.data.map((i) => (
            <li key={i.id} className="rounded-[20px] bg-surface p-5 shadow-card ring-1 ring-line transition hover:shadow-lift">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2"><ChannelIcon channel={i.channel} className="h-4 w-4" /><Badge tone={i.kind === "HUMAN" ? "amber" : "blue"}>{t(`lw.inq.k.${i.kind}`)}</Badge></span>
                <span className="text-xs text-muted tnum">{dateTime(i.createdAt, locale)}</span>
              </div>
              <p className="mt-2 font-display text-[1.05rem] font-semibold text-ink">{i.name || t("lw.inq.noName")}</p>
              {i.phone && <p dir="ltr" className="text-start text-sm text-ink-2 tnum">{i.phone}</p>}
              {i.area && <p className="mt-1 text-[12.5px] text-muted">{i.area}</p>}
              {i.topic && <p className="mt-2 whitespace-pre-wrap rounded-[12px] bg-surface-2 px-3 py-2 text-[13.5px] leading-relaxed text-ink-2">{i.topic}</p>}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {i.phone && <a href={`tel:${i.phone}`} className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-ink px-4 text-[13px] font-semibold text-surface"><Icon name="phone" className="h-4 w-4" />{t("lw.call")}</a>}
                {i.phone && <a href={`https://wa.me/${i.phone.replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#25d366] px-4 text-[13px] font-semibold text-white"><Icon name="chat" className="h-4 w-4" />WhatsApp</a>}
                {i.conversationId && <Link href={`/dashboard/inbox?c=${i.conversationId}`} className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-brand ring-1 ring-line">{t("lw.inq.openChat")}</Link>}
              </div>
              {write && (
                <div className="mt-3 space-y-2 border-t border-line pt-3">
                  <input value={notes[i.id] ?? i.note} maxLength={500} onChange={(e) => setNotes({ ...notes, [i.id]: e.target.value })} placeholder={t("lw.inq.notePh")} aria-label={t("lw.inq.notePh")} className="min-h-10 w-full rounded-[10px] bg-surface-2 px-3 text-sm ring-1 ring-line focus:outline-none focus:ring-2 focus:ring-brand" />
                  <div className="flex flex-wrap gap-2">
                    {(["NEW", "CONTACTED", "DONE"] as const).map((s) => <Button key={s} size="sm" variant={i.status === s ? "primary" : "secondary"} loading={upd.loading} onClick={() => void upd.run(i, s)}>{t(`lw.inq.mark.${s}`)}</Button>)}
                  </div>
                  {i.handledByName && <p className="text-[11.5px] text-faint">{t("lw.inq.handledBy", { name: i.handledByName })}</p>}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
