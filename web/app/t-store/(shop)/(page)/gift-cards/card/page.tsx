"use client";

import QRCode from "qrcode";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api } from "@/lib/client";
import { money } from "@/lib/format";
import { useAction, useApi } from "@/components/hooks";
import { useI18n } from "@/components/i18n-provider";
import { WalletButtons } from "@/components/loyalty/card-face";
import { Button, ErrorText, Field, Input, Loading } from "@/components/ui";

type Gift = {
  serial: string; code: string; status: "PENDING" | "ACTIVE" | "VOID"; initialMinor: number; balanceMinor: number; currency: string; recipientName: string; buyerName: string; message: string;
  expiresAt: string | null; shopName: string; color: string; textColor: string; logoUrl: string; payNote: string | null; appleUrl: string | null; googleUrl: string | null;
  history: { deltaMinor: number; reason: string; couponCode: string | null; createdAt: string }[]; couponCode?: string; couponMinor?: number;
};

/** The gift card's own page: balance and QR for the counter, Apple / Google Wallet, and a one-time coupon to spend it online. */
export default function GiftCardPage() {
  return <Suspense fallback={<Loading />}><GiftView /></Suspense>;
}

function GiftView() {
  const { t, locale } = useI18n();
  const q = useSearchParams();
  const serial = q.get("s") ?? "", token = q.get("t") ?? "";
  const g = useApi<Gift>(serial && token ? `wallet/gifts/${serial}?t=${encodeURIComponent(token)}` : null);
  const [qr, setQr] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [coupon, setCoupon] = useState<{ code: string; minor: number } | null>(null);
  useEffect(() => { if (serial) void QRCode.toDataURL(serial, { margin: 1, width: 320 }).then(setQr); }, [serial]);
  const use = useAction(async () => { const r = await api<Gift>(`wallet/gifts/${serial}/coupon?t=${encodeURIComponent(token)}`, { body: { amount: Number(amount) } }); setCoupon({ code: r.couponCode!, minor: r.couponMinor! }); setAmount(""); await g.reload(); });
  if (!serial || !token || g.error) return <p className="s-card mx-auto mt-10 max-w-md p-10 text-center">{t("gcs.missing")}</p>;
  if (!g.data) return <Loading />;
  const d = g.data;
  const m = (v: number) => money(v, d.currency, locale);
  return (
    <div className="mx-auto max-w-md space-y-5 py-4 text-center">
      <div className="mx-auto w-full max-w-[360px] rounded-[22px] p-6 text-start shadow-[0_18px_40px_-18px_rgb(0_0_0/.45)]" style={{ background: d.color, color: d.textColor }}>
        <div className="flex items-center gap-3"><img src={d.logoUrl} alt="" className="h-10 w-10 rounded-full bg-white object-cover" /><p className="font-bold">{d.shopName}</p></div>
        <p className="mt-6 text-[11px] font-semibold uppercase opacity-75">{t("gcs.balance")}</p>
        <p className="text-[34px] font-extrabold tnum">{m(d.balanceMinor)}</p>
        <div className="mt-3 flex items-end justify-between gap-3">
          <div className="text-[12px]">{d.recipientName && <p>{t("gcs.to", { name: d.recipientName })}</p>}<p dir="ltr" className="font-mono">{d.code}</p></div>
          {qr && d.status === "ACTIVE" && <img src={qr} alt="" className="h-20 w-20 rounded-lg bg-white p-1" />}
        </div>
      </div>
      {d.message && <p className="s-card p-4 text-sm whitespace-pre-line">“{d.message}”{d.buyerName ? <span className="mt-1 block text-[var(--s-mute)]">— {d.buyerName}</span> : null}</p>}
      {d.status === "PENDING" && <div className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900"><p className="font-bold">{t("gcs.pending")}</p>{d.payNote && <p className="mt-1 whitespace-pre-line">{d.payNote}</p>}<p className="mt-2 text-xs">{t("gcs.keepLink")}</p></div>}
      {d.status === "VOID" && <p className="rounded-xl bg-slate-100 p-4 text-sm">{t("gcs.void")}</p>}
      {d.status === "ACTIVE" && (
        <>
          <p className="text-sm text-[var(--s-mute)]">{t("gcs.showQr")}</p>
          <WalletButtons appleUrl={d.appleUrl} googleUrl={d.googleUrl} labels={{ apple: t("lc.addApple"), google: t("lc.addGoogle") }} />
          <form className="s-card space-y-3 p-4 text-start" onSubmit={(e) => { e.preventDefault(); void use.run(); }}>
            <p className="font-bold">{t("gcs.useOnline")}</p>
            <p className="text-sm text-[var(--s-mute)]">{t("gcs.useOnlineHint")}</p>
            <div className="flex items-end gap-2">
              <Field className="flex-1" label={t("gcs.amountIn", { cur: d.currency })}><Input dir="ltr" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
              <Button type="submit" disabled={!Number(amount)} loading={use.loading}>{t("gcs.makeCoupon")}</Button>
            </div>
            <ErrorText error={use.error} />
            {coupon && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">{t("gcs.couponReady", { amount: m(coupon.minor) })} <b dir="ltr" className="font-mono">{coupon.code}</b></p>}
          </form>
        </>
      )}
      {d.expiresAt && <p className="text-xs text-[var(--s-mute)]">{t("gcs.expires", { d: new Date(d.expiresAt).toLocaleDateString(locale === "ar" ? "ar-EG" : "en-GB") })}</p>}
      <p className="text-xs text-[var(--s-mute)]">{t("lc.saveLink")}</p>
    </div>
  );
}
