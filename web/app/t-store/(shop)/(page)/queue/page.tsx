"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { api } from "@/lib/client";
import { useAction, useApi } from "@/components/hooks";
import { useI18n } from "@/components/i18n-provider";
import { PhoneInput } from "@/components/inputs";
import { Button, ErrorText, Field, Input, Loading } from "@/components/ui";

type Status = { enabled: boolean; open: boolean; note: string; shopName: string; color: string; logoUrl: string; waiting: number; estimateMinutes: number; nowServing: number | null };
type Ticket = { id: string; token: string; number: number; name: string; status: "WAITING" | "CALLED" | "SERVED" | "NO_SHOW" | "CANCELLED"; ahead: number; estimateMinutes: number; nowServing: number | null; today: boolean };
const KEY = "queue-ticket";
const noop = () => () => {};

/** The QR waiting line: take a number, then this page follows the turn and rings when the shop calls it. */
export default function QueuePage() {
  const { t } = useI18n();
  const s = useApi<Status>("shop/queue");
  const savedRaw = useSyncExternalStore(noop, () => { try { return localStorage.getItem(KEY); } catch { return null; } }, () => null);
  const [mine, setMine] = useState<{ id: string; token: string } | null>(null);
  let saved: { id: string; token: string } | null = mine;
  if (!saved && savedRaw) try { saved = JSON.parse(savedRaw); } catch { saved = null; }
  const [f, setF] = useState({ name: "", phone: "", partySize: "1" });
  const take = useAction(async () => {
    const tk = await api<Ticket>("shop/queue/tickets", { body: { name: f.name, phone: f.phone || undefined, partySize: Number(f.partySize) || 1 } });
    const ref = { id: tk.id, token: tk.token };
    try { localStorage.setItem(KEY, JSON.stringify(ref)); } catch { /* private mode */ }
    setMine(ref);
  });
  if (!s.data) return <Loading />;
  const d = s.data;
  if (saved) return <TicketView id={saved.id} token={saved.token} shop={d.shopName} onDone={() => { try { localStorage.removeItem(KEY); } catch { /* */ } setMine(null); window.location.reload(); }} />;
  if (!d.enabled) return <div className="s-card mx-auto mt-10 max-w-md p-10 text-center text-[var(--s-mute)]">{t("qsh.off")}</div>;
  return (
    <div className="mx-auto max-w-md space-y-5 py-4 text-center">
      <img src={d.logoUrl} alt="" className="mx-auto h-16 w-16 rounded-full object-cover" />
      <h1 className="text-2xl font-extrabold">{t("qsh.title", { shop: d.shopName })}</h1>
      <div className="grid grid-cols-2 gap-3">
        <div className="s-card p-4"><p className="text-xs text-[var(--s-mute)]">{t("qsh.nowServing")}</p><p className="text-3xl font-extrabold tnum">{d.nowServing ?? "—"}</p></div>
        <div className="s-card p-4"><p className="text-xs text-[var(--s-mute)]">{t("qsh.waiting")}</p><p className="text-3xl font-extrabold tnum">{d.waiting}</p><p className="text-xs text-[var(--s-mute)]">{t("qsh.about", { n: d.estimateMinutes })}</p></div>
      </div>
      {d.note && <p className="s-card p-4 text-sm whitespace-pre-line">{d.note}</p>}
      {!d.open ? <p className="s-card p-6 text-[var(--s-mute)]">{t("qsh.closed")}</p> : (
        <form className="s-card space-y-3 p-5 text-start" onSubmit={(e) => { e.preventDefault(); void take.run(); }}>
          <Field label={t("form.name")}><Input value={f.name} maxLength={80} required onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label={t("qsh.phone")}><PhoneInput value={f.phone} onValue={(phone) => setF({ ...f, phone })} /></Field>
          <Field label={t("qsh.people")}><Input dir="ltr" inputMode="numeric" value={f.partySize} onChange={(e) => setF({ ...f, partySize: e.target.value.replace(/\D/g, "") })} /></Field>
          <ErrorText error={take.error} />
          <Button type="submit" size="lg" className="w-full" loading={take.loading}>{t("qsh.take")}</Button>
        </form>
      )}
    </div>
  );
}

