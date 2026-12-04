"use client";

import { useI18n } from "@/components/i18n-provider";
import { Icon } from "@/components/icons";
import { Button } from "@/components/ui";
import { useWebPush } from "@/lib/use-web-push";

/** «Alerts even when this page is closed»: shown only where the server can send browser notifications. */
export function WebPushBanner() {
  const { t } = useI18n();
  const { state, enable, disable } = useWebPush();
  if (state === "unsupported") return null;
  if (state === "on") return (
    <div className="flex max-w-3xl items-center justify-between gap-3 rounded-[16px] bg-emerald-50 px-4 py-3 ring-1 ring-emerald-200">
      <span className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-900"><Icon name="check" className="h-4 w-4" />{t("wp.on")}</span>
      <Button size="sm" variant="ghost" onClick={() => void disable()}>{t("wp.disable")}</Button>
    </div>
  );
  if (state === "denied") return <p className="max-w-3xl rounded-[16px] bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900 ring-1 ring-amber-200">{t("wp.denied")}</p>;
  return (
    <div className="flex max-w-3xl flex-wrap items-center gap-3 rounded-[16px] bg-amber-50 px-4 py-3 ring-2 ring-amber-300">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-amber-500 text-white"><Icon name="bell" className="h-5 w-5" /></span>
      <span className="min-w-0 flex-1"><b className="block text-sm text-amber-950">{t("wp.title")}</b><span className="text-xs text-amber-900">{t("wp.hint")}</span></span>
      <Button size="lg" loading={state === "busy"} onClick={() => void enable()}>{t("wp.enable")}</Button>
    </div>
  );
}
