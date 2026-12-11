"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { money } from "@/lib/format";
import { useAction, useApi, useMe } from "../hooks";
import { useI18n } from "../i18n-provider";
import { Icon } from "../icons";
import { ConfirmDialog } from "../overlay";
import { QrScan } from "../qr-scan";
import { useToast } from "../toast";
import { Alert, Avatar, Badge, Button, Empty, ErrorText, Field, Input, Select, Textarea } from "../ui";
import { CardFace, type CardFaceData } from "../loyalty/card-face";
import { useSection } from "./section";
import { CardSkeletons, ChoiceCard, CopyField, Figure, Panel, PanelHead, PillTabs, SwitchRow } from "./marketing/kit";

type CardType = "POINTS" | "STAMPS" | "CASHBACK";
type Branch = { id: string; name: string; latitude?: number | null; longitude?: number | null; nearbyText: string };
type Admin = {
  enabled: boolean; joinOpen: boolean; type: CardType; title: string; shopName: string; color: string; textColor: string; logoUrl: string; stampsNeeded: number; rewardText: string;
  earnPercent: number; minRedeem: number; welcomePoints: number; terms: string; currency: string; apple: boolean; google: boolean; codeRequired: boolean;
  cardColor: string; cardTitle: string; nearbyText: string; joinUrl: string; branches: Branch[]; members: number; appleCards: number; marketingOk: number; pushPriceMinor: number; balanceMinor: number;
  referralReward: number; birthdayReward: number; birthdayText: string; reviewUrl: string; reviewAsk: boolean; reviewText: string; winbackDays: number; winbackReward: number; winbackText: string;
  referrals: number; tags: string[]; appleKeys: AppleStatus;
};
type AppleStatus = { connected: boolean; passTypeId: string | null; teamId: string | null; expiresAt: string | null; wwdrNeeded: boolean };
type Audience = { target: string; members: number; appleCards: number; webCards: number; maxCostMinor: number; pushPriceMinor: number; balanceMinor: number };
type Looked = { serial: string; name: string; phone: string; type: CardType; points: number; stamps: number; stampsNeeded: number; rewardText: string; rewardReady: boolean; rewardsEarned: number; currency: string; history: { delta: number; reason: string; createdAt: string }[] };
type Member = { serial: string; name: string; phone: string; points: number; stamps: number; rewardsEarned: number; joinedAt: string; marketing: boolean; apple: boolean; invited: number };
type Campaign = { id: string; message: string; audience: number; sentApple: number; sentGoogle: number; sentWeb: number; skippedLimit: number; chargedMinor: number; createdAt: string; kind: string; target: string };

const TABS = ["card", "grow", "poster", "scan", "members", "notify"] as const;
const TARGETS = ["ALL", "INACTIVE_30", "INACTIVE_60", "INACTIVE_90", "ACTIVE_30", "NEW_30", "NEVER_BOUGHT", "REWARD_READY", "VIP", "BIRTHDAY_MONTH"] as const;
type Tab = (typeof TABS)[number];

/** A scanned QR: the card's serial (or a card link holding it). */
export function parseCardCode(raw: string): string | null {
  const m = raw.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  return m ? m[0] : null;
}

export function useCardLabels() {
  const { t } = useI18n();
  return { points: t("lc.points"), cashback: t("lc.cashback"), stamps: t("lc.stamps"), reward: t("lc.reward"), member: t("lc.member"), news: t("lc.news") };
}

export default function LoyaltyCardScreen() {
  const { t } = useI18n();
  const { can } = useMe();
  const manage = can("growth.manage");
  const allowed: Tab[] = manage ? [...TABS] : can("loyalty.scan") ? ["scan", "members"] : ["members"];
  const [tab, go] = useSection(TABS, manage ? "card" : "scan");
  const open = allowed.includes(tab) ? tab : allowed[0];
  const labels: Record<Tab, [string, "award" | "qr" | "camera" | "users" | "bell" | "sparkles"]> = { card: [t("lc.tabCard"), "award"], grow: [t("lc.tabGrow"), "sparkles"], poster: [t("lc.tabPoster"), "qr"], scan: [t("lc.tabScan"), "camera"], members: [t("lc.tabMembers"), "users"], notify: [t("lc.tabNotify"), "bell"] };
  return (
    <div className="space-y-5">
      <PillTabs id="loyalty" value={open} onChange={(k) => go(k)} tabs={allowed.map((k) => ({ key: k, label: labels[k][0], icon: labels[k][1] }))} />
      {open === "card" ? <CardSettings /> : open === "grow" ? <Grow /> : open === "poster" ? <Poster /> : open === "scan" ? <Scanner /> : open === "members" ? <Members /> : <Notify />}
    </div>
  );
}

