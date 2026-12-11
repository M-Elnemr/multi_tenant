"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";
import { money } from "@/lib/format";
import { useAction, useApi } from "@/components/hooks";
import { useI18n } from "@/components/i18n-provider";
import { PhoneInput } from "@/components/inputs";
import { Button, ErrorText, Field, Input, Loading, Textarea } from "@/components/ui";

type Options = { enabled: boolean; amounts: number[]; payNote: string; shopName: string; color: string; textColor: string; logoUrl: string; currency: string };

/** Buy a gift card on the website: the request waits until the shop confirms the payment, then the card works on the web and in Apple / Google Wallet. */
export default function GiftCardsPage() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const o = useApi<Options>("shop/gift-cards/options");
  const [f, setF] = useState({ amount: 0, buyerName: "", buyerPhone: "", recipientName: "", recipientPhone: "", message: "" });
  const send = useAction(async () => {
    const c = await api<{ serial: string; token: string }>("shop/gift-cards/request", { body: { ...f, recipientPhone: f.recipientPhone || undefined } });
    router.push(`/gift-cards/card?s=${c.serial}&t=${c.token}`);
  });
  if (!o.data) return <Loading />;
  const d = o.data;
  if (!d.enabled) return <div className="s-card mx-auto mt-10 max-w-md p-10 text-center text-[var(--s-mute)]">{t("gcs.off")}</div>;
  const amount = f.amount || d.amounts[0];
  return (
    <div className="mx-auto grid max-w-4xl gap-8 py-4 md:grid-cols-2 md:items-start">
      <div className="space-y-4 text-center md:text-start">
        <p className="s-eyebrow">{t("gcs.eyebrow")}</p>
        <h1 className="text-3xl font-extrabold sm:text-4xl">{t("gcs.title", { shop: d.shopName })}</h1>
        <p className="text-lg text-[var(--s-mute)]">{t("gcs.subtitle")}</p>
        <div className="mx-auto w-full max-w-[360px] rounded-[22px] p-6 text-start shadow-[0_18px_40px_-18px_rgb(0_0_0/.45)] md:mx-0" style={{ background: d.color, color: d.textColor }}>
          <div className="flex items-center gap-3"><img src={d.logoUrl} alt="" className="h-10 w-10 rounded-full bg-white object-cover" /><p className="font-bold">{d.shopName}</p></div>
          <p className="mt-6 text-[11px] font-semibold uppercase opacity-75">{t("gcs.giftCard")}</p>
          <p className="text-[34px] font-extrabold tnum">{money(amount * 100, d.currency, locale)}</p>
          {f.recipientName && <p className="mt-2 text-sm opacity-90">{t("gcs.to", { name: f.recipientName })}</p>}
        </div>
      </div>
      <form className="s-card space-y-3 p-6" onSubmit={(e) => { e.preventDefault(); void send.run(); }}>
        <p className="text-sm font-semibold">{t("gcs.amount")}</p>
        <div className="flex flex-wrap gap-2">
          {d.amounts.map((a) => <button key={a} type="button" onClick={() => setF({ ...f, amount: a })} className={`s-chip ${amount === a ? "!bg-[var(--brand)] !text-white" : ""}`}>{money(a * 100, d.currency, locale)}</button>)}
        </div>
        <Field label={t("gcs.yourName")}><Input value={f.buyerName} maxLength={120} required onChange={(e) => setF({ ...f, buyerName: e.target.value })} /></Field>
        <Field label={t("gcs.yourPhone")}><PhoneInput value={f.buyerPhone} onValue={(buyerPhone) => setF({ ...f, buyerPhone })} /></Field>
        <Field label={t("gcs.recipientName")}><Input value={f.recipientName} maxLength={120} onChange={(e) => setF({ ...f, recipientName: e.target.value })} /></Field>
        <Field label={t("gcs.recipientPhone")}><PhoneInput value={f.recipientPhone} onValue={(recipientPhone) => setF({ ...f, recipientPhone })} /></Field>
        <Field label={t("gcs.message")}><Textarea rows={2} maxLength={300} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} /></Field>
        {d.payNote && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 whitespace-pre-line">{t("gcs.howToPay")}: {d.payNote}</p>}
        <ErrorText error={send.error} />
        <Button type="submit" size="lg" className="w-full" loading={send.loading}>{t("gcs.request")}</Button>
        <p className="text-center text-xs text-[var(--s-mute)]">{t("gcs.note")}</p>
      </form>
    </div>
  );
}
