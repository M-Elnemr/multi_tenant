"use client";

import { Suspense, useEffect, useState, useSyncExternalStore } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api } from "@/lib/client";
import { useAction, useApi } from "@/components/hooks";
import { useT } from "@/components/i18n-provider";
import { PhoneInput } from "@/components/inputs";
import { CardFace } from "@/components/loyalty/card-face";
import { Button, ErrorText, Field, Input, Loading, Select } from "@/components/ui";

type Program = {
  enabled: boolean; joinOpen: boolean; type: "POINTS" | "STAMPS" | "CASHBACK"; title: string; shopName: string; color: string; textColor: string; logoUrl: string;
  stampsNeeded: number; rewardText: string; earnPercent: number; welcomePoints: number; referralReward: number; birthdayReward: number; terms: string; currency: string; apple: boolean; google: boolean; codeRequired: boolean;
};
type Card = { serial: string; token: string };
const CARD_KEY = "loyalty-card";

/** The page behind the shop's QR poster: the customer joins with their phone (one WhatsApp code from the platform number) and gets their card. */
export default function JoinLoyaltyPage() {
  return <Suspense fallback={<Loading />}><JoinLoyalty /></Suspense>;
}

function JoinLoyalty() {
  const t = useT();
  const router = useRouter();
  const ref = (useSearchParams().get("ref") ?? "").slice(0, 8);
  const p = useApi<Program>("shop/loyalty/program");
  const [f, setF] = useState({ name: "", phone: "", code: "", marketing: false, birthMonth: "", birthDay: "" });
  const [sent, setSent] = useState(false);
  const savedRaw = useSyncExternalStore(() => () => {}, () => { try { return localStorage.getItem(CARD_KEY); } catch { return null; } }, () => null);
  let saved: Card | null = null;
  try { saved = savedRaw ? (JSON.parse(savedRaw) as Card) : null; } catch { saved = null; }
  const open = (c: Card) => { try { localStorage.setItem(CARD_KEY, JSON.stringify({ serial: c.serial, token: c.token })); } catch { /* private mode */ } router.push(`/loyalty/card?s=${c.serial}&t=${c.token}`); };
  useEffect(() => { if (saved && !ref) router.replace(`/loyalty/card?s=${saved.serial}&t=${saved.token}`); });   // the web card is the home of the program: a returning member lands on it
  const join = useAction(async () => { open(await api<Card>("shop/loyalty/join", { body: { name: f.name, phone: f.phone, code: f.code || undefined, marketing: f.marketing, ref: ref || undefined, birthMonth: f.birthMonth && f.birthDay ? Number(f.birthMonth) : undefined, birthDay: f.birthMonth && f.birthDay ? Number(f.birthDay) : undefined } })); });
  const code = useAction(async () => { const r = await api<{ codeSent: boolean }>("shop/loyalty/join/code", { body: { phone: f.phone } }); if (r.codeSent) setSent(true); else await join.run(); });
  if (!p.data) return <Loading />;
  const d = p.data;
  const lbl = { points: t("lc.points"), cashback: t("lc.cashback"), stamps: t("lc.stamps"), reward: t("lc.reward"), member: t("lc.member"), news: t("lc.news") };
  const promise = d.type === "STAMPS" ? t("lc.posterStamps", { n: d.stampsNeeded, reward: d.rewardText }) : d.type === "CASHBACK" ? t("lc.posterCashback", { n: d.earnPercent }) : t("lc.posterPoints", { n: d.earnPercent });
  if (!d.enabled) return <div className="s-card mx-auto mt-10 max-w-md p-10 text-center text-[var(--s-mute)]">{t("lc.joinOff")}</div>;
  return (
    <div className="mx-auto grid max-w-4xl gap-8 py-4 md:grid-cols-2 md:items-center">
      <div className="space-y-4 text-center md:text-start">
        <p className="s-eyebrow">{t("lc.joinEyebrow")}</p>
        <h1 className="text-3xl font-extrabold sm:text-4xl">{d.title}</h1>
        <p className="text-lg text-[var(--s-mute)]">{promise}</p>
        {d.welcomePoints > 0 && d.type !== "STAMPS" && <p className="s-badge inline-block">{t("lc.welcomeGift", { n: d.welcomePoints })}</p>}
        {ref && d.referralReward > 0 && <p className="rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">{t("lc.invitedBanner", { n: d.referralReward, unit: d.type === "STAMPS" ? t("lc.unitStamps") : t("lc.unitPoints") })}</p>}
        <div className="flex justify-center md:justify-start"><CardFace d={{ title: d.title, logoUrl: d.logoUrl, color: d.color, textColor: d.textColor, type: d.type, points: d.type === "STAMPS" ? 0 : d.welcomePoints, stamps: 0, stampsNeeded: d.stampsNeeded, rewardText: d.rewardText, currency: d.currency, labels: lbl }} /></div>
      </div>
      <div className="s-card space-y-4 p-6">
        {saved && <button type="button" onClick={() => open(saved)} className="w-full rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">{t("lc.haveCard")}</button>}
        {!d.joinOpen ? <p className="text-center text-[var(--s-mute)]">{t("lc.joinClosed")}</p> : (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void (sent ? join.run() : code.run()); }}>
            <h2 className="text-xl font-extrabold">{t("lc.joinTitle")}</h2>
            <Field label={t("form.name")}><Input value={f.name} maxLength={120} onChange={(e) => setF({ ...f, name: e.target.value })} required /></Field>
            <Field label={t("register.phone")}><PhoneInput value={f.phone} onValue={(phone) => setF({ ...f, phone })} /></Field>
            <Field label={d.birthdayReward > 0 ? t("lc.birthdayGiftLabel", { n: d.birthdayReward, unit: d.type === "STAMPS" ? t("lc.unitStamps") : t("lc.unitPoints") }) : t("lc.birthdayLabel")} hint={t("lc.birthdayHint")}>
              <div className="flex gap-2">
                <Select value={f.birthDay} onChange={(e) => setF({ ...f, birthDay: e.target.value })} aria-label={t("lc.day")}><option value="">{t("lc.day")}</option>{Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</Select>
                <Select value={f.birthMonth} onChange={(e) => setF({ ...f, birthMonth: e.target.value })} aria-label={t("lc.month")}><option value="">{t("lc.month")}</option>{Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</Select>
              </div>
            </Field>
            {sent && <Field label={t("lc.codeLabel")} hint={t("lc.codeHint")}><Input dir="ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} required /></Field>}
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={f.marketing} onChange={(e) => setF({ ...f, marketing: e.target.checked })} /><span>{t("lc.consent", { shop: d.shopName })}</span></label>
            <ErrorText error={code.error ?? join.error} />
            <Button type="submit" className="w-full" size="lg" loading={code.loading || join.loading}>{sent ? t("lc.getCard") : d.codeRequired ? t("lc.sendCode") : t("lc.getCard")}</Button>
            <p className="text-center text-xs text-[var(--s-mute)]">{t("lc.webNote")}</p>
            {d.terms && <details className="text-xs text-[var(--s-mute)]"><summary className="cursor-pointer">{t("lc.terms")}</summary><p className="mt-2 whitespace-pre-line">{d.terms}</p></details>}
          </form>
        )}
      </div>
    </div>
  );
}