// ---- the card: type, rules, design, nearby lines --------------------------------------------------------------------------

function CardSettings() {
  const { t } = useI18n();
  const toast = useToast();
  const lbl = useCardLabels();
  const d = useApi<Admin>("store/loyalty/card");
  const [edit, setEdit] = useState<Admin | null>(null);
  const f = edit ?? d.data;
  const save = useAction(async () => {
    if (!f) return;
    const r = await api<Admin>("store/loyalty/card", { method: "PUT", body: {
      enabled: f.enabled, joinOpen: f.joinOpen, type: f.type, earnPercent: Number(f.earnPercent), minRedeem: Number(f.minRedeem), stampsNeeded: Number(f.stampsNeeded), rewardText: f.rewardText,
      cardTitle: f.cardTitle, cardColor: f.cardColor, textColor: f.textColor, welcomePoints: Number(f.welcomePoints), terms: f.terms, nearbyText: f.nearbyText,
      branches: f.branches.map((b) => ({ id: b.id, nearbyText: b.nearbyText })),
    } });
    setEdit(null); toast(t("common.saved")); await d.reload(); void r;
  });
  if (!f) return <CardSkeletons n={2} className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]" h="h-96" />;
  const set = (p: Partial<Admin>) => setEdit({ ...f, ...p });
  const preview: CardFaceData = { title: f.cardTitle || f.shopName, logoUrl: f.logoUrl, color: f.cardColor || f.color, textColor: f.textColor, type: f.type, points: f.type === "STAMPS" ? 0 : 120, stamps: Math.min(3, f.stampsNeeded),
    stampsNeeded: Number(f.stampsNeeded) || 10, rewardText: f.rewardText, currency: f.currency, name: t("lc.sampleName"), labels: lbl };
  return (
    <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr] lg:items-start">
      <Panel className="space-y-5 p-5">
        <PanelHead icon="award" title={t("lc.title")} hint={t("lc.hint")} />
        <SwitchRow title={t("lc.enabled")} hint={t("lc.enabledHint")} checked={f.enabled} onChange={(v) => set({ enabled: v })} />
        <div>
          <p className="mb-2 text-[13px] font-semibold text-ink">{t("lc.type")}</p>
          <div className="grid gap-2.5 sm:grid-cols-3">
            <ChoiceCard active={f.type === "STAMPS"} onClick={() => set({ type: "STAMPS" })} icon="star" title={t("lc.typeStamps")} hint={t("lc.typeStampsHint")} />
            <ChoiceCard active={f.type === "POINTS"} onClick={() => set({ type: "POINTS" })} icon="award" title={t("lc.typePoints")} hint={t("lc.typePointsHint")} />
            <ChoiceCard active={f.type === "CASHBACK"} onClick={() => set({ type: "CASHBACK" })} icon="wallet" title={t("lc.typeCashback")} hint={t("lc.typeCashbackHint")} />
          </div>
        </div>
        {f.type === "STAMPS" ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("lc.stampsNeeded")}><Input dir="ltr" inputMode="numeric" value={String(f.stampsNeeded)} onChange={(e) => set({ stampsNeeded: Number(e.target.value.replace(/\D/g, "")) })} /></Field>
            <Field label={t("lc.rewardText")} hint={t("lc.rewardHint")}><Input maxLength={120} value={f.rewardText} onChange={(e) => set({ rewardText: e.target.value })} /></Field>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={f.type === "CASHBACK" ? t("lc.cashbackPercent") : t("lc.earnPercent")}><Input dir="ltr" inputMode="numeric" value={String(f.earnPercent)} onChange={(e) => set({ earnPercent: Number(e.target.value.replace(/\D/g, "")) })} /></Field>
            <Field label={t("lc.minRedeem")}><Input dir="ltr" inputMode="numeric" value={String(f.minRedeem)} onChange={(e) => set({ minRedeem: Number(e.target.value.replace(/\D/g, "")) })} /></Field>
            <Field label={t("lc.welcome")} hint={t("lc.welcomeHint")}><Input dir="ltr" inputMode="numeric" value={String(f.welcomePoints)} onChange={(e) => set({ welcomePoints: Number(e.target.value.replace(/\D/g, "")) })} /></Field>
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-[1fr_auto_auto]">
          <Field label={t("lc.cardTitle")} hint={t("lc.cardTitleHint")}><Input maxLength={60} value={f.cardTitle} placeholder={f.shopName} onChange={(e) => set({ cardTitle: e.target.value })} /></Field>
          <Field label={t("lc.cardColor")}><input type="color" className="h-11 w-16 cursor-pointer rounded-[10px] ring-1 ring-line" value={f.cardColor || f.color} onChange={(e) => set({ cardColor: e.target.value })} /></Field>
          <Field label={t("lc.textColor")}><input type="color" className="h-11 w-16 cursor-pointer rounded-[10px] ring-1 ring-line" value={f.textColor} onChange={(e) => set({ textColor: e.target.value })} /></Field>
        </div>
        <Field label={t("lc.terms")}><Textarea rows={3} maxLength={600} value={f.terms} onChange={(e) => set({ terms: e.target.value })} placeholder={t("lc.termsPh")} /></Field>
        <div className="space-y-3 rounded-[14px] bg-canvas p-4 ring-1 ring-line">
          <p className="flex items-center gap-2 text-[13.5px] font-semibold text-ink"><Icon name="pin" className="h-4 w-4 text-brand" />{t("lc.nearby")}</p>
          <p className="text-[12.5px] text-muted">{t("lc.nearbyHint")}</p>
          <Field label={t("lc.nearbyDefault")}><Input maxLength={90} value={f.nearbyText} placeholder={t("lc.nearbyPh", { shop: f.shopName })} onChange={(e) => set({ nearbyText: e.target.value })} /></Field>
          {f.branches.length === 0 ? <p className="text-[12.5px] text-muted">{t("lc.noBranches")} <a className="font-semibold text-brand hover:underline" href="/dashboard/settings?tab=branches">{t("lc.addBranch")}</a></p> : f.branches.map((b, i) => (
            <Field key={b.id} label={b.name} hint={b.latitude == null ? t("lc.branchNoMap") : undefined}>
              <Input maxLength={90} disabled={b.latitude == null} value={b.nearbyText} placeholder={f.nearbyText || t("lc.nearbyPh", { shop: f.shopName })}
                onChange={(e) => set({ branches: f.branches.map((x, j) => (j === i ? { ...x, nearbyText: e.target.value } : x)) })} />
            </Field>
          ))}
        </div>
        <SwitchRow title={t("lc.joinOpen")} hint={t("lc.joinOpenHint")} checked={f.joinOpen} onChange={(v) => set({ joinOpen: v })} />
        <ErrorText error={save.error} />
        <div className="flex justify-end"><Button variant="ink" loading={save.loading} onClick={() => void save.run()}>{t("common.save")}</Button></div>
      </Panel>
      <div className="space-y-5 lg:sticky lg:top-4">
        <Panel className="space-y-4 p-5">
          <PanelHead icon="eye" title={t("lc.preview")} />
          <div className="flex justify-center"><CardFace d={preview} /></div>
        </Panel>
        <Panel className="space-y-3 p-5">
          <PanelHead icon="wallet" title={t("lc.wallets")} />
          <div className="grid grid-cols-3 gap-3">
            <Figure label={t("lc.statMembers")} value={f.members} />
            <Figure label={t("lc.statApple")} value={f.appleCards} />
            <Figure label={t("lc.statMarketing")} value={f.marketingOk} />
          </div>
          <p className="flex items-center gap-2 text-[13px]"><Badge tone={f.google ? "green" : "slate"}>{f.google ? t("lc.on") : t("lc.soon")}</Badge>Google Wallet <span className="text-faint">· {t("lc.googleFree")}</span></p>
          <p className="flex items-center gap-2 text-[13px]"><Badge tone={f.apple ? "green" : "slate"}>{f.apple ? t("lc.on") : t("lc.appleOff")}</Badge>Apple Wallet</p>
          <p className="text-[12.5px] text-muted">{t("lc.walletsHint")}</p>
        </Panel>
        <AppleSetup status={f.appleKeys} onChange={() => void d.reload()} />
      </div>
    </div>
  );
}

