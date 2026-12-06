"use client";

import { useState } from "react";
import { api } from "@/lib/client";
import { dateOnly, moneyRaw } from "@/lib/format";
import { useFieldErrors } from "@/lib/use-field-errors";
import { useAction, useApi } from "@/components/hooks";
import { useI18n } from "@/components/i18n-provider";
import { Icon } from "@/components/icons";
import { ConfirmDialog } from "@/components/overlay";
import { Button, Empty, ErrorText, Field, Input, Section, Select } from "@/components/ui";

export const EXPENSE_CATEGORIES = ["RENT", "SALARIES", "COURT_FEES", "TRANSPORT", "UTILITIES", "OFFICE", "MARKETING", "OTHER"] as const;
type Row = { id: string; amountMinor: number; spentOn: string; category: string; note: string; caseNumber?: string | null; caseTitle?: string | null };
type List = { data: Row[]; sumMinor: number };

/** The office's expenses (rent, court fees, transport…) in the chosen range: quick add, the list with its total, delete. Profit on the finance page = collected − these. */
export function ExpensesSection({ query, write, onChange }: { query: string; write: boolean; onChange: () => void }) {
  const { t, locale, currency } = useI18n();
  const list = useApi<List>(`lawyer/expenses?pageSize=50&${query}`);
  const fe = useFieldErrors();
  const [f, setF] = useState({ amount: "", category: "OTHER", spentOn: "", note: "" });
  const [del, setDel] = useState<Row | null>(null);
  const fmt = (m: number) => moneyRaw(m, currency, locale);
  const add = useAction(async () => {
    const amountMinor = Math.round(Number(f.amount.replace(/[^\d.]/g, "")) * 100);
    if (!fe.check({ amountMinor: !(amountMinor > 0) && t("srv.Enter the amount spent") })) return;
    try { await api("lawyer/expenses", { body: { amountMinor, category: f.category, spentOn: f.spentOn || null, note: f.note } }); }
    catch (e) { if (!fe.fromError(e)) throw e; return; }
    setF({ amount: "", category: f.category, spentOn: "", note: "" });
    await list.reload(); onChange();
  });
  const remove = useAction(async () => { if (!del) return; await api(`lawyer/expenses/${del.id}`, { method: "DELETE" }); setDel(null); await list.reload(); onChange(); });
  return (
    <Section title={t("lw.exp.title")} icon="receipt" subtitle={list.data ? t("lw.exp.total", { a: fmt(list.data.sumMinor) }) : undefined}>
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} onConfirm={() => void remove.run()} loading={remove.loading} danger title={t("lw.exp.delete")} body={del ? `${t(`lw.exp.c.${del.category}`)} · ${fmt(del.amountMinor)}` : ""} confirmLabel={t("lw.exp.delete")} cancelLabel={t("common.cancel")} />
      {write && (
        <form className="mb-4 grid gap-2 sm:grid-cols-[120px_170px_150px_1fr_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); void add.run(); }}>
          <Field name="amountMinor" error={fe.err("amountMinor")} label={t("lw.exp.amount")}><Input dir="ltr" inputMode="decimal" value={f.amount} onChange={(e) => { setF({ ...f, amount: e.target.value }); fe.clear("amountMinor"); }} /></Field>
          <Field name="category" error={fe.err("category")} label={t("lw.exp.category")}><Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{t(`lw.exp.c.${c}`)}</option>)}</Select></Field>
          <Field label={t("lw.exp.date")}><Input type="date" dir="ltr" value={f.spentOn} onChange={(e) => setF({ ...f, spentOn: e.target.value })} /></Field>
          <Field name="note" error={fe.err("note")} label={t("lw.exp.note")}><Input value={f.note} maxLength={300} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
          <Button type="submit" loading={add.loading}>{t("common.add")}</Button>
        </form>
      )}
      <ErrorText error={add.error ?? remove.error ?? list.error} />
      {list.data && (list.data.data.length === 0 ? <Empty compact icon="receipt">{t("lw.exp.none")}</Empty> : (
        <ul className="divide-y divide-line">
          {list.data.data.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 py-2.5">
              <span className="min-w-0"><span className="block truncate text-[13.5px] font-semibold text-ink">{t(`lw.exp.c.${r.category}`)}{r.note ? ` · ${r.note}` : ""}</span>
                <span className="block truncate text-xs text-muted">{dateOnly(r.spentOn, locale)}{r.caseNumber ? <> · <span className="font-mono">#{r.caseNumber}</span> {r.caseTitle}</> : null}</span></span>
              <span className="flex shrink-0 items-center gap-2"><b className="text-[13.5px] font-semibold text-rose-700 tnum">−{fmt(r.amountMinor)}</b>
                {write && <button type="button" aria-label={t("lw.exp.delete")} onClick={() => setDel(r)} className="grid h-8 w-8 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-red-600 pointer-coarse:h-11 pointer-coarse:w-11"><Icon name="close" className="h-4 w-4" /></button>}</span>
            </li>
          ))}
        </ul>
      ))}
    </Section>
  );
}
