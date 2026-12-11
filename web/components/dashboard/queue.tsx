"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { useAction, useApi } from "../hooks";
import { useI18n } from "../i18n-provider";
import { Icon } from "../icons";
import { useToast } from "../toast";
import { Badge, Button, Empty, ErrorText, Field, Input, Textarea } from "../ui";
import { useSection } from "./section";
import { CardSkeletons, CopyField, Figure, Panel, PanelHead, PillTabs, SwitchRow } from "./marketing/kit";

type Ticket = { id: string; number: number; name: string; phone: string | null; partySize: number; note: string; status: "WAITING" | "CALLED"; createdAt: string; calledAt: string | null };
type Board = { settings: { enabled: boolean; open: boolean; avgMinutes: number; note: string }; tickets: Ticket[]; served: number; nowServing: number | null; joinUrl: string };

const TABS = ["line", "settings"] as const;

/** The QR waiting line: staff call the next number; customers follow their turn on their phones. */
export default function QueueScreen() {
  const { t } = useI18n();
  const [tab, go] = useSection(TABS, "line");
  return (
    <div className="space-y-5">
      <PillTabs id="queue" value={tab} onChange={(k) => go(k)} tabs={[{ key: "line", label: t("qu.tabLine"), icon: "queue" }, { key: "settings", label: t("qu.tabSettings"), icon: "qr" }]} />
      {tab === "line" ? <Line /> : <Settings />}
    </div>
  );
}

