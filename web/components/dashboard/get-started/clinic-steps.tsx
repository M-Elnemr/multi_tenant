"use client";

import { useState } from "react";
import { api } from "@/lib/client";
import { useApi } from "../../hooks";
import { useI18n } from "../../i18n-provider";
import { Icon } from "../../icons";
import { Switch } from "../../overlay";
import { useToast } from "../../toast";
import { Button, ErrorText, Field, Input, Loading } from "../../ui";
import { BranchesWebsiteCard, WebsiteCard } from "../clinic-website";
import type { StepCtx } from "./fields-step";
import { SaveBar, useL } from "./kit";
import { VisibilityChecklist } from "./visibility";

const link = "inline-flex min-h-11 items-center gap-2 rounded-full bg-surface-2 px-4 text-sm font-semibold text-ink ring-1 ring-line transition hover:bg-surface";
type Domain = { id: string; host: string; verified: boolean; primary: boolean };

type Rules = { bookingEnabled: boolean; takeNewPatients: boolean; requiresConfirmation: boolean; cashEnabled: boolean; cardEnabled: boolean; cardAvailable?: boolean; minimumBookingNoticeMinutes: number; maximumDaysAhead: number; cancellationWindowHours: number };
const SWITCHES = ["bookingEnabled", "takeNewPatients", "requiresConfirmation", "cashEnabled", "cardEnabled"] as const;
const NUMBERS = ["minimumBookingNoticeMinutes", "maximumDaysAhead", "cancellationWindowHours"] as const;

