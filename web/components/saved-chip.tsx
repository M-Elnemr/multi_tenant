"use client";

import { useI18n } from "@/components/i18n-provider";
import { Icon } from "@/components/icons";
import type { SaveStatus } from "@/lib/use-autosave";

/** A small, quiet «saved ✓» next to settings that save themselves. */
export function SavedChip({ status }: { status: SaveStatus }) {
  const { t } = useI18n();
  if (status === "idle") return <span className="h-6" aria-hidden />;
  const err = status === "error";
  return (
    <span role="status" className={`inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-[12px] font-semibold ${err ? "bg-rose-50 text-rose-700" : status === "saved" ? "bg-emerald-50 text-emerald-700" : "bg-surface-2 text-muted"}`}>
      {status === "saved" && <Icon name="check" className="h-3.5 w-3.5" />}
      {err ? t("auto.error") : status === "saving" ? t("auto.saving") : t("auto.saved")}
    </span>
  );
}
