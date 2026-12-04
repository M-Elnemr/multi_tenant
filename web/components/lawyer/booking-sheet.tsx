"use client";

import { useState } from "react";
import { api } from "@/lib/client";
import { dateTime, money } from "@/lib/format";
import { statusTone, type Booking } from "@/lib/lawyer";
import { useFieldErrors } from "@/lib/use-field-errors";
import { useAction, useApi } from "@/components/hooks";
import { useI18n } from "@/components/i18n-provider";
import { Icon } from "@/components/icons";
import { Sheet } from "@/components/overlay";
import { NotifyClient } from "@/components/lawyer/notify-client";
import { ContactButtons, useIntl } from "@/components/lawyer/kit";
import { Badge, Button, ErrorText, Field, Input, Textarea, cx } from "@/components/ui";

const pad = (n: number) => String(n).padStart(2, "0");
const toLocal = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };

type Mode = "view" | "deny" | "move" | "cancel";

/** Everything about one booking request and every action on it, in one place. Each action tells the client on WhatsApp (ticked by default). */
export function BookingSheet({ b, write, areaName, onClose, onChanged }: { b: Booking | null; write: boolean; areaName: (k: string) => string; onClose: () => void; onChanged: (toast: string) => void }) {
  return (
    <Sheet open={!!b} onClose={onClose} title={b ? b.guestName : ""} width="28rem">
      {b && <Body key={b.id} b={b} write={write} areaName={areaName} onChanged={onChanged} />}
    </Sheet>
  );
}

function Fact({ icon, children }: { icon: string; children: React.ReactNode }) {
  return <li className="flex items-start gap-3 text-[14px] text-ink"><Icon name={icon} className="mt-0.5 h-4 w-4 shrink-0 text-muted" /><span className="min-w-0 flex-1">{children}</span></li>;
}

function Body({ b, write, areaName, onChanged }: { b: Booking; write: boolean; areaName: (k: string) => string; onChanged: (toast: string) => void }) {
  const { t, locale, currency } = useI18n();
  const [mode, setMode] = useState<Mode>("view");
  const [notify, setNotify] = useState(true);
  const [note, setNote] = useState("");
  const pend = b.status === "PENDING", appr = b.status === "APPROVED";
  const [now] = useState(() => Date.now());
  const past = new Date(b.startsAt).getTime() < now;
  const decide = useAction(async (status: string, toast: string, n?: string) => { await api(`lawyer/bookings/${b.id}`, { method: "PUT", body: { status, notifyClient: notify, ...(n ? { note: n } : {}) } }); onChanged(toast); });
  const convert = useAction(async () => { await api(`lawyer/bookings/${b.id}/convert-client`, { body: {} }); onChanged(t("lw.bk.converted")); });
  const actionable = write && (pend || appr);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2"><Badge tone={statusTone[b.status]}>{t(`lw.bks.${b.status}`)}</Badge><span className="font-mono text-xs text-muted">#{b.code}</span></div>
      <ul className="space-y-2.5 rounded-[16px] bg-surface-2 p-4 ring-1 ring-line">
        <Fact icon="calendar"><b>{dateTime(b.startsAt, locale)}</b></Fact>
        <Fact icon="briefcase">{b.serviceName ?? t("lw.bk.session")}{b.priceMinor ? ` · ${money(b.priceMinor, currency, locale)}` : ""}</Fact>
        <Fact icon="phone"><span className="flex flex-wrap items-center gap-2"><span dir="ltr" className="tnum">{b.guestPhone}</span><ContactButtons phone={b.guestPhone} waText={t("lw.bk.waText", { name: b.guestName, code: b.code })} size="sm" /></span></Fact>
        {b.caseType && <Fact icon="file">{areaName(b.caseType)}</Fact>}
        {b.topic && <Fact icon="chat"><span className="whitespace-pre-line text-ink-2">{b.topic}</span></Fact>}
        {b.decisionNote && <Fact icon="info"><span className="text-ink-2">{b.decisionNote}</span></Fact>}
      </ul>
      <ErrorText error={decide.error ?? convert.error} />

      {mode === "view" && actionable && (
        <div className="space-y-3">
          <NotifyClient checked={notify} onChange={setNotify} />
          {pend && <div className="grid grid-cols-2 gap-2"><Button size="lg" loading={decide.loading} onClick={() => void decide.run("APPROVED", t("lw.bkToast.APPROVED"))}><Icon name="check" className="h-4 w-4" />{t("lw.bk.approve")}</Button><Button size="lg" variant="secondary" onClick={() => setMode("deny")}>{t("lw.bk.deny")}</Button></div>}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => setMode("move")}><Icon name="calendar" className="h-4 w-4" />{t("lw.bk.move")}</Button>
            {appr && !past ? <Button variant="secondary" onClick={() => setMode("cancel")}>{t("lw.bk.cancelIt")}</Button> : <span />}
            {appr && past && <><Button variant="secondary" loading={decide.loading} onClick={() => void decide.run("DONE", t("lw.bkToast.DONE"))}><Icon name="check" className="h-4 w-4" />{t("lw.bks.DONE")}</Button><Button variant="secondary" loading={decide.loading} onClick={() => void decide.run("NO_SHOW", t("lw.bkToast.NO_SHOW"))}>{t("lw.bks.NO_SHOW")}</Button></>}
          </div>
        </div>
      )}
      {mode === "view" && write && (b.clientId
        ? <a href={`/dashboard/clients/${b.clientId}`} className="flex min-h-11 items-center justify-center gap-2 rounded-[14px] bg-surface-2 text-sm font-semibold text-brand ring-1 ring-line hover:bg-surface"><Icon name="users" className="h-4 w-4" />{t("lw.bk.isClient")}</a>
        : (pend || appr) && <Button variant="secondary" className="w-full" loading={convert.loading} onClick={() => void convert.run()}><Icon name="users" className="h-4 w-4" />{t("lw.bk.convert")}</Button>)}

      {mode === "deny" && <><NotifyClient checked={notify} onChange={setNotify} /><DenyForm b={b} notify={notify} onDone={() => onChanged(t("lw.bkToast.DENIED"))} /></>}
      {mode === "move" && <><NotifyClient checked={notify} onChange={setNotify} /><MoveForm b={b} notify={notify} onDone={() => onChanged(t("lw.bkToast.moved"))} /></>}
      {mode === "cancel" && (
        <div className="space-y-3">
          <NotifyClient checked={notify} onChange={setNotify} />
          <Field label={t("lw.bk.reason")} hint={t("offer.optional")}><Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          <Button variant="danger" className="w-full" loading={decide.loading} onClick={() => void decide.run("CANCELLED", t("lw.bkToast.CANCELLED"), note.trim() || undefined)}>{t("lw.bk.cancelIt")}</Button>
        </div>
      )}
      {mode !== "view" && <button type="button" onClick={() => setMode("view")} className="block w-full text-center text-sm font-semibold text-muted underline">{t("common.back")}</button>}
    </div>
  );
}

