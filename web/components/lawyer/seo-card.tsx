"use client";

import { useApi } from "@/components/hooks";
import { useI18n } from "@/components/i18n-provider";
import { Icon } from "@/components/icons";
import { Switch } from "@/components/overlay";
import { Field, Input, Section, Select } from "@/components/ui";

export type SeoFields = {
  photoUrl?: string | null; headline: string; bio: string; practiceAreas: { key: string; title: string; description: string }[]; officeCity: string; officeAddress: string;
  mapUrl: string; phone: string; whatsapp: string; faq: { q: string; a: string }[]; barNumber: string;
  governorate?: string; listedInDirectory?: boolean; googleReviewUrl?: string;
};
type Catalog = { places: { key: string; nameAr: string; nameEn: string; parent: string | null }[] };

/** What makes a law-office page good for Google, in the order an owner can fix it. Shared with the score shown on the dashboard. */
export function seoChecks(p: SeoFields) {
  return [
    { key: "photo", ok: !!p.photoUrl },
    { key: "headline", ok: p.headline.trim().length >= 10 },
    { key: "bio", ok: p.bio.trim().length >= 300 },
    { key: "areas", ok: p.practiceAreas.length >= 3 },
    { key: "areaText", ok: p.practiceAreas.length > 0 && p.practiceAreas.every((a) => a.description.trim().length >= 60) },
    { key: "place", ok: !!p.governorate || !!p.officeCity.trim() },
    { key: "address", ok: !!p.officeAddress.trim() && !!p.mapUrl.trim() },
    { key: "contact", ok: !!p.phone.trim() || !!p.whatsapp.trim() },
    { key: "faq", ok: p.faq.filter((f) => f.q.trim() && f.a.trim()).length >= 3 },
    { key: "bar", ok: !!p.barNumber.trim() },
  ];
}

/**
 * «Google & directory» on the website screen: a readiness score with the missing items, the office's place (city / district) used in titles and in
 * the public directory, the directory switch, the Google review link, and a short Google Business Profile guide (the biggest local-search factor).
 */
export function SeoCard({ p, set, err }: { p: SeoFields; set: (x: Partial<SeoFields>) => void; err: (k: string) => string | undefined }) {
  const { t, locale } = useI18n();
  const catalog = useApi<Catalog>("tenant/lawyers/catalog");
  const checks = seoChecks(p);
  const score = Math.round((checks.filter((c) => c.ok).length / checks.length) * 100);
  const name = (x: { nameAr: string; nameEn: string }) => (locale === "ar" ? x.nameAr : x.nameEn);
  const govs = catalog.data?.places.filter((x) => x.parent === null) ?? [];
  const color = score >= 80 ? "bg-emerald-600" : score >= 50 ? "bg-amber-500" : "bg-red-500";
  return (
    <Section title={t("lw.seo.title")} icon="search" subtitle={t("lw.seo.sub")}>
      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <p className="font-semibold text-ink">{t("lw.seo.score", { n: score.toLocaleString(locale === "ar" ? "ar-EG" : "en-US") })}</p>
          <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-surface-2 ring-1 ring-line"><div className={`h-full rounded-full transition-all ${color}`} style={{ width: `${score}%` }} /></div>
          <ul className="mt-4 grid gap-1.5 text-sm sm:grid-cols-2">
            {checks.map((c) => (
              <li key={c.key} className={`flex items-center gap-2 ${c.ok ? "text-muted" : "font-medium text-ink"}`}>
                <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full ${c.ok ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>{c.ok ? <Icon name="check" className="h-3.5 w-3.5" /> : "!"}</span>
                {t(`lw.seo.c.${c.key}`)}
              </li>
            ))}
          </ul>
        </div>
        <div className="space-y-4">
          <Field name="governorate" error={err("governorate")} label={t("lw.seo.place")}>
            <Select value={p.governorate ?? ""} onChange={(e) => set({ governorate: e.target.value })}>
              <option value="">{t("lw.seo.placeAuto")}</option>
              {govs.map((g) => (
                <optgroup key={g.key} label={name(g)}>
                  <option value={g.key}>{name(g)}</option>
                  {catalog.data!.places.filter((d) => d.parent === g.key).map((d) => <option key={d.key} value={d.key}>{name(d)}</option>)}
                </optgroup>
              ))}
            </Select>
          </Field>
          <label className="flex items-start gap-3">
            <Switch checked={p.listedInDirectory !== false} onChange={(v) => set({ listedInDirectory: v })} label={t("lw.seo.listed")} />
            <span><span className="block text-sm font-semibold text-ink">{t("lw.seo.listed")}</span><span className="block text-xs text-muted">{t("lw.seo.listedHint")}</span></span>
          </label>
          <a href="https://business.google.com/create" target="_blank" rel="noopener noreferrer" className="mb-2 inline-flex min-h-11 items-center gap-2 rounded-full bg-amber-400 px-4 text-sm font-extrabold text-slate-900 shadow transition hover:bg-amber-300"><Icon name="pin" className="h-4 w-4" />{t("lw.seo.noAccount")}</a>
          <Field name="googleReviewUrl" error={err("googleReviewUrl")} label={t("lw.seo.review")} hint={t("lw.seo.reviewHint")}>
            <Input dir="ltr" value={p.googleReviewUrl ?? ""} onChange={(e) => set({ googleReviewUrl: e.target.value })} placeholder="https://g.page/r/..." />
          </Field>
        </div>
      </div>
      <GoogleBusinessPitch className="mt-6" />
    </Section>
  );
}

/** The «show up on Google Maps like a big brand» pitch with the button that opens Google Business (shared by the Website screen and the Google step). */
export function GoogleBusinessPitch({ className }: { className?: string }) {
  const { t } = useI18n();
  return (
      <div className={`${className ?? ""} rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 p-5 text-slate-900 shadow-[0_10px_30px_-12px_rgba(245,158,11,.8)]`}>
        <div className="flex items-start gap-3">
          <Icon name="pin" className="h-7 w-7 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-lg font-extrabold leading-snug">{t("lw.seo.gbpPitch")}</p>
            <p className="mt-1 text-sm font-medium leading-relaxed">{t("lw.seo.gbpPitch2")}</p>
          </div>
        </div>
        <a href="https://business.google.com/create" target="_blank" rel="noopener noreferrer" className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-slate-900 px-6 text-base font-bold text-white shadow-lg transition hover:bg-black active:scale-[.98] sm:inline-flex sm:w-auto">{t("lw.seo.gbpOpen")}<Icon name="external" className="h-5 w-5" /></a>
        <p className="mt-2 text-xs font-medium">{t("lw.seo.gbpText")}</p>
      </div>
  );
}
