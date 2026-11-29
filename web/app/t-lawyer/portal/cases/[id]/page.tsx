"use client";

import Link from "next/link";
import { use, useRef } from "react";
import { api } from "@/lib/client";
import { dateOnly, money } from "@/lib/format";
import { useAction, useApi } from "@/components/hooks";
import { useI18n } from "@/components/i18n-provider";
import { Icon } from "@/components/icons";
import { uploadFile } from "@/components/uploader";
import { Card, MessageThread, useSignedIn } from "@/components/lawyer/portal";

type Detail = {
  id: string; number: string; title: string; court?: string; circuit?: string; courtCaseNo?: string; status: string; outcome: string; billedMinor: number; paidMinor: number; balanceMinor: number;
  steps: { id: string; kind: string; startsAt: string; description: string; location?: string; done: boolean; result?: string }[];
  payments: { paidOn: string; amountMinor: number; method: string }[];
  updates: { id: string; actionDate: string; title: string; notes?: string }[];
  documents: { id: string; name: string; url: string; contentType?: string; createdAt: string; mine: boolean }[];
};

/** One case for the client: dates and hearings, the updates and documents the lawyer shared, fees and payments, send a document, write to the office. */
export default function PortalCase({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { t, locale, currency } = useI18n();
  const d = useApi<Detail>(`lawyer/portal/cases/${id}`);
  useSignedIn(d.error);
  const file = useRef<HTMLInputElement>(null);
  const upload = useAction(async (f: File) => {
    const fileId = await uploadFile(f, "LEGAL_DOCUMENT");
    await api(`lawyer/portal/cases/${id}/documents`, { body: { fileId, name: f.name } });
    await d.reload();
  });
  if (d.error && !d.data) return <p className="py-16 text-center text-sm text-[#14213d]/60">{t("lwp.notFound")}</p>;
  if (!d.data) return <p className="py-16 text-center text-sm text-[#14213d]/55">…</p>;
  const k = d.data;
  const fmt = (m: number) => money(m, currency, locale);
  const when = (s: string) => new Date(s).toLocaleString(locale === "ar" ? "ar-EG" : "en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
  return (
    <div className="space-y-5">
      <Link href="/portal" className="inline-flex items-center gap-1 text-sm font-semibold text-[#14213d]/60 hover:text-[#14213d]"><Icon name="arrow" className="h-3.5 w-3.5 rotate-180 flip-rtl" />{t("lwp.home")}</Link>
      <div>
        <p className="font-mono text-xs text-[#14213d]/50" dir="ltr">#{k.number}{k.courtCaseNo ? ` · ${k.courtCaseNo}` : ""}</p>
        <h1 className="text-2xl font-bold">{k.title}</h1>
        <p className="text-sm text-[#14213d]/60">{[k.court, k.circuit].filter(Boolean).join(" · ")}</p>
        <div className="mt-2 flex flex-wrap gap-2 text-xs"><span className="rounded-full bg-[#14213d]/5 px-2.5 py-0.5 font-semibold">{t(`lw.status.${k.status}`)}</span>
          {k.outcome !== "NONE" && <span className="rounded-full bg-[#b08d57]/15 px-2.5 py-0.5 font-semibold text-[#8a6a3a]">{t(`lw.outcome.${k.outcome}`)}</span>}</div>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <Card title={t("lwp.dates")} icon="calendar">
          {k.steps.length === 0 ? <p className="text-sm text-[#14213d]/60">{t("lwp.noDates")}</p> : (
            <ul className="space-y-2.5">{k.steps.map((s) => (
              <li key={s.id} className={`rounded-xl p-3 text-sm ${s.done ? "bg-[#14213d]/[.03] text-[#14213d]/60" : "bg-[#b08d57]/10"}`}>
                <p className="font-semibold">{t(`lwp.step.${s.kind}`)} — {s.description}</p>
                <p className="text-xs">{when(s.startsAt)}{s.location ? ` · ${s.location}` : ""}</p>
                {s.result && <p className="mt-1 text-xs">{t("lwp.result")}: {s.result}</p>}
              </li>
            ))}</ul>
          )}
        </Card>
        <Card title={t("lwp.fees")} icon="wallet">
          <dl className="grid grid-cols-3 gap-2 text-center text-sm">
            <div className="rounded-xl bg-[#14213d]/[.04] p-2.5"><dt className="text-xs text-[#14213d]/60">{t("lwp.billed")}</dt><dd className="font-bold">{fmt(k.billedMinor)}</dd></div>
            <div className="rounded-xl bg-emerald-50 p-2.5"><dt className="text-xs text-emerald-800/70">{t("lwp.paid")}</dt><dd className="font-bold text-emerald-700">{fmt(k.paidMinor)}</dd></div>
            <div className="rounded-xl bg-rose-50 p-2.5"><dt className="text-xs text-rose-800/70">{t("lwp.due")}</dt><dd className="font-bold text-rose-700">{fmt(k.balanceMinor)}</dd></div>
          </dl>
          {k.payments.length > 0 && <ul className="mt-3 divide-y divide-[#14213d]/8 text-sm">{k.payments.map((p, i) => <li key={i} className="flex justify-between py-2"><span>{dateOnly(p.paidOn, locale)} · {t(`lw.pm.${p.method}`)}</span><b className="text-emerald-700">{fmt(p.amountMinor)}</b></li>)}</ul>}
        </Card>
      </div>

      <Card title={t("lwp.updates")} icon="file">
        {k.updates.length === 0 ? <p className="text-sm text-[#14213d]/60">{t("lwp.noUpdates")}</p> : (
          <ol className="space-y-3 border-s-2 border-[#b08d57]/40 ps-4">{k.updates.map((u) => (
            <li key={u.id}><p className="text-xs text-[#14213d]/55">{dateOnly(u.actionDate, locale)}</p><p className="font-semibold">{u.title}</p>{u.notes && <p className="whitespace-pre-line text-sm text-[#14213d]/75">{u.notes}</p>}</li>
          ))}</ol>
        )}
      </Card>

      <Card title={t("lwp.documents")} icon="folder" action={
        <>
          <input ref={file} type="file" accept="application/pdf,image/jpeg,image/png" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload.run(f); e.target.value = ""; }} />
          <button type="button" onClick={() => file.current?.click()} disabled={upload.loading} className="inline-flex items-center gap-1.5 rounded-xl bg-[#14213d] px-3 py-2 text-sm font-bold text-white disabled:opacity-60"><Icon name="plus" className="h-4 w-4" />{upload.loading ? "…" : t("lwp.sendDoc")}</button>
        </>
      }>
        {upload.error ? <p className="mb-2 text-sm text-red-700">{upload.error instanceof Error ? upload.error.message : t("lwp.failed")}</p> : null}
        {k.documents.length === 0 ? <p className="text-sm text-[#14213d]/60">{t("lwp.noDocs")}</p> : (
          <ul className="divide-y divide-[#14213d]/8">{k.documents.map((doc) => (
            <li key={doc.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <a href={doc.url.replace("/api/v1/", "/api/bff/")} target="_blank" rel="noopener noreferrer" className="flex min-w-0 items-center gap-2 font-semibold hover:underline"><Icon name="file" className="h-4 w-4 shrink-0 text-[#b08d57]" /><span className="truncate">{doc.name}</span></a>
              <span className="shrink-0 text-xs text-[#14213d]/55">{doc.mine ? t("lwp.byYou") : t("lwp.byOffice")} · {dateOnly(doc.createdAt, locale)}</span>
            </li>
          ))}</ul>
        )}
        <p className="mt-3 text-xs text-[#14213d]/50">{t("lwp.docHint")}</p>
      </Card>

      <Card title={t("lwp.askOffice")} icon="chat"><MessageThread caseId={k.id} compact /></Card>
    </div>
  );
}
