"use client";

import LoyaltyCardScreen from "@/components/dashboard/loyalty-card";
import { useI18n } from "@/components/i18n-provider";
import { PageHeader } from "@/components/ui";
import { useNavTitle } from "@/components/dashboard/section";

export default function LoyaltyPage() {
  const { t } = useI18n();
  const title = useNavTitle(t("lc.pageTitle"));
  return (
    <>
      <PageHeader eyebrow={t("navgrp.marketing")} title={title} subtitle={t("lc.pageSubtitle")} />
      <LoyaltyCardScreen />
    </>
  );
}
