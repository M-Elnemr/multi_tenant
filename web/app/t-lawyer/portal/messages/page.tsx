"use client";

import { useI18n } from "@/components/i18n-provider";
import { Card, MessageThread } from "@/components/lawyer/portal";

/** Every message between the client and the office. */
export default function PortalMessages() {
  const { t } = useI18n();
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{t("lwp.messages")}</h1>
      <Card><MessageThread /></Card>
    </div>
  );
}
