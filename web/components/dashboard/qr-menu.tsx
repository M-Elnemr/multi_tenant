"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { useApi } from "../hooks";
import { useI18n } from "../i18n-provider";
import { Icon } from "../icons";
import { Button, Field, Input } from "../ui";
import { CardSkeletons, CopyField, Panel, PanelHead } from "./marketing/kit";

/** Table cards for the QR menu: one QR per table (the menu opens with the table number, which goes with the order). */
export default function QrMenuScreen() {
  const { t } = useI18n();
  const d = useApi<{ joinUrl: string; shopName: string; cardTitle: string; color: string; cardColor: string; textColor: string }>("store/loyalty/card");
  const [tables, setTables] = useState("10");
  const [codes, setCodes] = useState<{ n: number; url: string; qr: string }[]>([]);
  const base = d.data?.joinUrl.replace(/\/loyalty$/, "/menu");
  const count = Math.min(Math.max(Number(tables) || 0, 0), 60);
  useEffect(() => {
    if (!base) return;
    let alive = true;
    const list = count === 0 ? [{ n: 0, url: base }] : Array.from({ length: count }, (_, i) => ({ n: i + 1, url: `${base}?table=${i + 1}` }));
    void Promise.all(list.map(async (x) => ({ ...x, qr: await QRCode.toDataURL(x.url, { margin: 1, width: 360 }) }))).then((r) => alive && setCodes(r));
    return () => { alive = false; };
  }, [base, count]);
  if (!d.data || !base) return <CardSkeletons n={2} h="h-72" />;
  const color = d.data.cardColor || d.data.color;
  return (
    <div className="space-y-5">
      <Panel className="space-y-4 p-5 print:hidden">
        <PanelHead icon="utensils" title={t("qm.title")} hint={t("qm.hint")} />
        <div className="flex flex-wrap items-end gap-3">
          <Field label={t("qm.tables")} hint={t("qm.tablesHint")}><Input dir="ltr" inputMode="numeric" className="w-32" value={tables} onChange={(e) => setTables(e.target.value.replace(/\D/g, ""))} /></Field>
          <Button variant="ink" onClick={() => window.print()}><Icon name="print" className="h-4 w-4" />{t("lc.print")}</Button>
        </div>
        <CopyField value={base} href={base} />
      </Panel>
      <div id="qr-menu-cards" className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 print:grid-cols-3">
        {codes.map((c) => (
          <div key={c.n} className="break-inside-avoid overflow-hidden rounded-[18px] bg-white text-center text-slate-900 ring-1 ring-line">
            <div className="px-3 py-2.5 text-[14px] font-bold" style={{ background: color, color: d.data!.textColor }}>{d.data!.cardTitle || d.data!.shopName}</div>
            <img src={c.qr} alt="" className="mx-auto mt-3 h-36 w-36" />
            <p className="mt-1 text-[13px] font-semibold">{t("qm.scan")}</p>
            {c.n > 0 && <p className="pb-3 text-[22px] font-extrabold">{t("qm.table", { n: c.n })}</p>}
          </div>
        ))}
      </div>
      <style>{`@media print { body * { visibility: hidden; } #qr-menu-cards, #qr-menu-cards * { visibility: visible; } #qr-menu-cards { position: absolute; inset: 0; } }`}</style>
    </div>
  );
}
