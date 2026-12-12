"use client";

import { useState } from "react";
import { api } from "@/lib/client";
import { money } from "@/lib/format";
import { useAction, useApi } from "../hooks";
import { useI18n } from "../i18n-provider";
import { Icon } from "../icons";
import { ConfirmDialog } from "../overlay";
import { QrScan } from "../qr-scan";
import { useToast } from "../toast";
import { Alert, Badge, Button, Empty, ErrorText, Field, Input, Select, Textarea } from "../ui";
import { parseCardCode } from "./loyalty-card";
import { useSection } from "./section";
import { CardSkeletons, CopyField, Figure, Panel, PanelHead, PillTabs, SwitchRow } from "./marketing/kit";

type Gift = {
  id: string; serial: string; code: string; status: "PENDING" | "ACTIVE" | "VOID"; source: "COUNTER" | "ONLINE"; initialMinor: number; balanceMinor: number; currency: string;
  buyerName: string; buyerPhone: string | null; recipientName: string; recipientPhone: string | null; message: string; expiresAt: string | null; createdAt: string; cardUrl: string;
  history?: { deltaMinor: number; reason: string; couponCode: string | null; createdAt: string }[];
};
type List = { items: Gift[]; soldMinor: number; outstandingMinor: number; pending: number };
type Settings = { giftOnline: boolean; giftAmounts: string; giftPayNote: string; currency: string; shopName: string };

const TABS = ["cards", "sell", "spend", "online"] as const;

/** Gift cards: sold at the counter, requested on the website (activated once paid), spent at the counter by scanning, kept in Apple / Google Wallet. */
export default function GiftCardsScreen() {
  const { t } = useI18n();
  const [tab, go] = useSection(TABS, "cards");
  return (
    <div className="space-y-5">
      <PillTabs id="gift-cards" value={tab} onChange={(k) => go(k)} tabs={[
        { key: "cards", label: t("gc.tabCards"), icon: "tag" }, { key: "sell", label: t("gc.tabSell"), icon: "plus" },
        { key: "spend", label: t("gc.tabSpend"), icon: "camera" }, { key: "online", label: t("gc.tabOnline"), icon: "globe" },
      ]} />
      {tab === "cards" ? <Cards /> : tab === "sell" ? <Sell /> : tab === "spend" ? <Spend /> : <Online />}
    </div>
  );
}

function share(g: Gift, t: (k: string, v?: Record<string, string | number>) => string) {
  const phone = (g.recipientPhone ?? g.buyerPhone ?? "").replace(/\D/g, "");
  return `https://wa.me/${phone}?text=${encodeURIComponent(t("gc.shareText", { url: g.cardUrl }))}`;
}