// ---- the QR poster ---------------------------------------------------------------------------------------------------------

function Poster() {
  const { t } = useI18n();
  const d = useApi<Admin>("store/loyalty/card");
  const [qr, setQr] = useState<string | null>(null);
  const url = d.data?.joinUrl;
  useEffect(() => { if (url) void QRCode.toDataURL(url, { margin: 1, width: 720, errorCorrectionLevel: "M" }).then(setQr); }, [url]);
  if (!d.data) return <CardSkeletons n={1} h="h-96" />;
  const c = d.data;
  const promise = c.type === "STAMPS" ? t("lc.posterStamps", { n: c.stampsNeeded, reward: c.rewardText || "🎁" }) : c.type === "CASHBACK" ? t("lc.posterCashback", { n: c.earnPercent }) : t("lc.posterPoints", { n: c.earnPercent });
  return (
    <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
      <Panel className="space-y-4 p-5 print:hidden">
        <PanelHead icon="qr" title={t("lc.posterTitle")} hint={t("lc.posterHint")} />
        {!c.enabled && <Alert tone="amber">{t("lc.offWarning")}</Alert>}
        <CopyField value={c.joinUrl} href={c.joinUrl} />
        <div className="flex flex-wrap gap-2">
          <Button variant="ink" onClick={() => window.print()}><Icon name="print" className="h-4 w-4" />{t("lc.print")}</Button>
          {qr && <a href={qr} download="loyalty-qr.png" className="inline-flex h-10 items-center gap-2 rounded-[12px] px-4 text-[13.5px] font-semibold ring-1 ring-line hover:bg-canvas"><Icon name="qr" className="h-4 w-4" />{t("lc.downloadQr")}</a>}
        </div>
        <p className="text-[12.5px] text-muted">{t("lc.posterTips")}</p>
      </Panel>
      <div id="loyalty-poster" className="mx-auto w-full max-w-[460px] overflow-hidden rounded-[24px] bg-white text-center shadow-[0_20px_50px_-24px_rgb(0_0_0/.45)] ring-1 ring-line print:max-w-none print:rounded-none print:shadow-none print:ring-0">
        <div className="px-8 pb-6 pt-8" style={{ background: c.cardColor || c.color, color: c.textColor }}>
          <img src={c.logoUrl} alt="" className="mx-auto h-16 w-16 rounded-full bg-white object-cover" />
          <p className="mt-3 text-[24px] font-extrabold">{c.cardTitle || c.shopName}</p>
          <p className="mt-1 text-[15px] opacity-90">{promise}</p>
        </div>
        <div className="px-8 py-7 text-slate-900">
          <p className="text-[20px] font-extrabold">{t("lc.posterScan")}</p>
          {qr ? <img src={qr} alt="" className="mx-auto mt-4 h-60 w-60" /> : <div className="mx-auto mt-4 h-60 w-60 skeleton rounded-lg" />}
          <p className="mt-4 text-[13.5px] text-slate-600">{t("lc.posterSteps")}</p>
          <p className="mt-3 flex items-center justify-center gap-2 text-[12px] text-slate-500"> Apple Wallet · Google Wallet</p>
        </div>
      </div>
      <style>{`@media print { body * { visibility: hidden; } #loyalty-poster, #loyalty-poster * { visibility: visible; } #loyalty-poster { position: fixed; inset: 0; margin: auto; } }`}</style>
    </div>
  );
}

