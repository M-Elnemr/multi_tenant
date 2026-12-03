"use client";

import { useI18n } from "./i18n-provider";
import { Icon } from "./icons";

/** The «link your WhatsApp» waiting state: three highlighted steps and a large QR in a WhatsApp-green frame with a scanning line. Shared by the lawyer and the shop cards. */
export function WhatsAppQrPanel({ qr, pairingCode }: { qr?: string | null; pairingCode?: string | null }) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const steps: { n: number; body: React.ReactNode }[] = [
    { n: 1, body: ar ? <>على التليفون افتح <b>واتساب</b> ← <b>الإعدادات</b> ← <b>الأجهزة المرتبطة</b>.</> : <>On your phone open <b>WhatsApp</b> → <b>Settings</b> → <b>Linked devices</b>.</> },
    { n: 2, body: ar ? <>اضغط <b>«ربط جهاز»</b> وامسح الكود اللي على اليمين.</> : <>Tap <b>“Link a device”</b> and scan the code.</> },
    { n: 3, body: ar ? <>سيب التليفون <b>متصل بالإنترنت</b>. الصفحة بتتحدث لوحدها أول ما يتربط.</> : <>Keep the phone <b>online</b>. This page updates by itself once linked.</> },
  ];
  return (
    <div className="grid gap-5 rounded-2xl bg-gradient-to-br from-emerald-50 to-white p-4 ring-1 ring-emerald-200 sm:grid-cols-[1fr_auto] sm:items-center sm:p-5">
      <div className="space-y-3">
        <span className="inline-flex items-center gap-2 rounded-full bg-emerald-600 px-3 py-1 text-xs font-bold text-white">
          <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white/80" /><span className="relative inline-flex h-2 w-2 rounded-full bg-white" /></span>
          {ar ? "في انتظار التليفون" : "Waiting for your phone"}
        </span>
        <ol className="space-y-2">
          {steps.map((s) => (
            <li key={s.n} className="flex items-start gap-3 rounded-xl bg-white p-3 text-[14px] leading-relaxed text-ink-2 shadow-sm ring-1 ring-emerald-100">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-emerald-500 text-sm font-extrabold text-white">{s.n}</span>
              <span className="pt-0.5 [&_b]:font-extrabold [&_b]:text-emerald-800">{s.body}</span>
            </li>
          ))}
        </ol>
      </div>
      <div className="mx-auto">
        <div className="relative rounded-[22px] bg-white p-3 shadow-[0_18px_44px_-18px_rgba(5,150,105,.7)] ring-4 ring-emerald-500">
          {/* corner brackets */}
          {["start-1 top-1 border-s-4 border-t-4 rounded-ss-xl", "end-1 top-1 border-e-4 border-t-4 rounded-se-xl", "start-1 bottom-1 border-s-4 border-b-4 rounded-es-xl", "end-1 bottom-1 border-e-4 border-b-4 rounded-ee-xl"].map((c) => <span key={c} aria-hidden className={`pointer-events-none absolute h-6 w-6 border-emerald-700 ${c}`} />)}
          {qr
            /* eslint-disable-next-line @next/next/no-img-element -- the QR comes from the server as a data URL */
            ? <img src={qr} alt="QR" className="h-60 w-60 rounded-lg object-contain sm:h-64 sm:w-64" />
            : <div className="grid h-60 w-60 place-items-center sm:h-64 sm:w-64"><span className="h-9 w-9 animate-spin rounded-full border-4 border-emerald-200 border-t-emerald-600" /></div>}
          {qr ? <span aria-hidden className="qr-scan pointer-events-none absolute inset-x-3 h-0.5 rounded-full bg-emerald-500/80 shadow-[0_0_14px_3px_rgba(16,185,129,.7)]" /> : null}
        </div>
        <p className="mt-2 flex items-center justify-center gap-1.5 text-xs font-bold text-emerald-800"><Icon name="chat" className="h-4 w-4" />{ar ? "امسح الكود من واتساب" : "Scan from WhatsApp"}</p>
        {pairingCode ? <p className="mt-2 text-center text-xs text-muted">{ar ? "أو اربط بالكود ده" : "Or link with this code"}<b dir="ltr" className="mt-1 block rounded-lg bg-white px-3 py-1.5 font-mono text-lg tracking-[0.25em] text-ink ring-1 ring-emerald-200">{pairingCode}</b></p> : null}
      </div>
    </div>
  );
}
