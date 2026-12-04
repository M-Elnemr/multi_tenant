"use client";

import Link from "next/link";
import { api } from "@/lib/client";
import { useApi } from "@/components/hooks";
import { useI18n } from "@/components/i18n-provider";
import { Icon } from "@/components/icons";
import { cx } from "@/components/ui";

type Info = { status?: string };

/** True when the office's own WhatsApp is linked. Unknown (no access to settings) counts as linked: the server answers if it is not. */
export function useOfficeLinked() {
  const { data } = useApi<Info>("lawyer/whatsapp");
  return data ? data.status === "CONNECTED" : true;
}

/** «Tell the client on WhatsApp»: on by default and highlighted, so the client is never left guessing. Greyed out with a link when the office number is not linked. */
export function NotifyClient({ checked, onChange, label, hint, tone = "green" }: { checked: boolean; onChange: (v: boolean) => void; label?: string; hint?: string; tone?: "green" | "amber" }) {
  const { t } = useI18n();
  const linked = useOfficeLinked();
  const on = checked && linked;
  return (
    <div className={cx("rounded-[14px] p-3 ring-1 transition", on ? (tone === "amber" ? "bg-amber-50 ring-amber-300" : "bg-emerald-50 ring-emerald-300") : "bg-surface-2 ring-line")}>
      <label className={cx("flex cursor-pointer items-center gap-3", !linked && "cursor-not-allowed opacity-70")}>
        <input type="checkbox" checked={on} disabled={!linked} onChange={(e) => onChange(e.target.checked)} className="h-5 w-5 shrink-0 accent-emerald-600" />
        <span className="min-w-0 flex-1"><b className={cx("block text-[14px]", on ? "text-emerald-900" : "text-ink")}>{label ?? t("lw.nc.label")}</b>{hint && <span className="block text-xs text-ink-2">{hint}</span>}</span>
        <Icon name="chat" className={cx("h-5 w-5 shrink-0", on ? "text-emerald-600" : "text-faint")} />
      </label>
      {!linked && <p className="mt-2 text-xs text-ink-2">{t("lw.nc.notLinked")} <Link href="/dashboard/settings?tab=whatsapp" className="font-bold text-brand underline">{t("lw.nc.link")}</Link></p>}
    </div>
  );
}

/** Sends one line to the case's clients from the office number. Never throws: a failed message must not undo the saved change. Returns how many went out (-1 when it could not be sent). */
export async function tellCaseClients(caseId: string, message: string): Promise<number> {
  try { return (await api<{ queued: number }>(`lawyer/cases/${caseId}/notify-client`, { body: { message } })).queued; } catch { return -1; }
}