// ---- the staff scanner ------------------------------------------------------------------------------------------------------

function Scanner() {
  const { t, locale } = useI18n();
  const toast = useToast();
  const [code, setCode] = useState("");
  const [camera, setCamera] = useState(false);
  const [card, setCard] = useState<Looked | null>(null);
  const [amount, setAmount] = useState("");
  const [redeem, setRedeem] = useState("");
  const find = useAction(async (c: string) => { setCard(await api<Looked>(`store/loyalty/lookup?code=${encodeURIComponent(c)}`)); setAmount(""); setRedeem(""); });
  const act = useAction(async (body: Record<string, unknown>, done: string) => {
    if (!card) return;
    setCard(await api<Looked>("store/loyalty/scan", { method: "POST", body: { code: card.serial, ...body } }));
    setAmount(""); setRedeem(""); toast(done);
  });
  const reasons: Record<string, string> = { EARN: t("lc.rEarn"), SCAN: t("lc.rEarn"), REDEEM: t("lc.rRedeem"), REVERSE: t("lc.rReverse"), STAMP: t("lc.rStamp"), REWARD: t("lc.rReward"), WELCOME: t("lc.rWelcome"),
    REFERRAL: t("lc.rReferral"), BIRTHDAY: t("lc.rBirthday"), WINBACK: t("lc.rWinback") };
  return (
    <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
      <Panel className="space-y-4 p-5">
        <PanelHead icon="camera" title={t("lc.scanTitle")} hint={t("lc.scanHint")} />
        {camera ? <QrScan parse={parseCardCode} hint={t("lc.scanCameraHint")} onClose={() => setCamera(false)} onCode={(c) => { setCamera(false); setCode(c); void find.run(c); }} /> : (
          <>
            <Button variant="ink" className="w-full" onClick={() => setCamera(true)}><Icon name="camera" className="h-4 w-4" />{t("lc.openCamera")}</Button>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (code.trim()) void find.run(code.trim()); }}>
              <Input dir="ltr" value={code} onChange={(e) => setCode(e.target.value)} placeholder={t("lc.codePh")} />
              <Button variant="secondary" loading={find.loading} type="submit"><Icon name="search" className="h-4 w-4" /></Button>
            </form>
          </>
        )}
        <ErrorText error={find.error} />
      </Panel>
      {card ? (
        <Panel className="space-y-4 p-5">
          <div className="flex items-center gap-3">
            <Avatar name={card.name || card.phone} className="h-11 w-11" />
            <div className="min-w-0 flex-1"><p className="truncate font-bold text-ink">{card.name || "—"}</p><p className="text-[12.5px] text-muted" dir="ltr">{card.phone}</p></div>
            {card.type === "STAMPS" ? <Badge tone={card.rewardReady ? "green" : "blue"}>{Math.min(card.stamps, card.stampsNeeded)} / {card.stampsNeeded}</Badge> : <Badge tone="blue">{card.points.toLocaleString(locale === "ar" ? "ar-EG" : "en-US")} {card.type === "CASHBACK" ? card.currency : t("lc.pts")}</Badge>}
          </div>
          {card.type === "STAMPS" ? (
            <div className="space-y-3">
              {card.rewardReady && <Alert tone="green">{t("lc.rewardReady", { reward: card.rewardText })}</Alert>}
              <div className="grid grid-cols-2 gap-2">
                <Button variant="ink" loading={act.loading} onClick={() => void act.run({ action: "STAMP", count: 1 }, t("lc.stampAdded"))}><Icon name="plus" className="h-4 w-4" />{t("lc.addStamp")}</Button>
                <Button variant="secondary" loading={act.loading} onClick={() => void act.run({ action: "STAMP", count: 2 }, t("lc.stampAdded"))}>+2</Button>
              </div>
              <Button variant="primary" className="w-full" disabled={!card.rewardReady} loading={act.loading} onClick={() => void act.run({ action: "REWARD" }, t("lc.rewardGiven"))}><Icon name="award" className="h-4 w-4" />{t("lc.giveReward")}</Button>
            </div>
          ) : (
            <div className="space-y-3">
              <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void act.run({ action: "EARN", amount: Number(amount) }, t("lc.earned")); }}>
                <Field className="flex-1" label={t("lc.purchase", { cur: card.currency })}><Input dir="ltr" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
                <Button variant="ink" type="submit" loading={act.loading} disabled={!Number(amount)}>{t("lc.earn")}</Button>
              </form>
              <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void act.run({ action: "REDEEM", points: Number(redeem) }, t("lc.redeemed")); }}>
                <Field className="flex-1" label={card.type === "CASHBACK" ? t("lc.redeemCash") : t("lc.redeemPts")}><Input dir="ltr" inputMode="numeric" value={redeem} onChange={(e) => setRedeem(e.target.value)} /></Field>
                <Button variant="secondary" type="submit" loading={act.loading} disabled={!Number(redeem)}>{t("lc.redeem")}</Button>
              </form>
            </div>
          )}
          <ErrorText error={act.error} />
          {card.history.length > 0 && (
            <ul className="divide-y divide-line rounded-[14px] text-[12.5px] ring-1 ring-line">
              {card.history.map((h, i) => <li key={i} className="flex justify-between gap-3 px-3 py-2"><span>{reasons[h.reason] ?? h.reason}</span><span className={`tnum font-semibold ${h.delta < 0 ? "text-red-600" : "text-emerald-600"}`} dir="ltr">{h.delta > 0 ? "+" : ""}{h.delta}</span><span className="text-faint">{new Date(h.createdAt).toLocaleDateString(locale === "ar" ? "ar-EG" : "en-GB")}</span></li>)}
            </ul>
          )}
        </Panel>
      ) : <Panel className="p-5"><Empty compact icon="qr">{t("lc.scanEmpty")}</Empty></Panel>}
    </div>
  );
}

