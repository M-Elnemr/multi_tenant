"use client";

import { useState } from "react";
import { api } from "@/lib/client";
import { useAction } from "../hooks";
import { useI18n } from "../i18n-provider";
import { Icon } from "../icons";
import { useToast } from "../toast";
import { Button, ErrorText, Textarea } from "../ui";

/**
 * Edits to a case are saved quietly (a small or mistaken change must not reach the client). When a change matters, the lawyer writes one line here and it goes to the case's clients
 * on WhatsApp from the office's own linked number (free).
 */
export function CaseNotifyCard({ caseId }: { caseId: string }) {
  const { t } = useI18n();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const send = useAction(async () => {
    const r = await api<{ queued: number }>(`lawyer/cases/${caseId}/notify-client`, { body: { message: text } });
    toast(r.queued > 0 ? t("lw.notify.sent", { n: r.queued }) : t("lw.notify.none"));
    setText(""); setOpen(false);
  });
  return (
    <div className="rounded-[18px] bg-emerald-50 p-4 ring-1 ring-emerald-200">
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-emerald-500 text-white"><Icon name="chat" className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1"><p className="text-sm font-bold text-emerald-900">{t("lw.notify.title")}</p><p className="text-xs text-emerald-800">{t("lw.notify.hint")}</p></div>
        {!open && <Button variant="secondary" onClick={() => setOpen(true)}>{t("lw.notify.open")}</Button>}
      </div>
      {open && (
        <div className="mt-3 space-y-2">
          <Textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder={t("lw.notify.placeholder")} />
          <ErrorText error={send.error} />
          <div className="flex flex-wrap gap-2">
            <Button loading={send.loading} disabled={!text.trim()} onClick={() => void send.run()}><Icon name="chat" className="h-4 w-4" />{t("lw.notify.send")}</Button>
            <Button variant="ghost" onClick={() => setOpen(false)}>{t("common.cancel")}</Button>
          </div>
        </div>
      )}
    </div>
  );
}