function TicketView({ id, token, shop, onDone }: { id: string; token: string; shop: string; onDone: () => void }) {
  const { t } = useI18n();
  const tk = useApi<Ticket>(`shop/queue/tickets/${id}?t=${encodeURIComponent(token)}`);
  const reload = tk.reload;
  const rang = useRef(false);
  useEffect(() => { const i = setInterval(() => void reload(), 5000); return () => clearInterval(i); }, [reload]);
  const status = tk.data?.status;
  useEffect(() => {
    if (status !== "CALLED" || rang.current) return;
    rang.current = true;
    try { navigator.vibrate?.([400, 200, 400, 200, 400]); } catch { /* not supported */ }
    try {
      const ctx = new AudioContext(); const o = ctx.createOscillator(); const g = ctx.createGain();
      o.frequency.value = 880; o.connect(g); g.connect(ctx.destination); g.gain.setValueAtTime(0.2, ctx.currentTime); o.start(); o.stop(ctx.currentTime + 0.8);
    } catch { /* the browser blocked sound */ }
    if (typeof Notification !== "undefined" && Notification.permission === "granted") try { new Notification(shop, { body: t("qsh.yourTurn") }); } catch { /* */ }
  }, [status, shop, t]);
  const cancel = useAction(async () => { await api(`shop/queue/tickets/${id}/cancel?t=${encodeURIComponent(token)}`, { method: "POST" }); onDone(); });
  if (tk.error) { return <div className="s-card mx-auto mt-10 max-w-md space-y-3 p-10 text-center"><p>{t("qsh.lost")}</p><Button onClick={onDone}>{t("qsh.again")}</Button></div>; }
  if (!tk.data) return <Loading />;
  const d = tk.data;
  const finished = d.status === "SERVED" || d.status === "NO_SHOW" || d.status === "CANCELLED" || !d.today;
  return (
    <div className="mx-auto max-w-md space-y-5 py-4 text-center">
      <p className="text-sm text-[var(--s-mute)]">{shop}</p>
      <div className={`s-card p-8 ${d.status === "CALLED" ? "animate-pulse !bg-emerald-600 !text-white" : ""}`}>
        <p className="text-sm opacity-80">{t("qsh.yourNumber")}</p>
        <p className="text-[84px] font-extrabold leading-none tnum">{d.number}</p>
        <p className="mt-3 text-lg font-bold">{d.status === "CALLED" ? t("qsh.yourTurn") : d.status === "WAITING" ? (d.ahead === 0 ? t("qsh.next") : t("qsh.ahead", { n: d.ahead })) : t(`qsh.s${d.status}`)}</p>
        {d.status === "WAITING" && d.ahead > 0 && <p className="text-sm opacity-80">{t("qsh.about", { n: d.estimateMinutes })}</p>}
      </div>
      <p className="text-sm text-[var(--s-mute)]">{t("qsh.nowServing")}: <b className="tnum">{d.nowServing ?? "—"}</b></p>
      {d.status === "WAITING" && typeof Notification !== "undefined" && Notification.permission === "default" && <Button variant="secondary" onClick={() => void Notification.requestPermission()}>{t("qsh.allowAlerts")}</Button>}
      <p className="text-xs text-[var(--s-mute)]">{t("qsh.keepOpen")}</p>
      <ErrorText error={cancel.error} />
      {finished ? <Button onClick={onDone}>{t("qsh.again")}</Button> : <Button variant="ghost" loading={cancel.loading} onClick={() => void cancel.run()}>{t("qsh.cancel")}</Button>}
    </div>
  );
}
