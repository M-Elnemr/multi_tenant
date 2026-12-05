"use client";

import { WaPhoneField } from "../shared/otp-block";
import { CaseTypeSelect, type AreaOpt } from "../shared/case-type";
import Link from "next/link";
import { Suspense } from "react";
import { ErrorText } from "@/components/ui";
import { IArrow } from "../shared/icons";
import { STATUS_TONE, useLnBooking, useLnTrack, type Svc } from "../shared/booking";

const Arrow = () => <IArrow className="at-arrow" />;

function Fld({ label, err, children }: { label: string; err?: string | null; children: React.ReactNode }) {
  return <label className={`at-fld${err ? " bad" : ""}`}><span>{label}</span>{children}{err && <span className="at-err" role="alert">{err}</span>}</label>;
}

function BookInner({ services, phone, open, areas = [] }: { services: Svc[]; phone: string; open: boolean; areas?: AreaOpt[] }) {
  const b = useLnBooking(services);
  const { t, fe } = b;
  if (!open) return <div className="at-empty"><h3>{t("lws.bookingClosed")}</h3>{phone && <a href={`tel:${phone}`} className="at-btn" dir="ltr">{phone}</a>}</div>;
  if (b.done) return (
    <div className="at-done">
      <p className="at-eye">{b.done.status === "APPROVED" ? t("lws.doneApproved") : t("lws.donePending")}</p>
      <h1>{b.done.guestName}</h1>
      <p style={{ fontSize: "1.3rem" }}>{b.fmtWhen(b.done.startsAt)}</p>
      <div><p style={{ color: "var(--text2)" }}>{t("lws.yourCode")}</p><p className="at-code" dir="ltr">{b.done.code}</p><p style={{ color: "var(--text2)", marginBlockStart: 10 }}>{t("lws.codeHint")}</p></div>
      <div className="at-cta-row"><Link href={`/booking?code=${b.done.code}`} className="at-btn">{t("lws.track")}<Arrow /></Link><Link href="/" className="at-btn at-btn-line">{t("lws.backHome")}</Link></div>
    </div>
  );
  const fullyBooked = b.days.data && !b.firstFree;
  return (
    <form className="at-bk" onSubmit={(e) => { e.preventDefault(); void b.send.run(); }} noValidate>
      <div>
        {services.length > 1 && (
          <div className="at-step">
            <div className="at-step-h"><span>1</span><h2>{t("lws.chooseService")}</h2></div>
            <div className="at-opt">{services.map((s) => (
              <button type="button" key={s.id} className="at-pick" aria-pressed={b.service === s.id} onClick={() => b.pickService(s.id)}>
                <b>{s.name}</b><small>{t("lws.minutes", { n: s.durationMinutes })} · {t(`lws.mode.${s.mode}`)}{b.price(s) ? ` · ${b.price(s)}` : ""}</small>
              </button>
            ))}</div>
          </div>
        )}
        <div className="at-step">
          <div className="at-step-h"><span>{services.length > 1 ? 2 : 1}</span><h2>{t("lws.chooseTime")}</h2></div>
          {b.loadError && <div className="at-note" role="alert">{b.loadError} <button type="button" className="at-btn at-btn-line" onClick={() => void b.reloadTimes()}>{t("lnx.err.retry")}</button></div>}
          {b.days.loading && !b.days.data && <div className="at-sk" aria-hidden="true" />}
          {fullyBooked && <div className="at-note">{t("lws.fullyBooked")}</div>}
          {b.days.data && b.firstFree && (
            <>
              <div className="at-days" role="group">{b.days.data.map((d) => (
                <button type="button" key={d.date} className="at-pick" disabled={d.free === 0} aria-pressed={b.chosenDay === d.date} onClick={() => b.pickDay(d.date)}>
                  <small>{b.fmtDay(d.date, { weekday: "short" })}</small><b>{b.fmtDay(d.date, { day: "numeric" })}</b><small>{b.fmtDay(d.date, { month: "short" })}</small>
                </button>
              ))}</div>
              {b.slots.loading && !b.slots.data ? <div className="at-sk" aria-hidden="true" />
                : b.slots.data && b.slots.data.length === 0 ? <div className="at-note">{t("lws.noTimes")}</div>
                : <div className="at-times" role="group">{(b.slots.data ?? []).map((s) => <button type="button" key={s} className="at-pick" aria-pressed={b.time === s} onClick={() => b.pickTime(s)}>{b.fmtTime(s)}</button>)}</div>}
              {fe.err("startsAt") && <p className="at-err" role="alert">{fe.err("startsAt")}</p>}
            </>
          )}
        </div>
        <div className="at-step">
          <div className="at-step-h"><span>{services.length > 1 ? 3 : 2}</span><h2>{t("lws.yourDetails")}</h2></div>
          <Fld label={t("lws.name")} err={fe.err("name")}><input className="at-in" autoComplete="name" value={b.f.name} onChange={(e) => b.setField("name", e.target.value)} /></Fld>
          <WaPhoneField b={b} prefix="at"><Fld label={t("lws.waPhone")} err={fe.err("phone")}><input className="at-in" dir="ltr" inputMode="tel" autoComplete="tel" value={b.f.phone} onChange={(e) => b.setField("phone", e.target.value)} /></Fld></WaPhoneField>
          <CaseTypeSelect areas={areas} value={b.caseType} onChange={b.setCaseType} className="at-in" />
          <Fld label={t("lws.topic")} err={fe.err("topic")}><textarea className="at-in" rows={3} placeholder={t("lws.topicPh")} value={b.f.topic} onChange={(e) => b.setField("topic", e.target.value)} /></Fld>
          <p className="at-note">{t("lws.private")}</p>
        </div>
      </div>
      <aside>
        <div className="at-sum">
          <h3>{t("lws.summary")}</h3>
          <dl style={{ margin: 0 }}>
            <div><dt>{t("lws.session")}</dt><dd>{b.svc?.name ?? "—"}</dd></div>
            <div><dt>{t("lws.when")}</dt><dd>{b.time ? b.fmtWhen(b.time, false) : "—"}</dd></div>
            {b.svc && <div><dt>{t("lws.duration")}</dt><dd>{t("lws.minutes", { n: b.svc.durationMinutes })}</dd></div>}
            {b.price(b.svc) && <div><dt>{t("lws.fee")}</dt><dd>{b.price(b.svc)}</dd></div>}
          </dl>
          <p style={{ fontSize: ".85rem", opacity: .75, marginBlockStart: 8 }}>{t("lws.payAtOffice")}</p>
          {b.errorText && <p className="at-err" role="alert">{b.errorText}</p>}
          <button type="submit" className="at-btn" disabled={b.send.loading}>{t("lws.confirm")}<Arrow /></button>
        </div>
      </aside>
    </form>
  );
}