function Cards() {
  const { t, locale } = useI18n();
  const toast = useToast();
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const d = useApi<List>(`store/gift-cards?${new URLSearchParams({ ...(status ? { status } : {}), ...(query ? { q: query } : {}) })}`);
  const [voiding, setVoiding] = useState<Gift | null>(null);
  const act = useAction(async (id: string, what: "activate" | "void") => { await api(`store/gift-cards/${id}/${what}`, { method: "POST" }); setVoiding(null); toast(t("common.saved")); await d.reload(); });
  const cur = d.data?.items[0]?.currency ?? "EGP";
  const tone = { PENDING: "amber", ACTIVE: "green", VOID: "slate" } as const;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-3">
        <Figure label={t("gc.sold")} value={d.data ? money(d.data.soldMinor, cur, locale) : "—"} />
        <Figure label={t("gc.outstanding")} value={d.data ? money(d.data.outstandingMinor, cur, locale) : "—"} />
        <Figure label={t("gc.pending")} value={d.data?.pending ?? 0} />
      </div>
      <Panel className="space-y-4 p-5">
        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); setQuery(q.trim()); }}>
          <Select aria-label={t("a11y.status")} value={status} onChange={(e) => setStatus(e.target.value)} className="max-w-[180px]">
            <option value="">{t("gc.all")}</option><option value="PENDING">{t("gc.sPENDING")}</option><option value="ACTIVE">{t("gc.sACTIVE")}</option><option value="VOID">{t("gc.sVOID")}</option>
          </Select>
          <Input className="max-w-xs" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("gc.searchPh")} />
          <Button variant="secondary" type="submit" aria-label={t("common.search")}><Icon name="search" className="h-4 w-4" /></Button>
        </form>
        <ErrorText error={act.error} />
        {!d.data ? <CardSkeletons n={3} className="space-y-2" h="h-14" /> : d.data.items.length === 0 ? <Empty compact icon="tag">{t("gc.none")}</Empty> : (
          <ul className="divide-y divide-line">
            {d.data.items.map((g) => (
              <li key={g.id} className="flex flex-wrap items-center gap-3 py-3 text-[13px]">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-semibold text-ink"><span dir="ltr" className="font-mono">{g.code}</span><Badge tone={tone[g.status]}>{t(`gc.s${g.status}`)}</Badge>{g.source === "ONLINE" && <Badge tone="blue">{t("gc.online")}</Badge>}</p>
                  <p className="mt-0.5 text-[12px] text-muted">{[g.buyerName, g.recipientName && `→ ${g.recipientName}`].filter(Boolean).join(" ")} · {new Date(g.createdAt).toLocaleDateString(locale === "ar" ? "ar-EG" : "en-GB")}</p>
                </div>
                <p className="tnum font-bold">{money(g.balanceMinor, g.currency, locale)} <span className="text-[12px] font-normal text-faint">/ {money(g.initialMinor, g.currency, locale)}</span></p>
                <div className="flex gap-1.5">
                  {g.status === "PENDING" && <Button size="sm" variant="ink" loading={act.loading} onClick={() => void act.run(g.id, "activate")}>{t("gc.activate")}</Button>}
                  {(g.recipientPhone || g.buyerPhone) && g.status !== "VOID" && <a href={share(g, t)} target="_blank" rel="noopener" className="inline-flex h-8 items-center rounded-[10px] px-3 text-[12.5px] font-semibold ring-1 ring-line hover:bg-canvas">{t("gc.sendWa")}</a>}
                  <a href={g.cardUrl} target="_blank" rel="noopener" className="inline-flex h-8 items-center rounded-[10px] px-3 text-[12.5px] font-semibold ring-1 ring-line hover:bg-canvas">{t("gc.open")}</a>
                  {g.status !== "VOID" && <Button size="sm" variant="ghost" onClick={() => setVoiding(g)}>{t("gc.void")}</Button>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <ConfirmDialog open={!!voiding} onClose={() => setVoiding(null)} onConfirm={() => voiding && void act.run(voiding.id, "void")} loading={act.loading} title={t("gc.voidTitle")}
        body={t("gc.voidBody", { code: voiding?.code ?? "" })} confirmLabel={t("gc.void")} cancelLabel={t("common.cancel")} />
    </div>
  );
}

function Sell() {
  const { t, locale } = useI18n();
  const toast = useToast();
  const [f, setF] = useState({ amount: "", buyerName: "", buyerPhone: "", recipientName: "", recipientPhone: "", message: "", validMonths: "12" });
  const [made, setMade] = useState<Gift | null>(null);
  const sell = useAction(async () => {
    const g = await api<Gift>("store/gift-cards", { body: { ...f, amount: Number(f.amount), validMonths: Number(f.validMonths) } });
    setMade(g); setF({ amount: "", buyerName: "", buyerPhone: "", recipientName: "", recipientPhone: "", message: "", validMonths: "12" }); toast(t("gc.made"));
  });
  return (
    <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr] lg:items-start">
      <Panel className="space-y-4 p-5">
        <PanelHead icon="tag" title={t("gc.sellTitle")} hint={t("gc.sellHint")} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("gc.amount")}><Input dir="ltr" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
          <Field label={t("gc.valid")}><Select value={f.validMonths} onChange={(e) => setF({ ...f, validMonths: e.target.value })}>{["3", "6", "12", "24", "0"].map((m) => <option key={m} value={m}>{m === "0" ? t("gc.noEnd") : t("gc.months", { n: m })}</option>)}</Select></Field>
          <Field label={t("gc.buyerName")}><Input value={f.buyerName} onChange={(e) => setF({ ...f, buyerName: e.target.value })} /></Field>
          <Field label={t("gc.buyerPhone")}><Input dir="ltr" inputMode="tel" value={f.buyerPhone} onChange={(e) => setF({ ...f, buyerPhone: e.target.value })} /></Field>
          <Field label={t("gc.recipientName")}><Input value={f.recipientName} onChange={(e) => setF({ ...f, recipientName: e.target.value })} /></Field>
          <Field label={t("gc.recipientPhone")}><Input dir="ltr" inputMode="tel" value={f.recipientPhone} onChange={(e) => setF({ ...f, recipientPhone: e.target.value })} /></Field>
        </div>
        <Field label={t("gc.message")}><Textarea rows={2} maxLength={300} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} /></Field>
        <ErrorText error={sell.error} />
        <div className="flex justify-end"><Button variant="ink" disabled={!Number(f.amount)} loading={sell.loading} onClick={() => void sell.run()}>{t("gc.sell")}</Button></div>
      </Panel>
      {made ? (
        <Panel className="space-y-3 p-5">
          <PanelHead icon="check" title={t("gc.madeTitle", { code: made.code })} hint={money(made.balanceMinor, made.currency, locale)} />
          <CopyField value={made.cardUrl} href={made.cardUrl} />
          {(made.recipientPhone || made.buyerPhone) && <a href={share(made, t)} target="_blank" rel="noopener" className="inline-flex h-10 items-center gap-2 rounded-[12px] bg-emerald-600 px-4 text-[13.5px] font-semibold text-white"><Icon name="chat" className="h-4 w-4" />{t("gc.sendWa")}</a>}
          <p className="text-[12.5px] text-muted">{t("gc.madeHint")}</p>
        </Panel>
      ) : <Panel className="p-5"><Empty compact icon="tag">{t("gc.sellEmpty")}</Empty></Panel>}
    </div>
  );
}

function Spend() {
  const { t, locale } = useI18n();
  const toast = useToast();
  const [code, setCode] = useState("");
  const [camera, setCamera] = useState(false);
  const [card, setCard] = useState<Gift | null>(null);
  const [amount, setAmount] = useState("");
  const find = useAction(async (c: string) => { setCard(await api<Gift>(`store/gift-cards/lookup?code=${encodeURIComponent(c)}`)); setAmount(""); });
  const spend = useAction(async () => { if (!card) return; setCard(await api<Gift>("store/gift-cards/spend", { body: { code: card.serial, amount: Number(amount) } })); setAmount(""); toast(t("gc.spent")); });
  const reasons: Record<string, string> = { ISSUE: t("gc.rISSUE"), SPEND: t("gc.rSPEND"), COUPON: t("gc.rCOUPON"), VOID: t("gc.rVOID"), ADJUST: t("gc.rADJUST") };
  return (
    <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
      <Panel className="space-y-4 p-5">
        <PanelHead icon="camera" title={t("gc.spendTitle")} hint={t("gc.spendHint")} />
        {camera ? <QrScan parse={parseCardCode} hint={t("lc.scanCameraHint")} onClose={() => setCamera(false)} onCode={(c) => { setCamera(false); setCode(c); void find.run(c); }} /> : (
          <>
            <Button variant="ink" className="w-full" onClick={() => setCamera(true)}><Icon name="camera" className="h-4 w-4" />{t("lc.openCamera")}</Button>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (code.trim()) void find.run(code.trim()); }}>
              <Input dir="ltr" value={code} onChange={(e) => setCode(e.target.value)} placeholder="GC-XXXX-XXXX" />
              <Button variant="secondary" loading={find.loading} type="submit" aria-label={t("common.search")}><Icon name="search" className="h-4 w-4" /></Button>
            </form>
          </>
        )}
        <ErrorText error={find.error} />
      </Panel>
      {card ? (
        <Panel className="space-y-4 p-5">
          <div className="flex items-center justify-between gap-3">
            <div><p dir="ltr" className="font-mono font-bold text-ink">{card.code}</p><p className="text-[12.5px] text-muted">{card.recipientName || card.buyerName || "—"}</p></div>
            <p className="tnum text-[22px] font-extrabold">{money(card.balanceMinor, card.currency, locale)}</p>
          </div>
          {card.status !== "ACTIVE" && <Alert tone="amber">{t(`gc.s${card.status}`)}</Alert>}
          <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void spend.run(); }}>
            <Field className="flex-1" label={t("gc.spendAmount", { cur: card.currency })}><Input dir="ltr" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
            <Button variant="ink" type="submit" disabled={!Number(amount) || card.status !== "ACTIVE"} loading={spend.loading}>{t("gc.spend")}</Button>
          </form>
          <ErrorText error={spend.error} />
          {card.history && card.history.length > 0 && (
            <ul className="divide-y divide-line rounded-[14px] text-[12.5px] ring-1 ring-line">
              {card.history.map((h, i) => <li key={i} className="flex justify-between gap-3 px-3 py-2"><span>{reasons[h.reason] ?? h.reason}{h.couponCode ? ` · ${h.couponCode}` : ""}</span><span className={`tnum font-semibold ${h.deltaMinor < 0 ? "text-red-600" : "text-emerald-600"}`} dir="ltr">{money(h.deltaMinor, card.currency, locale)}</span><span className="text-faint">{new Date(h.createdAt).toLocaleDateString(locale === "ar" ? "ar-EG" : "en-GB")}</span></li>)}
            </ul>
          )}
        </Panel>
      ) : <Panel className="p-5"><Empty compact icon="tag">{t("gc.spendEmpty")}</Empty></Panel>}
    </div>
  );
}

