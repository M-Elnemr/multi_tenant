"use client";

import { api } from "@/lib/client";
import { useAction, useApi } from "@/components/hooks";
import { useI18n } from "@/components/i18n-provider";
import { Switch } from "@/components/overlay";
import { Alert, Badge, ErrorText } from "@/components/ui";

type Flags = { waBookingMessages: boolean; waHearingReminders: boolean; waReviewRequests: boolean; googleReviewUrl?: string };
type Msgs = { linked: boolean; items: { kind: string; phone: string; status: string; createdAt: string; sentAt?: string | null }[] };
const KEYS = ["waBookingMessages", "waHearingReminders", "waReviewRequests"] as const;
const TONE: Record<string, "green" | "amber" | "red" | "slate"> = { SENT: "green", PENDING: "amber", NO_CREDIT: "red", NO_OWN_NUMBER: "red", FAILED: "red", SKIPPED: "slate" };

/**
 * WhatsApp messages to clients, from the office's own linked number, with fixed texts (no AI): booking received / confirmed / reminder, hearing
 * reminders, and a thank-you with the Google review link when a case is closed. Each has its own switch (all off by default) and costs 0.1 EGP.
 */
export function ClientMessagesCard({ write }: { write: boolean }) {
  const { t, locale } = useI18n();
  const flags = useApi<Flags>("lawyer/profile");
  const msgs = useApi<Msgs>("lawyer/whatsapp/messages");
  const toggle = useAction(async (k: (typeof KEYS)[number], on: boolean) => { await api("lawyer/profile", { method: "PATCH", body: { [k]: on } }); await flags.reload(); });
  if (!flags.data || !msgs.data) return null;
  const fmt = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { dateStyle: "short", timeStyle: "short" });
  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-2">{t("lw.cm.what")}</p>
      {!msgs.data.linked && <Alert tone="amber">{t("lw.cm.notLinked")}</Alert>}
      <div className="space-y-2">
        {KEYS.map((k) => (
          <label key={k} className="flex items-center justify-between gap-3 rounded-[14px] bg-surface-2 p-4 ring-1 ring-line">
            <span><b className="block text-ink">{t(`lw.cm.${k}`)}</b><span className="text-sm text-muted">{t(`lw.cm.${k}.d`)}</span>
              {k === "waReviewRequests" && !flags.data!.googleReviewUrl && <a href="/dashboard/website?focus=googleReviewUrl" onClick={(e) => e.stopPropagation()} className="mt-1 inline-flex min-h-9 items-center rounded-full bg-amber-100 px-3 text-xs font-bold text-amber-900 underline ring-1 ring-amber-300 hover:bg-amber-200">{t("lw.cm.needReview")}</a>}</span>
            <Switch disabled={!write || toggle.loading} label={t(`lw.cm.${k}`)} checked={!!flags.data![k]} onChange={(on) => void toggle.run(k, on)} />
          </label>
        ))}
      </div>
      <p className="text-xs text-muted">{t("lw.cm.price")}</p>
      <ErrorText error={toggle.error} />
      {msgs.data.items.length > 0 && (
        <div>
          <p className="mb-2 text-sm font-semibold text-ink">{t("lw.cm.recent")}</p>
          <ul className="divide-y divide-line rounded-[14px] ring-1 ring-line">
            {msgs.data.items.map((m, i) => (
              <li key={i} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                <span className="min-w-0"><span className="font-medium text-ink">{t(`lw.cm.k.${m.kind}`)}</span> <span className="text-muted" dir="ltr">{m.phone}</span></span>
                <span className="flex items-center gap-2 text-xs text-muted">{fmt.format(new Date(m.createdAt))}<Badge tone={TONE[m.status] ?? "slate"}>{t(`lw.cm.s.${m.status}`)}</Badge></span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
