"use client";

import QrMenuScreen from "@/components/dashboard/qr-menu";
import { useI18n } from "@/components/i18n-provider";
import { PageHeader } from "@/components/ui";
import { useNavTitle } from "@/components/dashboard/section";

export default function Page() {
  const { t } = useI18n();
  const title = useNavTitle(t("qm.pageTitle"));
  return (
    <>
      <PageHeader eyebrow={t("navgrp.marketing")} title={title} subtitle={t("qm.pageSubtitle")} />
      <QrMenuScreen />
    </>
  );
}
