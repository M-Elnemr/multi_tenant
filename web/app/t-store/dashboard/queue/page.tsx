"use client";

import QueueScreen from "@/components/dashboard/queue";
import { useI18n } from "@/components/i18n-provider";
import { PageHeader } from "@/components/ui";
import { useNavTitle } from "@/components/dashboard/section";

export default function Page() {
  const { t } = useI18n();
  const title = useNavTitle(t("qu.pageTitle"));
  return (
    <>
      <PageHeader eyebrow={t("navgrp.marketing")} title={title} subtitle={t("qu.pageSubtitle")} />
      <QueueScreen />
    </>
  );
}