export function DenyForm({ b, notify, onDone }: { b: Booking; notify: boolean; onDone: () => void }) {
  const { t } = useI18n();
  const fe = useFieldErrors();
  const [note, setNote] = useState("");
  const save = useAction(async () => {
    if (!fe.check({ note: !note.trim() && t("srv.Tell the client why (it is shown on their booking page)") })) return;
    try { await api(`lawyer/bookings/${b.id}`, { method: "PUT", body: { status: "DENIED", note, notifyClient: notify } }); } catch (e) { if (!fe.fromError(e)) throw e; return; }
    onDone();
  });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5">{["lw.bk.r1", "lw.bk.r2", "lw.bk.r3"].map((r) => <button key={r} type="button" className="chip" onClick={() => setNote(t(r))}>{t(r)}</button>)}</div>
      <Field name="note" error={fe.err("note")} label={t("lw.bk.reason")} hint={t("lw.bk.reasonHint")}><Textarea rows={4} value={note} onChange={(e) => { setNote(e.target.value); fe.clear("note"); }} /></Field>
      {!fe.any && <ErrorText error={save.error} />}
      <Button variant="danger" className="w-full" loading={save.loading} onClick={() => save.run()}>{t("lw.bk.deny")}</Button>
    </div>
  );
}

export function MoveForm({ b, notify, onDone }: { b: Booking; notify: boolean; onDone: () => void }) {
  const { t } = useI18n();
  const intl = useIntl();
  const fe = useFieldErrors();
  const [day, setDay] = useState(toLocal(b.startsAt).slice(0, 10));
  const [time, setTime] = useState<string | null>(null);
  const slots = useApi<string[]>(`lawyer/slots?date=${day}`);
  const save = useAction(async () => {
    if (!fe.check({ startsAt: !time && t("srv.Choose a time") })) return;
    try { await api(`lawyer/bookings/${b.id}`, { method: "PUT", body: { status: "APPROVED", startsAt: time, notifyClient: notify } }); } catch (e) { if (!fe.fromError(e)) throw e; return; }
    onDone();
  });
  return (
    <div className="space-y-4">
      <Field label={t("lw.bk.day")}><Input type="date" value={day} onChange={(e) => { setDay(e.target.value); setTime(null); }} /></Field>
      <div data-field="startsAt" className="flex flex-wrap gap-1.5">
        {!slots.data && slots.loading && [0, 1, 2, 3].map((i) => <span key={i} className="skeleton h-9 w-20 !rounded-full" />)}
        {slots.data?.map((s) => <button key={s} type="button" onClick={() => setTime(s)} className={cx("chip tnum", time === s && "chip-on")} dir="ltr">{new Date(s).toLocaleTimeString(intl, { hour: "numeric", minute: "2-digit" })}</button>)}
        {slots.data && slots.data.length === 0 && <p className="text-sm text-muted">{t("lw.bk.noSlots")}</p>}
      </div>
      {fe.err("startsAt") && <p className="text-xs font-medium text-red-600">{fe.err("startsAt")}</p>}
      {!fe.any && <ErrorText error={save.error} />}
      <Button className="w-full" loading={save.loading} onClick={() => save.run()}>{t("lw.bk.moveSave")}</Button>
    </div>
  );
}
