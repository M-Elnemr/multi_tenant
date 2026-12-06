"use client";

import type { useLnBooking } from "./booking";

type B = ReturnType<typeof useLnBooking>;

/** WhatsApp number box (highlighted, with its hint) plus the code step when the office asks to confirm the number. `field` is the template's own label+input wrapper. */
export function WaPhoneField({ b, prefix, children }: { b: B; prefix: "kx" | "lg" | "lc" | "nx" | "at" | "im" | "mn"; children: React.ReactNode }) {
  const { t, fe, otp } = b;
  return (
    <div className="wa-hl" data-field="phone">
      {children}
      <p className="wa-hint">💬 {otp.need ? t("lws.otpHint") : t("lws.waHint")}</p>
      {otp.need && !otp.sent && <button type="button" className={`${prefix}-btn`} disabled={otp.loading} onClick={otp.send}>{otp.loading ? "…" : t("lws.otpSend")}</button>}
      {otp.need && otp.sent && (
        <div data-field="otp" style={{ marginTop: 8 }}>
          <b style={{ fontSize: 13 }}>{t("lws.otpEnter")}</b>
          <input className={`${prefix}-in`} dir="ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp.code} onChange={(e) => otp.setCode(e.target.value)} style={{ textAlign: "center", letterSpacing: "0.4em", fontSize: 20, fontWeight: 700 }} />
          <button type="button" onClick={otp.send} disabled={otp.loading} style={{ fontSize: 12, fontWeight: 700, textDecoration: "underline", background: "none", border: 0, cursor: "pointer" }}>{t("lws.otpResend")}</button>
        </div>
      )}
      {fe.err("otp") && <p role="alert" style={{ color: "#dc2626", fontSize: 12, fontWeight: 600 }}>{fe.err("otp")}</p>}
    </div>
  );
}
