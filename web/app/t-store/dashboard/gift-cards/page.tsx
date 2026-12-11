"use client";

import GiftCardsScreen from "@/components/dashboard/gift-cards";
import { useI18n } from "@/components/i18n-provider";
import { PageHeader } from "@/components/ui";
import { useNavTitle } from "@/components/dashboard/section";

export default function Page() {
  const { t } = useI18n();
  const title = useNavTitle(t("gc.pageTitle"));
  return (
    <>
      <PageHeader eyebrow={t("navgrp.marketing")} title={title} subtitle={t("gc.pageSubtitle")} />
      <GiftCardsScreen />
    </>
  );
}
