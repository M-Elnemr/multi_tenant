"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api } from "@/lib/client";
import { money } from "@/lib/format";
import { useAction, useApi } from "@/components/hooks";
import { useI18n } from "@/components/i18n-provider";
import { PhoneInput } from "@/components/inputs";
import { Button, ErrorText, Field, Input, Loading } from "@/components/ui";

type Receipt = {
  number: string; at: string; subtotalMinor: number; discountMinor: number; totalMinor: number; currency: string; paymentMethod: string; shopName: string; shopPhone: string | null; address: string | null;
  lines: { name: string; variant: string | null; quantity: number; unitPriceMinor: number; lineTotalMinor: number }[];
  loyalty: { type: "POINTS" | "STAMPS" | "CASHBACK"; earnPercent: number; codeRequired: boolean; shopName: string; referralReward: number } | null; claimable: boolean; claimed: boolean;
};

/** The digital receipt behind the QR printed at the counter: what was bought, and "put the points of this purchase on my loyalty card". */
export default function ReceiptPage() {
  return <Suspense fallback={<Loading />}><ReceiptView /></Suspense>;
}

function ReceiptView() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const o = useSearchParams().get("o") ?? "";
  const r = useApi<Receipt>(/^[0-9a-f-]{36}$/i.test(o) ? `shop/receipts/${o}` : null);
  const [f, setF] = useState({ name: "", phone: "", code: "", marketing: false });
  const [sent, setSent] = useState(false);
  const claim = useAction(async () => {
    const c = await api<{ serial: string; token: string }>(`shop/receipts/${o}/claim`, { body: { name: f.name, phone: f.phone, code: f.code || undefined, marketing: f.marketing } });
    try { localStorage.setItem("loyalty-card", JSON.stringify({ serial: c.serial, token: c.token })); } catch { /* private mode */ }
    router.push(`/loyalty/card?s=${c.serial}&t=${c.token}`);
  });
  const code = useAction(async () => { const x = await api<{ codeSent: boolean }>("shop/loyalty/join/code", { body: { phone: f.phone } }); if (x.codeSent) setSent(true); else await claim.run(); });
  if (r.error || !o) return <p className="s-card mx-auto mt-10 max-w-md p-10 text-center">{t("rc.missing")}</p>;
  if (!r.data) return <Loading />;
  const d = r.data;
  const m = (v: number) => money(v, d.currency, locale);
  const gain = d.loyalty ? (d.loyalty.type === "STAMPS" ? t("rc.gainStamp") : t("rc.gainPoints", { n: Math.floor((d.totalMinor / 100) * d.loyalty.earnPercent / 100) })) : "";
  return (
    <div className="mx-auto max-w-md space-y-5 py-4">
      <div className="s-card space-y-3 p-5">
        <div className="text-center"><p className="text-xl font-extrabold">{d.shopName}</p>{d.address && <p className="text-xs text-[var(--s-mute)]">{d.address}</p>}{d.shopPhone && <p className="text-xs text-[var(--s-mute)]" dir="ltr">{d.shopPhone}</p>}</div>
        <div className="flex justify-between border-y border-dashed border-[var(--s-line)] py-2 text-xs text-[var(--s-mute)]"><span dir="ltr">{d.number}</span><span>{new Date(d.at).toLocaleString(locale === "ar" ? "ar-EG" : "en-GB")}</span></div>
        <ul className="space-y-2 text-sm">
          {d.lines.map((l, i) => <li key={i} className="flex justify-between gap-3"><span>{l.name}{l.variant ? ` (${l.variant})` : ""} <span className="text-[var(--s-mute)]" dir="ltr">× {l.quantity}</span></span><span className="tnum">{m(l.lineTotalMinor)}</span></li>)}
        </ul>
        <div className="space-y-1 border-t border-dashed border-[var(--s-line)] pt-2 text-sm">
          {d.discountMinor > 0 && <p className="flex justify-between"><span>{t("rc.discount")}</span><span className="tnum">-{m(d.discountMinor)}</span></p>}
          <p className="flex justify-between text-lg font-extrabold"><span>{t("rc.total")}</span><span className="tnum">{m(d.totalMinor)}</span></p>
        </div>
      </div>
      {d.claimable && d.loyalty ? (
        <form className="s-card space-y-3 p-5" onSubmit={(e) => { e.preventDefault(); void (sent ? claim.run() : code.run()); }}>
          <p className="text-lg font-extrabold">{t("rc.claimTitle")}</p>
          <p className="text-sm text-[var(--s-mute)]">{t("rc.claimHint", { gain })}</p>
          <Field label={t("form.name")}><Input value={f.name} maxLength={120} required onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label={t("register.phone")}><PhoneInput value={f.phone} onValue={(phone) => setF({ ...f, phone })} /></Field>
          {sent && <Field label={t("lc.codeLabel")} hint={t("lc.codeHint")}><Input dir="ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} required /></Field>}
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={f.marketing} onChange={(e) => setF({ ...f, marketing: e.target.checked })} /><span>{t("lc.consent", { shop: d.shopName })}</span></label>
          <ErrorText error={code.error ?? claim.error} />
          <Button type="submit" className="w-full" size="lg" loading={code.loading || claim.loading}>{sent || !d.loyalty.codeRequired ? t("rc.claim") : t("lc.sendCode")}</Button>
        </form>
      ) : d.claimed ? <p className="rounded-xl bg-emerald-50 p-4 text-center text-sm font-semibold text-emerald-800">{t("rc.claimed")}</p> : null}
      <p className="text-center text-xs text-[var(--s-mute)]">{t("rc.thanks")}</p>
    </div>
  );
}
