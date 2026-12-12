"use client";

import QRCode from "qrcode";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api } from "@/lib/client";
import { useAction, useApi } from "@/components/hooks";
import { useT } from "@/components/i18n-provider";
import { CardFace, WalletButtons } from "@/components/loyalty/card-face";
import { useCardPush } from "@/lib/use-card-push";
import { Button, ErrorText, Loading, Select } from "@/components/ui";

type Card = {
  serial: string; token: string; title: string; shopName: string; type: "POINTS" | "STAMPS" | "CASHBACK"; name: string; points: number; stamps: number; stampsNeeded: number; rewardText: string;
  rewardReady: boolean; rewardsEarned: number; currency: string; color: string; textColor: string; logoUrl: string; message: string; terms: string; marketing: boolean; appleUrl?: string | null; googleUrl?: string | null;
  inviteUrl: string; referralReward: number; friendsInvited: number; reviewUrl: string | null; hasBirthday: boolean;
};

/** The member's card on the web: show its QR at the counter, add it to Apple / Google Wallet, and switch the shop's notifications on or off. */
export default function LoyaltyCardPage() {
  return <Suspense fallback={<Loading />}><CardView /></Suspense>;
}

function CardView() {
  const t = useT();
  const q = useSearchParams();
  // the link carries the card's secret; opened from a notification or the home screen it may be bare, so the copy kept on this phone answers
  const [kept] = useState<{ serial?: string; token?: string }>(() => { try { return JSON.parse(localStorage.getItem("loyalty-card") ?? "{}"); } catch { return {}; } });
  const serial = q.get("s") ?? kept.serial ?? "", token = q.get("t") ?? kept.token ?? "";
  const push = useCardPush(serial, token);
  // turning notifications on is part of getting the card: the popup stays until they are on; "not now" only hides it until the next visit
  const [later, setLater] = useState(false);
  const mustAsk = !later && (push.state === "off" || push.state === "busy" || push.state === "needs-install" || push.state === "denied");
  const c = useApi<Card>(serial && token ? `wallet/cards/${serial}?t=${encodeURIComponent(token)}` : null);
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => { if (serial) void QRCode.toDataURL(serial, { margin: 1, width: 320 }).then(setQr); }, [serial]);
  useEffect(() => { if (serial && token) try { localStorage.setItem("loyalty-card", JSON.stringify({ serial, token })); } catch { /* private mode */ } }, [serial, token]);
  const toggle = useAction(async (ok: boolean) => { await api(`wallet/cards/${serial}/marketing?t=${encodeURIComponent(token)}`, { method: "PUT", body: { ok } }); await c.reload(); });
  const [bd, setBd] = useState({ day: "", month: "" });
  const birthday = useAction(async () => { await api(`wallet/cards/${serial}/birthday?t=${encodeURIComponent(token)}`, { method: "PUT", body: { day: Number(bd.day), month: Number(bd.month) } }); await c.reload(); });
  const [copied, setCopied] = useState(false);
  if (!serial || !token) return <p className="s-card mx-auto mt-10 max-w-md p-10 text-center">{t("lc.cardMissing")}</p>;
  if (c.error) return <p className="s-card mx-auto mt-10 max-w-md p-10 text-center">{t("lc.cardMissing")}</p>;
  if (!c.data) return <Loading />;
  const d = c.data;
  const lbl = { points: t("lc.points"), cashback: t("lc.cashback"), stamps: t("lc.stamps"), reward: t("lc.reward"), member: t("lc.member"), news: t("lc.news") };
  return (
    <div className="mx-auto max-w-md space-y-5 py-4 text-center">
      <h1 className="text-2xl font-extrabold">{t("lc.yourCard")}</h1>
      <div className="flex justify-center"><CardFace d={{ ...d, qr, labels: lbl }} /></div>
      {d.rewardReady && <p className="rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">{t("lc.rewardReady", { reward: d.rewardText })}</p>}
      <p className="text-sm text-[var(--s-mute)]">{t("lc.showQr")}</p>
      {mustAsk && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="push-title">
          <div className="s-card w-full max-w-sm space-y-4 p-6 text-center">
            <div className="text-5xl">🔔</div>
            <h2 id="push-title" className="text-xl font-extrabold">{t("lc.popTitle", { shop: d.shopName })}</h2>
            <p className="text-sm text-[var(--s-mute)]">{t("lc.popBody")}</p>
            {push.state === "needs-install" && <p className="rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-800">{t("lc.pushIos")}</p>}
            {push.state === "denied" && <p className="rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-800">{t("lc.pushDenied")}</p>}
            {(push.state === "off" || push.state === "busy") && <Button className="w-full" size="lg" loading={push.state === "busy"} onClick={() => void push.enable()}>{t("lc.pushBtn")}</Button>}
            <button type="button" className="text-xs text-[var(--s-mute)] underline" onClick={() => setLater(true)}>{t("lc.popLater")}</button>
          </div>
        </div>
      )}
      {push.state !== "unsupported" && (
        <div className="s-card space-y-2 p-4 text-start">
          <p className="font-bold">🔔 {t("lc.pushTitle", { shop: d.shopName })}</p>
          {push.state === "needs-install" && <p className="text-sm text-[var(--s-mute)]">{t("lc.pushIos")}</p>}
          {push.state === "denied" && <p className="text-sm text-[var(--s-mute)]">{t("lc.pushDenied")}</p>}
          {push.state === "on" && <p className="text-sm font-semibold text-emerald-700">✅ {t("lc.pushOn")}</p>}
          {(push.state === "off" || push.state === "busy") && <p className="text-sm text-[var(--s-mute)]">{t("lc.pushHint")}</p>}
          {(push.state === "off" || push.state === "busy") && <Button className="w-full" loading={push.state === "busy"} onClick={() => void push.enable()}>{t("lc.pushBtn")}</Button>}
          {push.state === "on" && <button type="button" className="text-xs text-[var(--s-mute)] underline" onClick={() => void push.disable()}>{t("lc.pushOff")}</button>}
        </div>
      )}
      {(d.appleUrl || d.googleUrl) && (
        <details className="s-card p-4 text-start">
          <summary className="cursor-pointer text-sm font-bold">{t("lc.alsoWallet")}</summary>
          <div className="mt-3 space-y-2">
            <WalletButtons appleUrl={d.appleUrl} googleUrl={d.googleUrl} labels={{ apple: t("lc.addApple"), google: t("lc.addGoogle") }} />
            <p className="text-xs text-[var(--s-mute)]">{t("lc.walletAllow")}</p>
          </div>
        </details>
      )}
      {d.referralReward > 0 && (
        <div className="s-card space-y-3 p-4 text-start">
          <p className="font-bold">{t("lc.inviteTitle", { n: d.referralReward, unit: d.type === "STAMPS" ? t("lc.unitStamps") : t("lc.unitPoints") })}</p>
          <p className="text-sm text-[var(--s-mute)]">{t("lc.inviteHint")}{d.friendsInvited > 0 ? ` · ${t("lc.invitedCount", { n: d.friendsInvited })}` : ""}</p>
          <div className="flex flex-wrap gap-2">
            <a className="inline-flex h-10 items-center rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white" target="_blank" rel="noopener" href={`https://wa.me/?text=${encodeURIComponent(t("lc.inviteText", { shop: d.shopName, url: d.inviteUrl }))}`}>{t("lc.inviteWa")}</a>
            <Button variant="secondary" onClick={() => { void navigator.clipboard?.writeText(d.inviteUrl).then(() => setCopied(true)); }}>{copied ? t("lc.copied") : t("lc.copyLink")}</Button>
          </div>
        </div>
      )}
      {d.reviewUrl && <a href={d.reviewUrl} target="_blank" rel="noopener" className="s-card flex items-center justify-center gap-2 p-4 text-sm font-bold">⭐ {t("lc.reviewUs")}</a>}
      {!d.hasBirthday && (
        <form className="s-card space-y-2 p-4 text-start" onSubmit={(e) => { e.preventDefault(); void birthday.run(); }}>
          <p className="text-sm font-bold">{t("lc.birthdayLabel")}</p>
          <div className="flex gap-2">
            <Select value={bd.day} onChange={(e) => setBd({ ...bd, day: e.target.value })} aria-label={t("lc.day")}><option value="">{t("lc.day")}</option>{Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</Select>
            <Select value={bd.month} onChange={(e) => setBd({ ...bd, month: e.target.value })} aria-label={t("lc.month")}><option value="">{t("lc.month")}</option>{Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</Select>
            <Button type="submit" variant="secondary" disabled={!bd.day || !bd.month} loading={birthday.loading}>{t("common.save")}</Button>
          </div>
          <ErrorText error={birthday.error} />
        </form>
      )}
      <label className="s-card flex items-start gap-3 p-4 text-start text-sm">
        <input type="checkbox" className="mt-1" checked={d.marketing} disabled={toggle.loading} onChange={(e) => void toggle.run(e.target.checked)} />
        <span>{t("lc.consent", { shop: d.shopName })}</span>
      </label>
      <ErrorText error={toggle.error} />
      <p className="text-xs text-[var(--s-mute)]">{t("lc.saveLink")}</p>
      {d.terms && <details className="text-start text-xs text-[var(--s-mute)]"><summary className="cursor-pointer">{t("lc.terms")}</summary><p className="mt-2 whitespace-pre-line">{d.terms}</p></details>}
    </div>
  );
}
