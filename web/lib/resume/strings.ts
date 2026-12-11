import { appAr, appEn } from "./strings-app";
import { landingAr, landingEn } from "./strings-landing";
import type { Locale } from "@/lib/i18n";

export const rsDict: Record<Locale, Record<string, string>> = { en: { ...appEn, ...landingEn }, ar: { ...appAr, ...landingAr } };

export type Tr = (key: string, vars?: Record<string, string | number>) => string;

/** Translator for the Resume product; a missing key falls back to English, then to the key (the check script fails the build before that can ship). */
export function makeTr(locale: Locale): Tr {
  return (key, vars) => {
    let s = rsDict[locale][key] ?? rsDict.en[key] ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
    return s;
  };
}
