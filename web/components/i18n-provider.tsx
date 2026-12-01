"use client";

import { createContext, useContext, useMemo } from "react";
import { makeT, type Locale, type Translate } from "@/lib/i18n";
import { type BrandId } from "@/lib/brand-data";

type Ctx = { locale: Locale; t: Translate; currency: string; timezone: string; tenantType: "STORE" | "CLINIC" | "LAWYER" | "SERVICE" | null; siteName: string; whiteLabel: boolean; brand: BrandId };
const I18nContext = createContext<Ctx>({ locale: "ar", t: makeT("ar"), currency: "EGP", timezone: "Africa/Cairo", tenantType: null, siteName: "", whiteLabel: false, brand: "elmanassa" });

export function I18nProvider({ locale, currency = "EGP", timezone = "Africa/Cairo", tenantType = null, siteName = "", whiteLabel = false, brand = "elmanassa", children }: { locale: Locale; currency?: string; timezone?: string; tenantType?: "STORE" | "CLINIC" | "LAWYER" | "SERVICE" | null; siteName?: string; whiteLabel?: boolean; brand?: BrandId; children: React.ReactNode }) {
  const value = useMemo(() => ({ locale, t: makeT(locale), currency, timezone, tenantType, siteName, whiteLabel, brand }), [locale, currency, timezone, tenantType, siteName, whiteLabel, brand]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}

export function useT() {
  return useContext(I18nContext).t;
}
