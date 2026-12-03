"use client";

import { Icon } from "@/components/icons";
import { WhatsAppQrPanel } from "@/components/whatsapp-qr-panel";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { useAction, useApi } from "@/components/hooks";
import { useI18n } from "@/components/i18n-provider";
import { ConfirmDialog, Switch } from "@/components/overlay";
import { Alert, Badge, Button, ErrorText } from "@/components/ui";

type Info = { available: boolean; enabled: boolean; status: "DISCONNECTED" | "CONNECTING" | "CONNECTED"; phone?: string | null; waReport: boolean };
type Qr = Partial<Info> & { qr?: string | null; pairingCode?: string | null };

/** The evening report on the lawyer's own WhatsApp: he links his phone once (like WhatsApp Web); every day at 8 pm tomorrow's agenda is sent from his number to itself. */
export function WhatsAppReportCard({ write }: { write: boolean }) {
  const { t } = useI18n();
  const info = useApi<Info>("lawyer/whatsapp");
  const [qr, setQr] = useState<Qr | null>(null);
  const [offAsk, setOffAsk] = useState(false);
  const [sent, setSent] = useState<boolean | null>(null);
  const enable = useAction(async () => { setQr(await api<Qr>("lawyer/whatsapp/enable", { body: { acceptedRisk: true } })); await info.reload(); });
  const disable = useAction(async () => { await api("lawyer/whatsapp/disable", { body: {} }); setQr(null); await info.reload(); });
  const toggle = useAction(async (on: boolean) => { await api("lawyer/profile", { method: "PATCH", body: { waReport: on } }); await info.reload(); });
  const now = useAction(async () => { const r = await api<{ sent: boolean }>("lawyer/whatsapp/report/send-now", { body: {} }); setSent(r.sent); });

  const waiting = !!info.data?.enabled && info.data.status !== "CONNECTED";
  useEffect(() => {
    if (!waiting) return;
    let stop = false;
    const tick = async () => { try { const q = await api<Qr>("lawyer/whatsapp/qr"); if (!stop) { setQr(q); if (q.status === "CONNECTED") await info.reload(); } } catch { /* next tick */ } };
    void tick();
    const id = setInterval(tick, 6000);
    return () => { stop = true; clearInterval(id); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting]);

  if (!info.data) return null;
  const d = info.data;
  const connected = d.enabled && d.status === "CONNECTED";
  return (
    <div className="space-y-4">
      <ConfirmDialog open={offAsk} onClose={() => setOffAsk(false)} onConfirm={async () => { await disable.run(); setOffAsk(false); }} loading={disable.loading} danger title={t("lw.wa.unlink")} body={t("lw.wa.confirmOff")} confirmLabel={t("lw.wa.unlink")} cancelLabel={t("common.cancel")} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-ink-2">{t("lw.wa.what")}</p>
        {d.enabled && <Badge tone={connected ? "green" : "amber"}>{connected ? t("evo.connected") : t("evo.waiting")}</Badge>}
      </div>
      {!d.available && <Alert tone="blue">{t("evo.unavailable")}</Alert>}
      {d.available && !d.enabled && write && (
        <>
          <ErrorText error={enable.error} />
          <Button size="lg" className="!bg-emerald-600 !text-white hover:!bg-emerald-700 shadow-[0_10px_30px_-12px_rgba(5,150,105,.8)]" loading={enable.loading} onClick={() => void enable.run()}><Icon name="chat" className="h-5 w-5" />{t("lw.wa.link")}</Button>
        </>
      )}
      {d.enabled && !connected && (
        <WhatsAppQrPanel qr={qr?.qr} pairingCode={qr?.pairingCode} />
      )}
      {connected && (
        <div className="space-y-3">
          <Alert tone="green">{t("lw.wa.linked")}{d.phone ? <> <b dir="ltr">+{d.phone}</b></> : null}</Alert>
          <label className="flex items-center justify-between gap-3 rounded-[14px] ring-1 ring-line bg-surface-2 p-4"><span><b className="block text-ink">{t("lw.wa.daily")}</b><span className="text-sm text-muted">{t("lw.wa.dailyHint")}</span></span>
            <Switch disabled={!write || toggle.loading} label={t("lw.wa.daily")} checked={d.waReport} onChange={(on) => void toggle.run(on)} /></label>
          {write && <Button variant="secondary" loading={now.loading} onClick={() => { setSent(null); void now.run(); }}>{t("lw.wa.sendNow")}</Button>}
          <ErrorText error={now.error ?? toggle.error} />
          {sent === true && <Alert tone="green">{t("lw.wa.sent")}</Alert>}
          {sent === false && <Alert tone="amber">{t("lw.wa.notSent")}</Alert>}
        </div>
      )}
      {d.enabled && write && (
        <div className="border-t pt-3"><ErrorText error={disable.error} />
          <Button variant="danger" loading={disable.loading} onClick={() => setOffAsk(true)}>{t("lw.wa.unlink")}</Button></div>
      )}
    </div>
  );
}
