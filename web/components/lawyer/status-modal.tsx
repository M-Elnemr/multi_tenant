"use client";

import { useState } from "react";
import { api } from "@/lib/client";
import { useAction } from "@/components/hooks";
import { useI18n } from "@/components/i18n-provider";
import { useToast } from "@/components/toast";
import { NotifyClient, tellCaseClients, useOfficeLinked } from "@/components/lawyer/notify-client";
import { Button, ErrorText, Modal } from "@/components/ui";

/** Change the case status: one clear question, WhatsApp to the client (on by default), and on a win a Google review ask when the office has a review link. */
export function StatusModal({ caseId, target, reviewUrl, onClose, onSaved }: { caseId: string; target: { status: string; outcome: string }; reviewUrl?: string; onClose: () => void; onSaved: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const [tell, setTell] = useState(true);
  const [review, setReview] = useState(true);
  const linked = useOfficeLinked();
  const won = target.outcome === "WON";
  const key = target.status === "CLOSED" && target.outcome !== "NONE" ? target.outcome : target.status;
  const label = target.status === "CLOSED" ? (target.outcome === "NONE" ? t("lw.status.CLOSED") : t(`lw.outcome.${target.outcome}`)) : t(`lw.status.${target.status}`);
  const save = useAction(async () => {
    await api(`lawyer/cases/${caseId}/status`, { method: "PUT", body: target });
    if (linked) {
      let n = 0;
      if (won && reviewUrl && review) { try { n = (await api<{ queued: number }>(`lawyer/cases/${caseId}/review-request`, { body: {} })).queued; } catch { n = -1; } }
      else if (tell) n = await tellCaseClients(caseId, t(`lw.nc.status.${key}`));
      if (tell || (won && review)) toast(n >= 0 ? t("lw.nc.sentN") : t("lw.nc.failed"));
    }
    onSaved();
  });
  return (
    <Modal open onClose={onClose} title={t("lw.status.confirm")}>
      <div className="space-y-3">
        <p className="rounded-[14px] bg-surface-2 px-4 py-3 text-center text-[17px] font-bold text-ink">{label}</p>
        <NotifyClient checked={tell} onChange={setTell} />
        {won && reviewUrl && <NotifyClient tone="amber" checked={review} onChange={setReview} label={t("lw.nc.review")} hint={t("lw.nc.reviewHint")} />}
        <ErrorText error={save.error} />
        <div className="grid grid-cols-2 gap-2"><Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button><Button loading={save.loading} onClick={() => void save.run()}>{t("common.save")}</Button></div>
      </div>
    </Modal>
  );
}
