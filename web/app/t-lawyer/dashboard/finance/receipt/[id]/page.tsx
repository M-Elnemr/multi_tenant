"use client";

import Link from "next/link";
import { use } from "react";
import { dateOnly, money } from "@/lib/format";
import { useApi } from "@/components/hooks";
import { useI18n } from "@/components/i18n-provider";
import { Icon } from "@/components/icons";
import { P, Paper, PaperHead, type Letterhead } from "@/components/lawyer/paper";
import { ErrorText, Loading } from "@/components/ui";

type Receipt = { id: string; receiptNo: number | null; amountMinor: number; paidOn: string; method: string; note: string; caseId: string; caseNumber: string; caseTitle: string;
  clientName?: string | null; dueAfterMinor: number; office: Letterhead };

/** A printable receipt for one payment: its number, who paid, for which case, how, and what is still due after it. */
export default function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { t, locale, currency } = useI18n();
  const { data, error } = useApi<Receipt>(`lawyer/payments/${id}/receipt`);
  const fmt = (m: number) => money(m, currency, locale);
  if (error) return <ErrorText error={error} />;
  if (!data) return <Loading />;
  const no = data.receiptNo ? String(data.receiptNo).padStart(5, "0") : "—";
  return (
    <div className="space-y-4">
      <Link href="/dashboard/finance" className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-muted hover:text-ink"><Icon name="arrow" className="h-3.5 w-3.5 rotate-180 flip-rtl" />{t("lw.nav.finance")}</Link>
      <Paper id="receipt" title={`${t("lw.rc.title")} ${no}`}>
        <PaperHead office={data.office} title={t("lw.rc.title")} sub={<><span>{t("lw.rc.no")}: <b dir="ltr">{no}</b></span><br /><span>{dateOnly(data.paidOn, locale)}</span></>} />
        <p style={{ margin: "0 0 14px" }}>{t("lw.rc.received", { name: data.clientName || "—" })}</p>
        <table style={P.table}><tbody>
          <tr><td style={P.td}>{t("lw.rc.amount")}</td><td style={{ ...P.td, ...P.num, fontWeight: 800, fontSize: 18 }}>{fmt(data.amountMinor)}</td></tr>
          <tr><td style={P.td}>{t("lw.rc.for")}</td><td style={{ ...P.td, textAlign: "end" }}>{data.caseTitle} <span dir="ltr">(#{data.caseNumber})</span></td></tr>
          <tr><td style={P.td}>{t("lw.rc.method")}</td><td style={{ ...P.td, textAlign: "end" }}>{t(`lw.pm.${data.method}`)}</td></tr>
          {data.note && <tr><td style={P.td}>{t("lw.exp.note")}</td><td style={{ ...P.td, textAlign: "end" }}>{data.note}</td></tr>}
        </tbody></table>
        <div style={P.total}><span>{t("lw.rc.dueAfter")}</span><span style={P.num}>{fmt(data.dueAfterMinor)}</span></div>
        <div style={P.foot}><span>{t("lw.rc.signature")}: ____________________</span><span>{t("lw.rc.stamp")}</span></div>
      </Paper>
    </div>
  );
}
