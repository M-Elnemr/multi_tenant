"use client";

import Link from "next/link";
import { use } from "react";
import { dateOnly, money } from "@/lib/format";
import { useApi } from "@/components/hooks";
import { useI18n } from "@/components/i18n-provider";
import { Icon } from "@/components/icons";
import { P, Paper, PaperHead, type Letterhead } from "@/components/lawyer/paper";
import { ErrorText, Loading } from "@/components/ui";

type Case = { id: string; number: string; title: string; court?: string; agreedFeeMinor: number; billedMinor: number; paidMinor: number; balanceMinor: number;
  clients: { name: string }[]; actions: { id: string; actionDate: string; title: string; feeMinor: number }[];
  payments: { id: string; receiptNo?: number | null; amountMinor: number; paidOn: string; method: string }[] };

/** A printable fee invoice for one case: the agreed fee, every action with a fee, the payments received (with receipt numbers) and what is still due. */
export default function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { t, locale, currency } = useI18n();
  const kase = useApi<Case>(`lawyer/cases/${id}`);
  const office = useApi<Letterhead>("lawyer/letterhead");
  const fmt = (m: number) => money(m, currency, locale);
  if (kase.error || office.error) return <ErrorText error={kase.error ?? office.error} />;
  if (!kase.data || !office.data) return <Loading />;
  const k = kase.data;
  const today = new Date().toISOString().slice(0, 10);
  const charged = k.actions.filter((a) => a.feeMinor > 0);
  return (
    <div className="space-y-4">
      <Link href={`/dashboard/cases/${id}`} className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-muted hover:text-ink"><Icon name="arrow" className="h-3.5 w-3.5 rotate-180 flip-rtl" />{k.title}</Link>
      <Paper id="invoice" title={`${t("lw.inv.title")} ${k.number}`}>
        <PaperHead office={office.data} title={t("lw.inv.title")} sub={<><span dir="ltr">#{k.number}</span><br /><span>{dateOnly(today, locale)}</span></>} />
        <p style={{ margin: "0 0 4px" }}><b>{t("lw.inv.client")}:</b> {k.clients.map((c) => c.name).join("، ") || "—"}</p>
        <p style={{ margin: "0 0 14px" }}><b>{t("lw.inv.case")}:</b> {k.title}{k.court ? ` — ${k.court}` : ""}</p>
        <table style={P.table}>
          <thead><tr><th style={P.th}>{t("lw.inv.item")}</th><th style={{ ...P.th, textAlign: "end" }}>{t("lw.rc.amount")}</th></tr></thead>
          <tbody>
            <tr><td style={P.td}>{t("lw.inv.agreed")}</td><td style={{ ...P.td, ...P.num }}>{fmt(k.agreedFeeMinor)}</td></tr>
            {charged.map((a) => <tr key={a.id}><td style={P.td}>{a.title} <span style={P.muted}>({dateOnly(a.actionDate, locale)})</span></td><td style={{ ...P.td, ...P.num }}>{fmt(a.feeMinor)}</td></tr>)}
            <tr><td style={{ ...P.td, fontWeight: 700 }}>{t("lw.inv.billed")}</td><td style={{ ...P.td, ...P.num, fontWeight: 700 }}>{fmt(k.billedMinor)}</td></tr>
          </tbody>
        </table>
        {k.payments.length > 0 && (
          <table style={{ ...P.table, marginTop: 18 }}>
            <thead><tr><th style={P.th}>{t("lw.inv.payments")}</th><th style={{ ...P.th, textAlign: "end" }}>{t("lw.rc.amount")}</th></tr></thead>
            <tbody>{k.payments.map((p) => (
              <tr key={p.id}><td style={P.td}>{dateOnly(p.paidOn, locale)} · {t(`lw.pm.${p.method}`)}{p.receiptNo ? <span style={P.muted}> · {t("lw.rc.no")} {String(p.receiptNo).padStart(5, "0")}</span> : null}</td><td style={{ ...P.td, ...P.num }}>−{fmt(p.amountMinor)}</td></tr>
            ))}</tbody>
          </table>
        )}
        <div style={P.total}><span>{t("lw.fin.totalDue")}</span><span style={P.num}>{fmt(Math.max(0, k.balanceMinor))}</span></div>
        <div style={P.foot}><span>{t("lw.rc.signature")}: ____________________</span><span>{t("lw.rc.stamp")}</span></div>
      </Paper>
    </div>
  );
}
