"use client";

import { useState } from "react";
import { api } from "@/lib/client";
import { useFieldErrors } from "@/lib/use-field-errors";
import { useAction, useApi } from "@/components/hooks";
import { useI18n } from "@/components/i18n-provider";
import { Switch } from "@/components/overlay";
import { useToast } from "@/components/toast";
import { Button, ErrorText, Field, Input, Loading, Select } from "@/components/ui";

type P = { slotMinutes: number; bufferMinutes: number; minNoticeHours: number; maxDaysAhead: number; maxPerDay: number | null; autoApprove: boolean; bookingEnabled: boolean };

/**
 * «الحجز أونلاين» and its rules (slot, buffer, notice, days ahead, per day, auto-approve) as one self-contained card with its own Save, over the same
 * profile endpoint the Settings screen uses. Used by the guided setup.
 */
export function BookingRulesCard({ write, onSaved }: { write: boolean; onSaved?: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const { data, loading, error, reload } = useApi<P>("lawyer/profile");
  const [f, setF] = useState<P | null>(null);
  const fe = useFieldErrors();
  const v = f ?? data;
  const set = (x: Partial<P>) => { setF({ ...(v as P), ...x }); for (const k of Object.keys(x)) fe.clear(k); };
  const save = useAction(async () => {
    if (!v) return;
    try {
      await api("lawyer/profile", { method: "PATCH", body: { bookingEnabled: v.bookingEnabled, autoApprove: v.autoApprove, slotMinutes: v.slotMinutes, bufferMinutes: v.bufferMinutes, minNoticeHours: v.minNoticeHours, maxDaysAhead: v.maxDaysAhead, maxPerDay: v.maxPerDay } });
    } catch (e) { if (!fe.fromError(e)) throw e; return; }
    setF(null); await reload(); toast(t("matrix.saved")); onSaved?.();
  });
  if (loading && !data) return <Loading variant="detail" />;
  if (!v) return <ErrorText error={error} />;
  const toggle = (k: "bookingEnabled" | "autoApprove", title: string, hint: string) => (
    <div className="flex items-center justify-between gap-4 rounded-[14px] bg-surface-2 p-4 ring-1 ring-line"><span className="min-w-0"><b className="block text-[14px] font-semibold text-ink">{title}</b><span className="text-[13px] text-muted">{hint}</span></span>
      <Switch disabled={!write} label={title} checked={!!v[k]} onChange={(on) => set({ [k]: on } as Partial<P>)} /></div>
  );
  const num = (k: keyof P, label: string, hint?: string, opts?: number[]) => (
    <Field name={k} error={fe.err(k)} label={label} hint={hint}>
      {opts ? <Select value={String(v[k] ?? "")} onChange={(e) => set({ [k]: Number(e.target.value) } as Partial<P>)}>{opts.map((o) => <option key={o} value={o}>{o}</option>)}</Select>
        : <Input dir="ltr" inputMode="numeric" value={v[k] == null ? "" : String(v[k])} onChange={(e) => set({ [k]: e.target.value === "" ? null : Number(e.target.value.replace(/[^0-9]/g, "")) } as Partial<P>)} />}
    </Field>
  );
  return (
    <div className="space-y-3">
      {toggle("bookingEnabled", t("lw.set.bookingOn"), t("lw.set.bookingOnHint"))}
      {toggle("autoApprove", t("lw.set.auto"), t("lw.set.autoHint"))}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {num("slotMinutes", t("lw.set.slot"), undefined, [15, 20, 30, 45, 60])}
        {num("bufferMinutes", t("lw.set.buffer"), undefined, [0, 5, 10, 15, 30])}
        {num("minNoticeHours", t("lw.set.notice"), t("lw.set.noticeHint"))}
        {num("maxDaysAhead", t("lw.set.ahead"))}
        {num("maxPerDay", t("lw.set.perDay"), t("offer.optional"))}
      </div>
      <ErrorText error={save.error} />
      {write ? <Button loading={save.loading} disabled={!f} onClick={() => save.run()}>{t("common.save")}</Button> : null}
    </div>
  );
}
