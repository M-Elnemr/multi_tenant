"use client";

import { useMemo } from "react";
import { useI18n } from "@/components/i18n-provider";
import { makeTr } from "./strings";

export function useTr() {
  const { locale } = useI18n();
  return useMemo(() => ({ tr: makeTr(locale), locale }), [locale]);
}