function Online() {
  const { t } = useI18n();
  const toast = useToast();
  const d = useApi<Settings & { joinUrl: string }>("store/loyalty/card");
  const [edit, setEdit] = useState<Settings | null>(null);
  const f = edit ?? d.data;
  const save = useAction(async () => { if (!f) return; await api("store/loyalty/card", { method: "PUT", body: { giftOnline: f.giftOnline, giftAmounts: f.giftAmounts.replace(/\s/g, ""), giftPayNote: f.giftPayNote } }); setEdit(null); toast(t("common.saved")); await d.reload(); });
  if (!f || !d.data) return <CardSkeletons n={1} h="h-72" />;
  const url = d.data.joinUrl.replace(/\/loyalty$/, "/gift-cards");
  return (
    <Panel className="max-w-2xl space-y-4 p-5">
      <PanelHead icon="globe" title={t("gc.onlineTitle")} hint={t("gc.onlineHint")} />
      <SwitchRow title={t("gc.onlineOn")} hint={t("gc.onlineOnHint")} checked={f.giftOnline} onChange={(v) => setEdit({ ...f, giftOnline: v })} />
      <Field label={t("gc.amounts", { cur: f.currency })} hint={t("gc.amountsHint")}><Input dir="ltr" value={f.giftAmounts} onChange={(e) => setEdit({ ...f, giftAmounts: e.target.value })} /></Field>
      <Field label={t("gc.payNote")} hint={t("gc.payNoteHint")}><Textarea rows={3} maxLength={300} value={f.giftPayNote} onChange={(e) => setEdit({ ...f, giftPayNote: e.target.value })} /></Field>
      <CopyField value={url} href={url} />
      <ErrorText error={save.error} />
      <div className="flex justify-end"><Button variant="ink" loading={save.loading} onClick={() => void save.run()}>{t("common.save")}</Button></div>
    </Panel>
  );
}