// ---- members --------------------------------------------------------------------------------------------------------------------

function Members() {
  const { t, locale } = useI18n();
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const d = useApi<{ items: Member[]; total: number }>(`store/loyalty/members?limit=100${query ? `&q=${encodeURIComponent(query)}` : ""}`);
  return (
    <Panel className="space-y-4 p-5">
      <PanelHead icon="users" title={t("lc.membersTitle", { n: d.data?.total ?? 0 })} />
      <form className="flex max-w-md gap-2" onSubmit={(e) => { e.preventDefault(); setQuery(q.trim()); }}>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("lc.searchPh")} />
        <Button variant="secondary" type="submit"><Icon name="search" className="h-4 w-4" /></Button>
      </form>
      {!d.data ? <CardSkeletons n={3} className="space-y-2" h="h-12" /> : d.data.items.length === 0 ? <Empty compact icon="award">{t("lc.noMembers")}</Empty> : (
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead><tr className="text-start text-[11.5px] uppercase text-faint"><th className="py-2 text-start">{t("lc.member")}</th><th className="text-start">{t("lc.balance")}</th><th className="text-start">{t("lc.joined")}</th><th className="text-start">{t("lc.channels")}</th><th className="text-start">{t("lc.invited")}</th></tr></thead>
            <tbody className="divide-y divide-line">
              {d.data.items.map((m) => (
                <tr key={m.serial}>
                  <td className="py-2.5"><p className="font-semibold text-ink">{m.name || "—"}</p><p className="text-[12px] text-muted" dir="ltr">{m.phone}</p></td>
                  <td className="tnum">{m.stamps > 0 ? `${m.stamps} ★` : ""} {m.points > 0 ? m.points : ""}{m.rewardsEarned > 0 ? <span className="ms-1 text-faint">· 🎁{m.rewardsEarned}</span> : null}</td>
                  <td className="text-muted">{new Date(m.joinedAt).toLocaleDateString(locale === "ar" ? "ar-EG" : "en-GB")}</td>
                  <td className="space-x-1 rtl:space-x-reverse">{m.apple && <Badge tone="slate">Apple</Badge>}{m.marketing ? <Badge tone="green">{t("lc.notifOn")}</Badge> : <Badge tone="slate">{t("lc.notifOff")}</Badge>}</td>
                  <td className="tnum text-muted">{m.invited > 0 ? m.invited : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

// ---- the shop's notifications ------------------------------------------------------------------------------------------------

function Notify() {
  const { t, locale } = useI18n();
  const toast = useToast();
  const c = useApi<Admin>("store/loyalty/card");
  const h = useApi<Campaign[]>("store/loyalty/campaigns");
  const [msg, setMsg] = useState("");
  const [target, setTarget] = useState("ALL");
  const [ask, setAsk] = useState(false);
  const a = useApi<Audience>(`store/loyalty/audience?target=${encodeURIComponent(target)}`);
  const send = useAction(async () => {
    const r = await api<Campaign>("store/loyalty/campaigns", { method: "POST", body: { message: msg.trim(), target } });
    setAsk(false); setMsg(""); toast(t("lc.sent", { n: r.sentApple + r.sentGoogle + r.sentWeb })); await Promise.all([h.reload(), c.reload(), a.reload()]);
  });
  if (!c.data) return <CardSkeletons n={2} className="grid gap-5 lg:grid-cols-2" h="h-72" />;
  const n = a.data?.members ?? 0;
  const cost = a.data?.maxCostMinor ?? 0;
  const targetLabel = (k: string) => k.startsWith("TAG:") ? t("lc.tTag", { tag: k.slice(4) }) : t(`lc.t${k}`);
  return (
    <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr] lg:items-start">
      <Panel className="space-y-4 p-5">
        <PanelHead icon="bell" title={t("lc.notifyTitle")} hint={t("lc.notifyHint")} />
        <Field label={t("lc.target")} hint={t("lc.targetHint")}>
          <Select value={target} onChange={(e) => setTarget(e.target.value)}>
            {TARGETS.map((k) => <option key={k} value={k}>{targetLabel(k)}</option>)}
            {c.data.tags.map((tag) => <option key={tag} value={`TAG:${tag}`}>{targetLabel(`TAG:${tag}`)}</option>)}
          </Select>
        </Field>
        <Field label={t("lc.message")}><Textarea rows={3} maxLength={200} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder={t("lc.messagePh")} /></Field>
        <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-muted">
          <span className="tnum">{msg.length}/200</span>
          <span>{t("lc.costLine", { n, cost: money(cost, "EGP", locale), balance: money(c.data.balanceMinor, "EGP", locale) })}</span>
        </div>
        <Alert tone="blue">{t("lc.notifyRules")}</Alert>
        <ErrorText error={send.error} />
        <div className="flex justify-end"><Button variant="ink" disabled={msg.trim().length < 3 || n === 0} onClick={() => setAsk(true)}><Icon name="send" className="h-4 w-4" />{t("lc.send")}</Button></div>
        <ConfirmDialog open={ask} onClose={() => setAsk(false)} onConfirm={() => void send.run()} loading={send.loading} title={t("lc.confirmTitle")}
          body={t("lc.confirmBody", { n, cost: money(cost, "EGP", locale) })} confirmLabel={t("lc.send")} cancelLabel={t("common.cancel")} />
      </Panel>
      <Panel className="p-5">
        <PanelHead icon="clock" title={t("lc.history")} />
        {!h.data ? <CardSkeletons n={2} className="mt-4 space-y-2" h="h-14" /> : h.data.length === 0 ? <div className="mt-4"><Empty compact icon="bell">{t("lc.noHistory")}</Empty></div> : (
          <ul className="mt-4 space-y-3">
            {h.data.map((x) => (
              <li key={x.id} className="rounded-[14px] p-3 text-[13px] ring-1 ring-line">
                <p className="flex flex-wrap items-center gap-1.5 text-ink">{x.kind !== "MANUAL" && <Badge tone="violet">{t(`lc.k${x.kind}`)}</Badge>}{x.kind === "MANUAL" && x.target !== "ALL" && <Badge tone="blue">{targetLabel(x.target)}</Badge>}{x.message}</p>
                <p className="mt-1.5 text-[12px] text-muted">{t("lc.histLine", { a: x.sentApple, g: x.sentGoogle, w: x.sentWeb, n: x.audience, cost: money(x.chargedMinor, "EGP", locale) })} · {new Date(x.createdAt).toLocaleString(locale === "ar" ? "ar-EG" : "en-GB")}</p>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

// ---- growth: invite a friend, birthday gifts, Google reviews, win-back ----------------------------------------------------------

function Grow() {
  const { t, locale } = useI18n();
  const toast = useToast();
  const d = useApi<Admin>("store/loyalty/card");
  const [edit, setEdit] = useState<Admin | null>(null);
  const f = edit ?? d.data;
  const save = useAction(async () => {
    if (!f) return;
    await api<Admin>("store/loyalty/card", { method: "PUT", body: {
      referralReward: Number(f.referralReward) || 0, birthdayReward: Number(f.birthdayReward) || 0, birthdayText: f.birthdayText, reviewUrl: f.reviewUrl.trim(), reviewAsk: f.reviewAsk, reviewText: f.reviewText,
      winbackDays: f.winbackDays ? Number(f.winbackDays) : 0, winbackReward: Number(f.winbackReward) || 0, winbackText: f.winbackText,
    } });
    setEdit(null); toast(t("common.saved")); await d.reload();
  });
  if (!f) return <CardSkeletons n={2} className="grid gap-5 lg:grid-cols-2" h="h-80" />;
  const set = (p: Partial<Admin>) => setEdit({ ...f, ...p });
  const unit = f.type === "STAMPS" ? t("lc.unitStamps") : t("lc.unitPoints");
  const num = (v: string) => Number(v.replace(/\D/g, "")) || 0;
  const price = money(f.pushPriceMinor, "EGP", locale);
  return (
    <div className="space-y-5">
      {!f.enabled && <Alert tone="amber">{t("lc.offWarning")}</Alert>}
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel className="space-y-4 p-5">
          <PanelHead icon="users" title={t("lc.gReferral")} hint={t("lc.gReferralHint")} />
          <Field label={t("lc.gReferralReward", { unit })} hint={t("lc.zeroOff")}><Input dir="ltr" inputMode="numeric" value={String(f.referralReward)} onChange={(e) => set({ referralReward: num(e.target.value) })} /></Field>
          <p className="text-[12.5px] text-muted">{t("lc.gReferralStat", { n: f.referrals })}</p>
        </Panel>
        <Panel className="space-y-4 p-5">
          <PanelHead icon="heart" title={t("lc.gBirthday")} hint={t("lc.gBirthdayHint", { price })} />
          <Field label={t("lc.gBirthdayReward", { unit })} hint={t("lc.zeroOff")}><Input dir="ltr" inputMode="numeric" value={String(f.birthdayReward)} onChange={(e) => set({ birthdayReward: num(e.target.value) })} /></Field>
          <Field label={t("lc.gMessage")}><Textarea rows={2} maxLength={200} value={f.birthdayText} placeholder={t("lc.gBirthdayPh", { shop: f.shopName })} onChange={(e) => set({ birthdayText: e.target.value })} /></Field>
        </Panel>
        <Panel className="space-y-4 p-5">
          <PanelHead icon="star" title={t("lc.gReview")} hint={t("lc.gReviewHint", { price })} />
          <Field label={t("lc.gReviewUrl")} hint={t("lc.gReviewUrlHint")}><Input dir="ltr" value={f.reviewUrl} placeholder="https://g.page/r/.../review" onChange={(e) => set({ reviewUrl: e.target.value })} /></Field>
          <SwitchRow title={t("lc.gReviewAsk")} hint={t("lc.gReviewAskHint")} checked={f.reviewAsk} onChange={(v) => set({ reviewAsk: v })} />
          <Field label={t("lc.gMessage")}><Textarea rows={2} maxLength={200} value={f.reviewText} placeholder={t("lc.gReviewPh", { shop: f.shopName })} onChange={(e) => set({ reviewText: e.target.value })} /></Field>
          <p className="text-[12px] text-faint">{t("lc.gReviewPolicy")}</p>
        </Panel>
        <Panel className="space-y-4 p-5">
          <PanelHead icon="return" title={t("lc.gWinback")} hint={t("lc.gWinbackHint", { price })} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("lc.gWinbackDays")} hint={t("lc.gWinbackDaysHint")}><Input dir="ltr" inputMode="numeric" value={f.winbackDays ? String(f.winbackDays) : ""} placeholder="0" onChange={(e) => set({ winbackDays: num(e.target.value) })} /></Field>
            <Field label={t("lc.gWinbackReward", { unit })}><Input dir="ltr" inputMode="numeric" value={String(f.winbackReward)} onChange={(e) => set({ winbackReward: num(e.target.value) })} /></Field>
          </div>
          <Field label={t("lc.gMessage")}><Textarea rows={2} maxLength={200} value={f.winbackText} placeholder={t("lc.gWinbackPh", { shop: f.shopName })} onChange={(e) => set({ winbackText: e.target.value })} /></Field>
        </Panel>
      </div>
      <ErrorText error={save.error} />
      <div className="flex justify-end"><Button variant="ink" loading={save.loading} onClick={() => void save.run()}>{t("common.save")}</Button></div>
    </div>
  );
}

// ---- Apple Wallet with the shop's own Apple developer account ------------------------------------------------------------------

function AppleSetup({ status, onChange }: { status: AppleStatus; onChange: () => void }) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const [p12, setP12] = useState<File | null>(null);
  const [wwdr, setWwdr] = useState<File | null>(null);
  const [pw, setPw] = useState("");
  const [open, setOpen] = useState(false);
  const upload = useAction(async () => {
    if (!p12) return;
    const fd = new FormData();
    fd.append("p12", p12);
    fd.append("password", pw);
    if (wwdr) fd.append("wwdr", wwdr);
    await api("store/loyalty/apple", { method: "POST", form: fd });
    setP12(null); setWwdr(null); setPw(""); setOpen(false); toast(t("lc.appleConnected")); onChange();
  });
  const remove = useAction(async () => { await api("store/loyalty/apple", { method: "DELETE" }); toast(t("common.saved")); onChange(); });
  return (
    <Panel className="space-y-3 p-5">
      <PanelHead icon="phone" title={t("lc.appleTitle")} hint={t("lc.appleHint")} />
      {status.connected ? (
        <div className="space-y-2 text-[13px]">
          <p className="flex items-center gap-2"><Badge tone="green">{t("lc.on")}</Badge><span dir="ltr" className="font-mono text-[12px]">{status.passTypeId}</span></p>
          <p className="text-muted">{t("lc.appleTeam", { team: status.teamId ?? "" })}{status.expiresAt ? ` · ${t("lc.appleExpires", { d: new Date(status.expiresAt).toLocaleDateString(locale === "ar" ? "ar-EG" : "en-GB") })}` : ""}</p>
          <div className="flex gap-2"><Button size="sm" variant="secondary" onClick={() => setOpen(true)}>{t("lc.appleReplace")}</Button><Button size="sm" variant="ghost" loading={remove.loading} onClick={() => void remove.run()}>{t("lc.appleRemove")}</Button></div>
        </div>
      ) : !open && <Button variant="secondary" className="w-full" onClick={() => setOpen(true)}>{t("lc.appleSetup")}</Button>}
      {open && (
        <div className="space-y-3">
          <ol className="list-decimal space-y-1 ps-5 text-[12.5px] text-muted">
            <li>{t("lc.appleStep1")} <a className="font-semibold text-brand hover:underline" href="https://developer.apple.com/programs/enroll/" target="_blank" rel="noopener">developer.apple.com</a></li>
            <li>{t("lc.appleStep2")} <a className="font-semibold text-brand hover:underline" href="https://developer.apple.com/account/resources/identifiers/list/passTypeId" target="_blank" rel="noopener">Pass Type IDs</a></li>
            <li>{t("lc.appleStep3")}</li>
            <li>{t("lc.appleStep4")}</li>
            {status.wwdrNeeded && <li>{t("lc.appleStep5")} <a className="font-semibold text-brand hover:underline" href="https://www.apple.com/certificateauthority/" target="_blank" rel="noopener">apple.com/certificateauthority</a></li>}
          </ol>
          <Field label={t("lc.appleP12")}><input type="file" accept=".p12,.pfx,application/x-pkcs12" className="block w-full text-[13px]" onChange={(e) => setP12(e.target.files?.[0] ?? null)} /></Field>
          <Field label={t("lc.applePassword")}><Input type="password" autoComplete="off" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
          {status.wwdrNeeded && <Field label={t("lc.appleWwdr")}><input type="file" accept=".cer,.pem,.crt" className="block w-full text-[13px]" onChange={(e) => setWwdr(e.target.files?.[0] ?? null)} /></Field>}
          <ErrorText error={upload.error ?? remove.error} />
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setOpen(false)}>{t("common.cancel")}</Button><Button variant="ink" disabled={!p12} loading={upload.loading} onClick={() => void upload.run()}>{t("lc.appleUpload")}</Button></div>
        </div>
      )}
    </Panel>
  );
}
