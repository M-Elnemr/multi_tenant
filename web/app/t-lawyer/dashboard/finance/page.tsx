"use client";

import Link from "next/link";
import { useState } from "react";
import { dateOnly, money } from "@/lib/format";
import { useApi, useMe } from "@/components/hooks";
import { ExpensesSection } from "@/components/lawyer/expenses";
import { useI18n } from "@/components/i18n-provider";
import { Icon } from "@/components/icons";
import { DateRangePicker, rangeQuery, type DateRange } from "@/components/date-range";
import { PaidBar, Rise, useIntl } from "@/components/lawyer/kit";
import { DESK_LAW, DeskBand } from "@/components/dashboard/desk";
import { AreaChart, Empty, ErrorText, Loading, Section } from "@/components/ui";

type Fin = { billedMinor: number; collectedMinor: number; dueMinor: number; collectedInRangeMinor: number; billedInRangeMinor: number; expensesInRangeMinor: number; profitInRangeMinor: number;
  monthly: { month: string; collectedMinor: number; billedMinor: number }[];
  topDue: { id: string; number: string; title: string; clientNames?: string; dueMinor: number }[];
  recentPayments: { id: string; receiptNo?: number | null; amountMinor: number; paidOn: string; method: string; note: string; caseId: string; number: string; title: string; clientName?: string }[] };

export default function Finance() {
  const { t, locale, currency } = useI18n();
  const intl = useIntl();
  const [range, setRange] = useState<DateRange>({});
  const { canWrite } = useMe();
  const query = rangeQuery(new URLSearchParams(), range).toString();
  const { data, loading, error, reload } = useApi<Fin>(`lawyer/finance?${query}`);
  const fmt = (m: number) => money(m, currency, locale);
  if (loading && !data) return <Loading />;
  const f = data;
  const rate = f && f.billedMinor > 0 ? Math.round((f.collectedMinor / f.billedMinor) * 100) : 0;
  return (
    <div className="space-y-5">
      <DeskBand theme={DESK_LAW} eyebrow={t("lw.eb.cases")} title={t("lw.nav.finance")} subtitle={t("lw.fin.subtitle")}
        stats={f ? [
          { label: t("lw.fin.billed"), value: fmt(f.billedMinor) },
          { label: t("lw.fin.collected"), value: fmt(f.collectedMinor), hint: t("lw.fin.rate", { p: rate }) },
          { label: t("lw.fin.due"), value: fmt(f.dueMinor), hot: f.dueMinor > 0 },
          { label: t("lw.fin.profit"), value: fmt(f.profitInRangeMinor), hint: t("lw.fin.profitHint") },
        ] : []}
        footer={f ? <div role="presentation" className="flex items-center gap-3 text-[12.5px]" style={{ color: DESK_LAW.text }}><span className="shrink-0 opacity-70">{t("lw.fin.collected")}</span><div className="min-w-0 flex-1"><PaidBar pct={Math.min(100, rate)} className="!bg-white/15" /></div><span className="tnum font-semibold">{rate}%</span></div> : undefined} />
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] bg-surface p-2.5 shadow-card">
        <DateRangePicker value={range} onChange={setRange} />
        {f && <p className="flex flex-wrap items-center gap-x-5 gap-y-1 px-2 text-[13px] text-muted"><span>{t("lw.fin.inRange")}: <b className="font-semibold text-emerald-700 tnum">{fmt(f.collectedInRangeMinor)}</b></span><span>{t("lw.fin.expenses")}: <b className="font-semibold text-rose-700 tnum">{fmt(f.expensesInRangeMinor)}</b></span></p>}
      </div>
      <ErrorText error={error} />
      {f && <Rise className="space-y-5">
        <Section title={t("lw.fin.monthly")} icon="chart">
          <AreaChart points={f.monthly.map((m) => ({ label: new Intl.DateTimeFormat(intl, { month: "short", year: "2-digit" }).format(new Date(`${m.month}-01T00:00:00`)), value: m.collectedMinor / 100 }))} format={(n) => money(n * 100, currency, locale)} />
          <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs sm:grid-cols-6">{f.monthly.slice(-6).map((m) => <div key={m.month} className="rounded-[12px] bg-surface-2 p-2.5"><p className="text-muted">{new Intl.DateTimeFormat(intl, { month: "short" }).format(new Date(`${m.month}-01T00:00:00`))}</p><p className="mt-0.5 font-semibold text-emerald-700 tnum">{fmt(m.collectedMinor)}</p><p className="text-faint tnum">{fmt(m.billedMinor)}</p></div>)}</div>
        </Section>
        <div className="grid gap-5 lg:grid-cols-2">
          <Section title={t("lw.fin.topDue")} icon="alert" flush>
            {f.topDue.length === 0 ? <div className="p-4"><Empty compact icon="check">{t("lw.fin.noneDue")}</Empty></div> : (
              <ul className="divide-y divide-line">{f.topDue.map((k) => <li key={k.id}><Link href={`/dashboard/cases/${k.id}`} className="group flex items-center justify-between gap-3 px-5 py-3 transition hover:bg-surface-2"><span className="min-w-0"><span className="block truncate text-[13.5px] font-semibold text-ink">{k.title}</span><span className="block truncate text-xs text-muted"><span className="font-mono">#{k.number}</span>{k.clientNames ? ` · ${k.clientNames}` : ""}</span></span><b className="shrink-0 text-[13.5px] font-semibold text-rose-700 tnum">{fmt(k.dueMinor)}</b><Icon name="chevron" className="h-3.5 w-3.5 shrink-0 text-faint flip-rtl" /></Link></li>)}</ul>
            )}
          </Section>
          <Section title={t("lw.fin.recent")} icon="wallet" flush>
            {f.recentPayments.length === 0 ? <div className="p-4"><Empty compact icon="wallet" /></div> : (
              <ul className="divide-y divide-line">{f.recentPayments.map((p) => <li key={p.id} className="flex items-center pe-3"><Link href={`/dashboard/cases/${p.caseId}`} className="flex min-w-0 flex-1 items-center justify-between gap-3 px-5 py-3 transition hover:bg-surface-2"><span className="min-w-0"><span className="block truncate text-[13.5px] font-semibold text-ink">{p.clientName ?? p.title}</span><span className="block truncate text-xs text-muted">{dateOnly(p.paidOn, locale)} · {t(`lw.pm.${p.method}`)} · <span className="font-mono">#{p.number}</span></span></span><b className="shrink-0 text-[13.5px] font-semibold text-emerald-700 tnum">+{fmt(p.amountMinor)}</b></Link>
                <Link href={`/dashboard/finance/receipt/${p.id}`} aria-label={t("lw.rc.print")} title={t("lw.rc.print")} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-ink pointer-coarse:h-11 pointer-coarse:w-11"><Icon name="print" className="h-4 w-4" /></Link></li>)}</ul>
            )}
          </Section>
        </div>
        <ExpensesSection query={query} write={canWrite("money")} onChange={() => void reload()} />
      </Rise>}
    </div>
  );
}
