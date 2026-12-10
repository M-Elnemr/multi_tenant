"use client";

import { useFieldErrors } from "@/lib/use-field-errors";
import { useAutosave } from "@/lib/use-autosave";
import { useApi } from "@/components/hooks";
import { useI18n } from "@/components/i18n-provider";
import { Icon } from "@/components/icons";
import { Switch } from "@/components/overlay";
import { SavedChip } from "@/components/saved-chip";
import { ErrorText, Field, Input, Loading, Select } from "@/components/ui";

type P = { slotMinutes: number; bufferMinutes: number; minNoticeHours: number; maxDaysAhead: number; maxPerDay: number | null; autoApprove: boolean; bookingEnabled: boolean; requireBookingOtp: boolean };

/**
 * «الحجز أونلاين» and its rules. Every switch, dropdown and number saves by itself (no Save button); used by Settings and the guided setup.
 * The booking code goes out from the platform's WhatsApp number, so the office needs nothing linked for it (`whatsappHref` is kept for callers, unused).
 */
export function BookingRulesCard({ write, onSaved }: { write: boolean; whatsappHref?: string; onSaved?: () => void }) {
  const { t } = useI18n();
  const { data, loading, error } = useApi<P>("lawyer/profile");
  const fe = useFieldErrors();
  const { v, set, status, error: saveErr } = useAutosave<P>("lawyer/profile", data, { onFieldError: (e) => fe.fromError(e) });
  if (loading && !data) return <Loading variant="detail" />;
  if (!v) return <ErrorText error={error} />;
  const change = (x: Partial<P>, now = false) => { set(x, now); for (const k of Object.keys(x)) fe.clear(k); onSaved?.(); };
  const toggle = (k: "bookingEnabled" | "autoApprove", title: string, hint: string) => (
    <label className="flex cursor-pointer items-center justify-between gap-4 rounded-[14px] bg-surface-2 p-4 ring-1 ring-line"><span className="min-w-0"><b className="block text-[14px] font-semibold text-ink">{title}</b><span className="text-[13px] text-muted">{hint}</span></span>
      <Switch disabled={!write} label={title} checked={!!v[k]} onChange={(on) => change({ [k]: on } as Partial<P>, true)} /></label>
  );
  const num = (k: "bufferMinutes" | "minNoticeHours" | "maxDaysAhead" | "maxPerDay", label: string, hint?: string, opts?: number[]) => (
    <Field name={k} error={fe.err(k)} label={label} hint={hint}>
      {opts ? <Select disabled={!write} value={String(v[k] ?? "")} onChange={(e) => change({ [k]: Number(e.target.value) } as Partial<P>, true)}>{opts.map((o) => <option key={o} value={o}>{o}</option>)}</Select>
        : <Input disabled={!write} dir="ltr" inputMode="numeric" value={v[k] == null ? "" : String(v[k])} onChange={(e) => change({ [k]: e.target.value === "" ? null : Number(e.target.value.replace(/[^0-9]/g, "")) } as Partial<P>)} />}
    </Field>
  );
  return (
    <div className="space-y-3">
      <div className="flex justify-end"><SavedChip status={status} /></div>
      {toggle("bookingEnabled", t("lw.set.bookingOn"), t("lw.set.bookingOnHint"))}
      {toggle("autoApprove", t("lw.set.auto"), t("lw.set.autoHint"))}
      <div className={`rounded-[14px] p-4 ring-1 ${v.requireBookingOtp ? "bg-emerald-50 ring-emerald-300" : "bg-surface-2 ring-line"}`}>
        <label className="flex cursor-pointer items-center justify-between gap-4">
          <span className="min-w-0"><b className="flex items-center gap-1.5 text-[14px] font-semibold text-ink"><Icon name="shield" className="h-4 w-4 text-emerald-600" />{t("lw.otp.title")}</b><span className="text-[13px] text-ink-2">{t("lw.otp.hint")}</span></span>
          <Switch disabled={!write} label={t("lw.otp.title")} checked={!!v.requireBookingOtp} onChange={(on) => change({ requireBookingOtp: on }, true)} />
        </label>
        {v.requireBookingOtp && <p className="mt-2 rounded-[10px] bg-white/70 px-3 py-2 text-[13px] text-emerald-900">{t("lw.otp.tell")}</p>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {num("bufferMinutes", t("lw.set.buffer"), t("lw.set.bufferHint"), [0, 5, 10, 15, 30])}
        {num("minNoticeHours", t("lw.set.notice"), t("lw.set.noticeHint"))}
        {num("maxDaysAhead", t("lw.set.ahead"))}
        {num("maxPerDay", t("lw.set.perDay"), t("offer.optional"))}
      </div>
      <ErrorText error={fe.any ? null : saveErr} />
    </div>
  );
}
