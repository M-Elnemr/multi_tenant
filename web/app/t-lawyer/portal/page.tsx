"use client";

import Link from "next/link";
import { money } from "@/lib/format";
import { useApi } from "@/components/hooks";
import { useI18n } from "@/components/i18n-provider";
import { Icon } from "@/components/icons";
import { Card, MessageThread, useSignedIn } from "@/components/lawyer/portal";

type Home = {
  name: string; mustChangePassword: boolean;
  cases: { id: string; number: string; title: string; court?: string; status: string; outcome: string; billedMinor: number; paidMinor: number; nextStepAt?: string | null }[];
  upcoming: { kind: "STEP" | "BOOKING"; stepKind?: string; id: string; startsAt: string; title: string; place?: string; caseId?: string; status?: string }[];
};

/** The client's home: their cases (status, what is left to pay, the next date), what is coming, and the latest messages with the office. */
export default function PortalHome() {
  const { t, locale, currency } = useI18n();
  const home = useApi<Home>("lawyer/portal/home");
  useSignedIn(home.error);
  if (!home.data) return <p className="py-16 text-center text-sm text-[#14213d]/55">…</p>;
  const h = home.data;
  const when = (s: string) => new Date(s).toLocaleString(locale === "ar" ? "ar-EG" : "en-GB", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });
  return (
    <div className="space-y-5">
      <div><p className="text-sm text-[#14213d]/60">{t("lwp.hello")}</p><h1 className="text-2xl font-bold">{h.name}</h1></div>
      {h.upcoming.length > 0 && (
        <Card title={t("lwp.upcoming")} icon="calendar">
          <ul className="divide-y divide-[#14213d]/8">{h.upcoming.map((u) => (
            <li key={u.kind + u.id} className="flex items-start justify-between gap-3 py-2.5">
              <span className="min-w-0"><span className="block font-semibold">{u.kind === "BOOKING" ? t("lwp.session") : t(`lwp.step.${u.stepKind ?? "OTHER"}`)} — {u.title}</span>
                <span className="block text-sm text-[#14213d]/60">{when(u.startsAt)}{u.place ? ` · ${u.place}` : ""}</span></span>
              {u.kind === "BOOKING" && <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${u.status === "APPROVED" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}>{t(u.status === "APPROVED" ? "lwp.confirmed" : "lwp.pending")}</span>}
            </li>
          ))}</ul>
        </Card>
      )}
      <Card title={t("lwp.cases")} icon="briefcase">
        {h.cases.length === 0 ? <p className="text-sm text-[#14213d]/60">{t("lwp.noCases")}</p> : (
          <ul className="grid gap-3 sm:grid-cols-2">{h.cases.map((k) => {
            const due = Math.max(0, k.billedMinor - k.paidMinor);
            return (
              <li key={k.id}><Link href={`/portal/cases/${k.id}`} className="block rounded-xl border border-[#14213d]/10 p-4 transition hover:border-[#b08d57]">
                <p className="text-xs font-mono text-[#14213d]/50" dir="ltr">#{k.number}</p>
                <p className="mt-0.5 font-bold">{k.title}</p>
                {k.court && <p className="text-sm text-[#14213d]/60">{k.court}</p>}
                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-full bg-[#14213d]/5 px-2.5 py-0.5 font-semibold">{t(`lw.status.${k.status}`)}</span>
                  {k.outcome !== "NONE" && <span className="rounded-full bg-[#b08d57]/15 px-2.5 py-0.5 font-semibold text-[#8a6a3a]">{t(`lw.outcome.${k.outcome}`)}</span>}
                  {due > 0 && <span className="rounded-full bg-rose-50 px-2.5 py-0.5 font-semibold text-rose-700">{t("lwp.due")}: {money(due, currency, locale)}</span>}
                </div>
                {k.nextStepAt && <p className="mt-2 flex items-center gap-1 text-xs text-[#14213d]/60"><Icon name="calendar" className="h-3.5 w-3.5" />{when(k.nextStepAt)}</p>}
              </Link></li>
            );
          })}</ul>
        )}
      </Card>
      <Card title={t("lwp.messages")} icon="chat" action={<Link href="/portal/messages" className="text-sm font-semibold text-[#8a6a3a] hover:underline">{t("lwp.all")}</Link>}>
        <MessageThread compact />
      </Card>
    </div>
  );
}
