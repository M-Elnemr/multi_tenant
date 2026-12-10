"use client";

import { useEffect, useState } from "react";
import { cleanPhone } from "./inputs";
import { useI18n } from "./i18n-provider";

export type Country = { iso: "EG" | "SA" | "AE"; code: string; flag: string; ar: string; en: string };
export const COUNTRIES: Country[] = [
  { iso: "EG", code: "20", flag: "🇪🇬", ar: "مصر", en: "Egypt" },
  { iso: "SA", code: "966", flag: "🇸🇦", ar: "السعودية", en: "Saudi Arabia" },
  { iso: "AE", code: "971", flag: "🇦🇪", ar: "الإمارات", en: "UAE" },
];

/** Egypt unless the visit clearly comes from Saudi Arabia or the Emirates (domain, browser region or time zone). */
export function detectCountry(): Country["iso"] {
  try {
    const host = window.location.hostname.toLowerCase();
    if (host.endsWith(".sa")) return "SA";
    if (host.endsWith(".ae")) return "AE";
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
    if (tz === "Asia/Riyadh") return "SA";
    if (tz === "Asia/Dubai") return "AE";
    const lang = (navigator.languages ?? [navigator.language]).join(",").toUpperCase();
    if (/-SA\b/.test(lang)) return "SA";
    if (/-AE\b/.test(lang)) return "AE";
  } catch { /* default */ }
  return "EG";
}

/** Joins the country code and the number as typed: a leading 0 (local format) is dropped. Empty stays empty. */
export function composePhone(c: Country, national: string): string {
  const d = national.replace(/\D/g, "");
  if (!d) return "";
  const own = d.startsWith(c.code) && d.length > c.code.length + 6 ? d.slice(c.code.length) : d;
  return `+${c.code}${own.replace(/^0+/, "")}`;
}

/** Small country-code select + number box on one row. `onValue` gets the full international number (+20…, +966…, +971…) or "". */
export function CountryPhone({ onValue, invalid, id }: { onValue: (full: string) => void; invalid?: boolean; id?: string }) {
  const { locale } = useI18n();
  const [iso, setIso] = useState<Country["iso"]>("EG");
  const [num, setNum] = useState("");
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the visitor's country is only known in the browser
  useEffect(() => { setIso(detectCountry()); }, []);
  const c = COUNTRIES.find((x) => x.iso === iso) ?? COUNTRIES[0];
  const push = (cc: Country, n: string) => onValue(composePhone(cc, n));
  return (
    <div dir="ltr" className={`flex items-stretch overflow-hidden rounded-xl border bg-white transition focus-within:ring-4 ${invalid ? "border-red-300 focus-within:ring-red-100" : "border-black/10 focus-within:border-black/30 focus-within:ring-black/5"}`}>
      <select aria-label={locale === "ar" ? "كود الدولة" : "Country code"} value={iso} onChange={(e) => { const n = COUNTRIES.find((x) => x.iso === e.target.value) ?? COUNTRIES[0]; setIso(n.iso); push(n, num); }}
        className="h-12 shrink-0 cursor-pointer border-e border-black/[.06] bg-slate-50 ps-2.5 pe-1 text-sm font-semibold text-slate-800 outline-none">
        {COUNTRIES.map((x) => <option key={x.iso} value={x.iso} title={locale === "ar" ? x.ar : x.en} aria-label={`${locale === "ar" ? x.ar : x.en} +${x.code}`}>{x.flag} +{x.code}</option>)}
      </select>
      <input id={id} value={num} onChange={(e) => { const v = cleanPhone(e.target.value).replace(/\+/g, ""); setNum(v); push(c, v); }} inputMode="tel" lang="en" autoComplete="tel-national" maxLength={15}
        placeholder={iso === "EG" ? "01X XXXX XXXX" : iso === "SA" ? "5X XXX XXXX" : "5X XXX XXXX"} className="h-12 min-w-0 flex-1 bg-transparent px-3 text-base text-slate-800 outline-none" />
    </div>
  );
}
