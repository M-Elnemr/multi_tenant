"use client";

import { useI18n } from "@/components/i18n-provider";

export type AreaOpt = { key: string; title: string };

/** «What is your case about?» — the office's own practice areas, optional. Saved on the booking so the lawyer sees the kind of case before the call. */
export function CaseTypeSelect({ areas, value, onChange, className }: { areas: AreaOpt[]; value: string; onChange: (v: string) => void; className: string }) {
  const { t } = useI18n();
  const opts = areas.filter((a) => /^[a-z_]{2,40}$/.test(a.key) && a.title);
  if (!opts.length) return null;
  return (
    <label className="block space-y-1.5" data-field="caseType">
      <span className="text-sm font-bold">{t("lws.caseType")}</span>
      <select className={className} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{t("lws.caseTypeAny")}</option>
        {opts.map((a) => <option key={a.key} value={a.key}>{a.title}</option>)}
      </select>
    </label>
  );
}
