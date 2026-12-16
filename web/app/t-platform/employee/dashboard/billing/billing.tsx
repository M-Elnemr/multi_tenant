"use client";

import { useState } from "react";
import { rapi } from "@/lib/resume/client";
import { useTr } from "@/lib/resume/use-tr";
import { Btn, errorText, fmtDate, TextField, useAsync, useToast } from "@/components/resume/ui";

export type BillingState = { state: "TRIAL" | "ACTIVE" | "EXPIRED"; daysLeft: number; trialEndsAt: string | null; paidUntil: string | null; monthMinor: number; currency: string; openRequest: { months: number; amountMinor: number; phone: string; status: string } | null };

const egp = (minor: number, locale: string) => `${new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US").format(minor / 100)} ${locale === "ar" ? "ج.م" : "EGP"}`;

/** Subscription: 14-day trial, then 100 EGP a month (1, 3, 6 or 12 months at a time), collected by customer service. */
export function BillingPage() {
  const { tr, locale } = useTr();
  const toast = useToast();
  const st = useAsync(() => rapi<BillingState>("me/billing"), []);
  const [months, setMonths] = useState(1);
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const b = st.data;
  if (!b) return <p className="rs-hint">…</p>;
  const open = b.openRequest;
  const end = b.state === "ACTIVE" ? b.paidUntil : b.trialEndsAt;
  const send = async () => {
    setBusy(true);
    try { await rapi("me/billing/request", { body: { months, phone } }); st.reload(); setEditing(false); } catch (e) { toast(errorText(tr, e), true); }
    setBusy(false);
  };
  return (
    <div className="rs-stack" style={{ gap: "1.25rem", maxWidth: "44rem" }}>
      <header><h1 className="rs-h1">{tr("bill.title")}</h1><p className="rs-hint">{tr("bill.sub")}</p></header>
      <section className="rs-card rs-stack">
        <p style={{ margin: 0 }}><span className={`rs-badge ${b.state === "EXPIRED" ? "rs-badge-warn" : "rs-badge-ok"}`}>{tr(`bill.state.${b.state}`)}</span></p>
        {b.state !== "EXPIRED" && <p style={{ margin: 0, fontWeight: 700 }}>{tr("bill.daysLeft", { n: b.daysLeft })}{end ? ` · ${tr("bill.endsOn", { date: fmtDate(end, locale) })}` : ""}</p>}
        {b.state === "EXPIRED" && <p style={{ margin: 0 }}>{tr("bill.ended")}</p>}
      </section>
      {open && !editing ? (
        <section className="rs-card rs-stack" style={{ textAlign: "center" }}>
          <h2 className="rs-h2" style={{ margin: 0 }}>{tr("bill.received")}</h2>
          <p style={{ margin: 0 }}>{tr("bill.receivedBody", { phone: open.phone, amount: egp(open.amountMinor, locale) })}</p>
          <div><Btn onClick={() => { setMonths(open.months); setPhone(open.phone); setEditing(true); }}>{tr("bill.update")}</Btn></div>
        </section>
      ) : (
        <section className="rs-card rs-stack">
          <h2 className="rs-h2" style={{ margin: 0 }}>{tr("bill.choose")}</h2>
          <div className="rs-seg" role="group" aria-label={tr("bill.choose")}>
            {[1, 3, 6, 12].map((m) => <button key={m} type="button" aria-pressed={months === m} onClick={() => setMonths(m)}>{m === 1 ? tr("bill.month1") : tr("bill.months", { n: m })}</button>)}
          </div>
          <p style={{ margin: 0, fontWeight: 800, fontSize: "1.3rem" }}>{tr("bill.total", { amount: egp(b.monthMinor * months, locale) })}</p>
          <TextField label={tr("bill.phone")} value={phone} onChange={setPhone} dir="ltr" hint={tr("bill.phoneHint")} />
          {b.state === "ACTIVE" && <p className="rs-hint" style={{ margin: 0 }}>{tr("bill.extendNote")}</p>}
          <div><Btn variant="primary" busy={busy} disabled={phone.trim().length < 8} onClick={send}>{tr("bill.send")}</Btn></div>
          <p className="rs-hint" style={{ margin: 0 }}>{tr("bill.note")}</p>
        </section>
      )}
    </div>
  );
}