export function AtBookClient(props: { services: Svc[]; phone: string; open: boolean; areas?: AreaOpt[] }) {
  return <Suspense><BookInner {...props} /></Suspense>;
}

function TrackInner() {
  const k = useLnTrack();
  const { t, b } = k;
  return (
    <div className="at-wrap" style={{ paddingBlock: "clamp(40px,6vw,80px)", maxInlineSize: 760 }}>
      <form className="at-step" onSubmit={(e) => { e.preventDefault(); void k.find.run(); }}>
        <Fld label={t("lws.code")}><input className="at-in" dir="ltr" style={{ textTransform: "uppercase", letterSpacing: ".15em" }} value={k.code} onChange={(e) => k.setCode(e.target.value)} /></Fld>
        <Fld label={t("lws.phone")}><input className="at-in" dir="ltr" inputMode="tel" value={k.phone} onChange={(e) => k.setPhone(e.target.value)} /></Fld>
        <ErrorText error={k.find.error} />
        <div><button type="submit" className="at-btn" disabled={k.find.loading}>{t("lws.find")}<Arrow /></button></div>
      </form>
      {b && (
        <div className="at-box" style={{ display: "grid", gap: 14 }}>
          <span className={`at-st ${STATUS_TONE[b.status] ?? "off"}`}>{t(`lws.st.${b.status}`)}</span>
          <h3 style={{ fontSize: "1.8rem" }}>{k.when(b.startsAt)}</h3>
          {b.serviceName && <p style={{ color: "var(--text2)" }}>{b.serviceName}</p>}
          {b.decisionNote && <p className="at-note">{b.decisionNote}</p>}
          <ErrorText error={k.cancel.error} />
          {(b.status === "PENDING" || b.status === "APPROVED") && <div><button type="button" className="at-btn at-btn-line" disabled={k.cancel.loading} onClick={() => void k.cancel.run()}>{t("lws.cancelBooking")}</button></div>}
        </div>
      )}
    </div>
  );
}

export function AtTrackClient() {
  return <Suspense><TrackInner /></Suspense>;
}