function Line() {
  const { t, locale } = useI18n();
  const toast = useToast();
  const d = useApi<Board>("store/queue");
  const reload = d.reload;
  useEffect(() => { const id = setInterval(() => void reload(), 5000); return () => clearInterval(id); }, [reload]);
  const [name, setName] = useState("");
  const next = useAction(async () => { await api("store/queue/next", { method: "POST" }); await d.reload(); });
  const mark = useAction(async (id: string, status: string) => { await api(`store/queue/tickets/${id}`, { method: "PUT", body: { status } }); await d.reload(); });
  const walk = useAction(async () => { await api("store/queue/walk-in", { body: { name } }); setName(""); toast(t("qu.added")); await d.reload(); });
  if (!d.data) return <CardSkeletons n={2} className="grid gap-5 lg:grid-cols-2" h="h-72" />;
  const b = d.data;
  if (!b.settings.enabled) return <Panel className="p-8"><Empty icon="queue" title={t("qu.offTitle")} action={<a href="?tab=settings" className="font-semibold text-brand hover:underline">{t("qu.turnOn")}</a>}>{t("qu.offHint")}</Empty></Panel>;
  const waiting = b.tickets.filter((x) => x.status === "WAITING");
  const called = b.tickets.filter((x) => x.status === "CALLED");
  const time = (iso: string) => new Date(iso).toLocaleTimeString(locale === "ar" ? "ar-EG" : "en-GB", { hour: "2-digit", minute: "2-digit" });
  return (
    <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
      <div className="space-y-5">
        <Panel className="space-y-4 p-5 text-center">
          <p className="text-[13px] text-muted">{t("qu.nowServing")}</p>
          <p className="tnum text-[64px] font-extrabold leading-none text-brand">{b.nowServing ?? "—"}</p>
          <Button variant="ink" size="lg" className="w-full" disabled={waiting.length === 0} loading={next.loading} onClick={() => void next.run()}><Icon name="bell" className="h-5 w-5" />{t("qu.callNext")}</Button>
          <ErrorText error={next.error ?? mark.error} />
          {!b.settings.open && <Badge tone="amber">{t("qu.closedNow")}</Badge>}
        </Panel>
        <div className="grid grid-cols-2 gap-3"><Figure label={t("qu.waiting")} value={waiting.length} /><Figure label={t("qu.served")} value={b.served} /></div>
        <Panel className="space-y-3 p-5">
          <PanelHead icon="plus" title={t("qu.walkIn")} hint={t("qu.walkInHint")} />
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void walk.run(); }}>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("form.name")} />
            <Button variant="secondary" type="submit" loading={walk.loading}>{t("qu.add")}</Button>
          </form>
          <ErrorText error={walk.error} />
        </Panel>
      </div>
      <Panel className="space-y-3 p-5">
        <PanelHead icon="queue" title={t("qu.list")} />
        {b.tickets.length === 0 ? <Empty compact icon="queue">{t("qu.empty")}</Empty> : (
          <ul className="divide-y divide-line">
            {[...called, ...waiting].map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-3 py-3">
                <span className={`grid h-12 w-12 place-items-center rounded-[12px] text-[20px] font-extrabold tnum ${x.status === "CALLED" ? "bg-brand text-white" : "bg-canvas text-ink ring-1 ring-line"}`}>{x.number}</span>
                <div className="min-w-0 flex-1 text-[13px]">
                  <p className="font-semibold text-ink">{x.name}{x.partySize > 1 ? <span className="ms-1 text-muted">· {t("qu.people", { n: x.partySize })}</span> : null}</p>
                  <p className="text-[12px] text-muted">{x.status === "CALLED" ? t("qu.calledAt", { t: time(x.calledAt ?? x.createdAt) }) : t("qu.since", { t: time(x.createdAt) })}{x.note ? ` · ${x.note}` : ""}</p>
                </div>
                <div className="flex gap-1.5">
                  {x.status === "WAITING" && <Button size="sm" variant="secondary" onClick={() => void mark.run(x.id, "CALLED")}>{t("qu.call")}</Button>}
                  {x.status === "CALLED" && <Button size="sm" variant="ink" onClick={() => void mark.run(x.id, "SERVED")}>{t("qu.serve")}</Button>}
                  {x.status === "CALLED" && <Button size="sm" variant="ghost" onClick={() => void mark.run(x.id, "NO_SHOW")}>{t("qu.noShow")}</Button>}
                  {x.status === "WAITING" && <Button size="sm" variant="ghost" onClick={() => void mark.run(x.id, "CANCELLED")}><Icon name="close" className="h-4 w-4" /></Button>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

function Settings() {
  const { t } = useI18n();
  const toast = useToast();
  const d = useApi<Board>("store/queue");
  const [edit, setEdit] = useState<Board["settings"] | null>(null);
  const f = edit ?? d.data?.settings;
  const [qr, setQr] = useState<string | null>(null);
  const url = d.data?.joinUrl;
  useEffect(() => { if (url) void QRCode.toDataURL(url, { margin: 1, width: 720 }).then(setQr); }, [url]);
  const save = useAction(async () => { if (!f) return; await api("store/queue/settings", { method: "PUT", body: { ...f, avgMinutes: Number(f.avgMinutes) } }); setEdit(null); toast(t("common.saved")); await d.reload(); });
  if (!f || !d.data) return <CardSkeletons n={2} className="grid gap-5 lg:grid-cols-2" h="h-72" />;
  return (
    <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
      <Panel className="space-y-4 p-5 print:hidden">
        <PanelHead icon="queue" title={t("qu.settingsTitle")} hint={t("qu.settingsHint")} />
        <SwitchRow title={t("qu.enabled")} hint={t("qu.enabledHint")} checked={f.enabled} onChange={(v) => setEdit({ ...f, enabled: v })} />
        <SwitchRow title={t("qu.open")} hint={t("qu.openHint")} checked={f.open} onChange={(v) => setEdit({ ...f, open: v })} />
        <Field label={t("qu.avg")} hint={t("qu.avgHint")}><Input dir="ltr" inputMode="numeric" value={String(f.avgMinutes)} onChange={(e) => setEdit({ ...f, avgMinutes: Number(e.target.value.replace(/\D/g, "")) })} /></Field>
        <Field label={t("qu.note")}><Textarea rows={2} maxLength={300} value={f.note} placeholder={t("qu.notePh")} onChange={(e) => setEdit({ ...f, note: e.target.value })} /></Field>
        <CopyField value={d.data.joinUrl} href={d.data.joinUrl} />
        <ErrorText error={save.error} />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => window.print()}><Icon name="print" className="h-4 w-4" />{t("lc.print")}</Button>
          <Button variant="ink" loading={save.loading} onClick={() => void save.run()}>{t("common.save")}</Button>
        </div>
      </Panel>
      <div id="queue-poster" className="mx-auto w-full max-w-[420px] rounded-[24px] bg-white p-8 text-center text-slate-900 shadow-[0_20px_50px_-24px_rgb(0_0_0/.45)] ring-1 ring-line print:max-w-none print:shadow-none print:ring-0">
        <p className="text-[26px] font-extrabold">{t("qu.posterTitle")}</p>
        <p className="mt-1 text-[14px] text-slate-600">{t("qu.posterHint")}</p>
        {qr ? <img src={qr} alt="" className="mx-auto mt-5 h-60 w-60" /> : <div className="skeleton mx-auto mt-5 h-60 w-60 rounded-lg" />}
        <p className="mt-4 text-[13px] text-slate-500">{t("qu.posterSteps")}</p>
      </div>
      <style>{`@media print { body * { visibility: hidden; } #queue-poster, #queue-poster * { visibility: visible; } #queue-poster { position: fixed; inset: 0; margin: auto; } }`}</style>
    </div>
  );
}
