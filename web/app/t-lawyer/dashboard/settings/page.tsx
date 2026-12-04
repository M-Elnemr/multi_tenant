"use client";

import { Suspense } from "react";
import { useFieldErrors } from "@/lib/use-field-errors";
import { useAutosave } from "@/lib/use-autosave";
import { useApi, useMe } from "@/components/hooks";
import { useI18n } from "@/components/i18n-provider";
import { useSection } from "@/components/dashboard/section";
import { Icon } from "@/components/icons";
import { Switch } from "@/components/overlay";
import { SavedChip } from "@/components/saved-chip";
import { Eyebrow } from "@/components/lawyer/kit";
import { WhatsAppWhyBanner } from "@/components/lawyer/banners";
import { BookingRulesCard } from "@/components/lawyer/booking-rules";
import { ClientMessagesCard } from "@/components/lawyer/client-messages";
import { WhatsAppReportCard } from "@/components/lawyer/whatsapp-report";
import { ChangePasswordCard } from "@/components/change-password";
import { ErrorText, Field, Loading, PageHeader, Section, Select, Tabs } from "@/components/ui";

type Tab = "booking" | "whatsapp" | "account";
const TABS = ["booking", "whatsapp", "account"] as const;
type R = { reminderDaysBefore: number; dailyDigest: boolean };

/** Office setup, in three clear parts: booking, WhatsApp (link, reports, client messages, reminders) and the account. Everything saves by itself. */
export default function Settings() {
  return <Suspense fallback={<Loading />}><SettingsBody /></Suspense>;
}

function SettingsBody() {
  const { t } = useI18n();
  const { canWrite } = useMe();
  const write = canWrite("settings");
  const [tab, go] = useSection<Tab>(TABS, "booking");
  return (
    <div className="space-y-5">
      <PageHeader eyebrow={<Eyebrow>{t("lw.eb.setup")}</Eyebrow>} title={t("nav.settings")} />
      <div className="overflow-x-auto"><Tabs value={tab} onChange={(k) => go(k)} tabs={[
        { key: "booking", label: t("lw.set.tab.booking") }, { key: "whatsapp", label: t("lw.set.tab.whatsapp") }, { key: "account", label: t("lw.set.tab.account") },
      ]} /></div>
      {tab === "booking" && <Section title={t("lw.set.booking")} icon="calendar"><BookingRulesCard write={write} /></Section>}
      {tab === "whatsapp" && (
        <div className="space-y-5">
          <WhatsAppWhyBanner />
          <Section title={t("lw.wa.title")} icon="chat"><WhatsAppReportCard write={write} /></Section>
          <Section title={t("lw.cm.title")} icon="send"><ClientMessagesCard write={write} /></Section>
          <Section title={t("lw.set.reminders")} icon="bell"><RemindersCard write={write} /></Section>
        </div>
      )}
      {tab === "account" && <div id="password"><ChangePasswordCard /></div>}
    </div>
  );
}

function RemindersCard({ write }: { write: boolean }) {
  const { t } = useI18n();
  const { data, loading, error } = useApi<R>("lawyer/profile");
  const fe = useFieldErrors();
  const { v, set, status, error: saveErr } = useAutosave<R>("lawyer/profile", data, { onFieldError: (e) => fe.fromError(e) });
  if (loading && !data) return <Loading />;
  if (!v) return <ErrorText error={error} />;
  return (
    <div className="space-y-3">
      <div className="flex justify-end"><SavedChip status={status} /></div>
      <p className="flex items-start gap-2 rounded-[12px] bg-surface-2 p-3 text-[13px] text-ink-2 ring-1 ring-line"><Icon name="bell" className="mt-0.5 h-4 w-4 shrink-0 text-muted" />{t("lw.set.hourNote")}</p>
      <Field label={t("lw.set.early")} hint={t("lw.set.earlyHint")}>
        <Select disabled={!write} value={String(v.reminderDaysBefore ?? 0)} onChange={(e) => set({ reminderDaysBefore: Number(e.target.value) }, true)}>{[0, 1, 2, 3, 7].map((o) => <option key={o} value={o}>{o}</option>)}</Select>
      </Field>
      <label className="flex cursor-pointer items-center justify-between gap-4 rounded-[14px] bg-surface-2 p-4 ring-1 ring-line"><span className="min-w-0"><b className="block text-[14px] font-semibold text-ink">{t("lw.set.digest")}</b><span className="text-[13px] text-muted">{t("lw.set.digestHint")}</span></span>
        <Switch disabled={!write} label={t("lw.set.digest")} checked={!!v.dailyDigest} onChange={(on) => set({ dailyDigest: on }, true)} /></label>
      <ErrorText error={fe.any ? null : saveErr} />
    </div>
  );
}