/** Online booking and how patients book and pay: the same fields as the clinic settings, as a focused step with its own Save. */
export function ClinicBookingStep({ ctx }: { ctx: StepCtx }) {
  const { L } = useL();
  const { t } = useI18n();
  const toast = useToast();
  const q = useApi<Rules>("clinic/profile");
  const [d, setD] = useState<Partial<Rules>>({});
  const [saving, setSaving] = useState(false), [saved, setSaved] = useState(false), [err, setErr] = useState<unknown>(null);
  if (!q.data) return q.error ? <ErrorText error={q.error} /> : <Loading variant="detail" />;
  const p = { ...q.data, ...d } as Rules;
  const set = (x: Partial<Rules>) => { setD({ ...d, ...x }); setSaved(false); };
  const save = async () => {
    setSaving(true); setErr(null);
    try {
      const body: Record<string, unknown> = {};
      for (const k of SWITCHES) if (k !== "cardEnabled" || p.cardAvailable) body[k] = Boolean(p[k]);
      for (const k of NUMBERS) body[k] = Number(p[k]) || 0;
      await api("clinic/profile", { method: "PATCH", body });
      await ctx.markDone(); setD({}); setSaved(true); await q.reload(); toast(L("اتحفظ", "Saved"));
    } catch (e) { setErr(e); } finally { setSaving(false); }
  };
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {SWITCHES.filter((k) => k !== "cardEnabled" || p.cardAvailable).map((k) => (
          <label key={k} className="flex items-center justify-between gap-3 rounded-[14px] bg-surface-2 p-3.5 ring-1 ring-line"><span className="min-w-0 text-[13.5px] font-medium text-ink-2">{t(`clinicSettings.${k}`)}</span><Switch checked={Boolean(p[k])} onChange={(v) => set({ [k]: v } as Partial<Rules>)} label={t(`clinicSettings.${k}`)} /></label>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {NUMBERS.map((k) => <Field key={k} label={t(`clinicSettings.${k}`)}><Input dir="ltr" inputMode="numeric" value={String(p[k] ?? "")} onChange={(e) => set({ [k]: Number(e.target.value.replace(/\D/g, "")) } as Partial<Rules>)} /></Field>)}
      </div>
      <ErrorText error={err} />
      <SaveBar onSave={() => void save()} saving={saving} saved={saved} />
    </div>
  );
}

/** Gallery, announcement, hours and map (the clinic website card) and each branch's address, phone and map (the city drives the doctors directory). */
export function ClinicWebsiteStep({ ctx }: { ctx: StepCtx }) {
  const { L } = useL();
  return (
    <div className="space-y-6">
      <WebsiteCard />
      <BranchesWebsiteCard />
      <Button variant="secondary" onClick={() => void ctx.markDone()}>{L("تمام، كمّل", "Done, continue")}</Button>
    </div>
  );
}

type Doctor = { id: string; displayName: string; bio?: string; defaultAppointmentFeeMinor?: number | null; profileImageFileId?: string | null; specialties: unknown[] };
type Branch = { id: string; city?: string };
/** What the doctors directory and Google need from a clinic, ticked or with a link to fix it. The directory lists a clinic with an active doctor and a verified main address. */
export function ClinicDirectoryStep({ ctx }: { ctx: StepCtx }) {
  const { L } = useL();
  const doctors = useApi<Doctor[]>("clinic/doctors");
  const branches = useApi<Branch[]>("clinic/branches");
  const domains = useApi<Domain[]>("tenant/domains");
  const profile = useApi<{ bookingEnabled: boolean; tagline?: string; whatsapp?: string; mapsUrl?: string }>("clinic/profile");
  if (!doctors.data || !branches.data || !domains.data || !profile.data) return doctors.error ? <ErrorText error={doctors.error} /> : <Loading variant="detail" />;
  const ds = doctors.data, one = (f: (x: Doctor) => boolean) => ds.some(f);
  return (
    <div className="space-y-4">
      <VisibilityChecklist title={L("جاهزية العيادة لدليل الأطباء ولجوجل", "Clinic readiness for the doctors directory and Google")} checks={[
        { ok: ds.length > 0, label: L("فيه طبيب نشط", "There is an active doctor"), fix: { href: "/dashboard/staff", label: L("أضف طبيب", "Add a doctor") } },
        { ok: one((x) => !!x.profileImageFileId), label: L("صورة للطبيب", "A doctor photo"), fix: { href: "/dashboard/start?tab=doctors", label: L("الأطباء", "Doctors") } },
        { ok: one((x) => !!x.bio?.trim()), label: L("نبذة عن الطبيب", "A doctor introduction"), fix: { href: "/dashboard/start?tab=doctors", label: L("الأطباء", "Doctors") } },
        { ok: one((x) => x.specialties.length > 0), label: L("تخصص للطبيب", "A doctor specialty"), fix: { href: "/dashboard/start?tab=doctors", label: L("الأطباء", "Doctors") } },
        { ok: one((x) => (x.defaultAppointmentFeeMinor ?? 0) > 0), label: L("سعر الكشف", "A visit fee"), fix: { href: "/dashboard/start?tab=doctors", label: L("الأطباء", "Doctors") } },
        { ok: branches.data.some((b) => !!b.city?.trim()), label: L("فرع بمدينة (للبحث بالمدينة)", "A branch with a city (for city search)"), fix: { href: "/dashboard/start?tab=website", label: L("الفروع", "Branches") } },
        { ok: domains.data.some((d) => d.verified && d.primary), label: L("عنوان الموقع الأساسي مفعّل (شرط للدليل)", "The main website address is active (required for the directory)"), fix: { href: "/dashboard/domains", label: L("العناوين", "Addresses") } },
        { ok: profile.data.bookingEnabled, label: L("الحجز أونلاين شغال", "Online booking is on"), fix: { href: "/dashboard/start?tab=booking", label: L("الحجز", "Booking") } },
      ]} />
      <div className="flex flex-wrap gap-2"><a href="/dashboard/domains" target="_blank" rel="noopener" className={link}><Icon name="globe" className="h-4 w-4" />{L("عنوان الموقع", "Website address")}</a><a href="https://business.google.com/create" target="_blank" rel="noopener noreferrer" className={link}><Icon name="pin" className="h-4 w-4" />{L("افتح Google Business", "Open Google Business")}</a><Button variant="secondary" onClick={() => { void doctors.reload(); void branches.reload(); void domains.reload(); void profile.reload(); }}>{L("حدّث القائمة", "Refresh the list")}</Button></div>
      <Button variant="secondary" onClick={() => void ctx.markDone()}>{L("تمام، كمّل", "Done, continue")}</Button>
    </div>
  );
}
