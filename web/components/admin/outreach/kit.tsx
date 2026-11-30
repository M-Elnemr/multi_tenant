"use client";

import { useMemo } from "react";
import { useApi } from "../../hooks";
import { useI18n } from "../../i18n-provider";
import { Badge, Select, cx } from "../../ui";

export type Prospect = {
  id: number; name: string; type: string; category: string | null; governorate: string | null; district: string | null; city: string | null; address: string | null;
  phone: string | null; phones: string[]; website: string | null; facebook: string | null; instagram: string | null; email: string | null; rating: number | null;
  quality: number; status: string; notes: string | null; messaged: boolean; messagedAt: string | null; messagedReason: string | null;
};
export type Paged<T> = { data: T[]; meta: { page: number; pageSize: number; total: number; hasNext: boolean } };
export type Place = { key: string; nameAr: string; nameEn: string; parent: string | null };
export type Group = { id: number; name: string; note: string | null; createdAt: string; members: number; withPhone: number; messaged: number };

export const TYPES = ["LAWYER", "CLINIC", "STORE", "SERVICE"] as const;

/** Arabic / English chooser for strings that live next to the page that uses them. */
export function useL() {
  const { locale } = useI18n();
  return { L: (ar: string, en: string) => (locale === "ar" ? ar : en), locale };
}

export function typeLabel(t: string, L: (a: string, e: string) => string) {
  return ({ LAWYER: L("محامي", "Lawyer"), CLINIC: L("عيادة", "Clinic"), STORE: L("متجر", "Shop"), SERVICE: L("خدمة", "Service") } as Record<string, string>)[t] ?? t;
}

export function usePlaces() {
  const res = useApi<Place[]>("platform/outreach/places");
  return useMemo(() => {
    const all = res.data ?? [];
    return { all, byKey: new Map(all.map((p) => [p.key, p])) };
  }, [res.data]);
}

export function PlaceSelect({ value, onChange, className, allLabel }: { value: string; onChange: (v: string) => void; className?: string; allLabel?: string }) {
  const { L, locale } = useL();
  const { all } = usePlaces();
  const govs = all.filter((p) => !p.parent);
  const name = (p: Place) => (locale === "ar" ? p.nameAr : p.nameEn);
  return (
    <Select className={className} value={value} onChange={(e) => onChange(e.target.value)} aria-label={L("المكان", "Place")}>
      <option value="">{allLabel ?? L("كل الأماكن", "All places")}</option>
      {govs.map((g) => (
        <optgroup key={g.key} label={name(g)}>
          <option value={g.key}>{name(g)}</option>
          {all.filter((d) => d.parent === g.key).map((d) => <option key={d.key} value={d.key}>{name(d)}</option>)}
        </optgroup>
      ))}
    </Select>
  );
}

export function TypeSelect({ value, onChange, className, allLabel }: { value: string; onChange: (v: string) => void; className?: string; allLabel?: string }) {
  const { L } = useL();
  return (
    <Select className={className} value={value} onChange={(e) => onChange(e.target.value)} aria-label={L("النوع", "Type")}>
      <option value="">{allLabel ?? L("كل الأنواع", "All types")}</option>
      {TYPES.map((t) => <option key={t} value={t}>{typeLabel(t, L)}</option>)}
    </Select>
  );
}

const TYPE_TONE: Record<string, "blue" | "green" | "amber" | "slate"> = { LAWYER: "blue", CLINIC: "green", STORE: "amber", SERVICE: "slate" };

/**
 * One business as a tappable card (44 px+ target on phones). A number that was already messaged is dimmed everywhere, in every group, because the
 * platform never sends the same number a second ad.
 */
export function ProspectRow({ p, checked, onToggle, disabled }: { p: Prospect; checked: boolean; onToggle: () => void; disabled?: boolean }) {
  const { L, locale } = useL();
  const { byKey } = usePlaces();
  const place = [p.city, p.district ? (byKey.get(p.district) && (locale === "ar" ? byKey.get(p.district)!.nameAr : byKey.get(p.district)!.nameEn)) : null,
    p.governorate && !p.district ? (byKey.get(p.governorate) && (locale === "ar" ? byKey.get(p.governorate)!.nameAr : byKey.get(p.governorate)!.nameEn)) : null].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(" · ");
  return (
    <label className={cx("flex min-h-14 cursor-pointer items-start gap-3 rounded-[14px] bg-surface p-3 ring-1 transition", checked ? "ring-brand bg-brand/5" : "ring-line hover:bg-surface-2", p.messaged && "opacity-55", disabled && "cursor-not-allowed")}>
      <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--brand)]" checked={checked} disabled={disabled} onChange={onToggle} />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="truncate text-[14px] font-semibold text-ink">{p.name}</span>
          <Badge tone={TYPE_TONE[p.type] ?? "slate"}>{typeLabel(p.type, L)}</Badge>
          {p.messaged && <Badge tone="slate">{p.messagedReason === "OPT_OUT" ? L("طلب التوقف", "Opted out") : L("اتبعتله رسالة", "Already messaged")}{p.messagedAt ? ` · ${new Date(p.messagedAt).toLocaleDateString(locale === "ar" ? "ar-EG" : "en-GB")}` : ""}</Badge>}
        </span>
        <span className="mt-0.5 block truncate text-xs text-muted">{[p.category, place].filter(Boolean).join(" · ") || "—"}</span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-muted">
          <bdi dir="ltr" className={p.phone ? "text-ink" : "text-faint"}>{p.phone ?? L("بدون رقم موبايل", "no mobile")}</bdi>
          {p.rating != null && <span>★ {p.rating}</span>}
          {p.website && <span className="truncate">{p.website.replace(/^https?:\/\/(www\.)?/, "")}</span>}
        </span>
      </span>
    </label>
  );
}

/** Sticky action bar for a selection: stays above the phone's bottom bar. */
export function SelectionBar({ children }: { children: React.ReactNode }) {
  return <div className="sticky bottom-0 z-[5] -mx-3.5 mt-4 border-t border-line bg-surface/95 px-3.5 py-3 backdrop-blur sm:-mx-5 sm:px-5 lg:-mx-8 lg:px-8"><div className="mx-auto flex max-w-[1360px] flex-wrap items-center gap-2">{children}</div></div>;
}

/** Multi-select of business types (tap chips): a WhatsApp number talks to, and knows about, only the types chosen here. */
export function TypeChips({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const { L } = useL();
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={L("الأنواع", "Types")}>
      {TYPES.map((t) => {
        const on = value.includes(t);
        return (
          <button type="button" key={t} aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== t) : [...value, t])}
            className={cx("min-h-11 rounded-full px-4 text-sm font-bold ring-1 transition", on ? "bg-ink text-white ring-ink" : "bg-surface text-ink ring-line hover:bg-surface-2")}>
            {on ? "✓ " : ""}{typeLabel(t, L)}
          </button>
        );
      })}
    </div>
  );
}

export type Channel = {
  id: number; kind: string; name: string; types: string[]; instance: string | null; status: string; phone: string | null; disposable: boolean; dailyCap: number | null; dailyLimit: number;
  sentToday: number; replyMode: string; commentMode: string; killSwitch: boolean;
};
