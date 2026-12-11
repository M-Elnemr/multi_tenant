"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { rapi } from "@/lib/resume/client";
import { useTr } from "@/lib/resume/use-tr";
import { Btn, TextField, SelectField, errorText, fieldErrors } from "@/components/resume/ui";

export function AuthShell({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  const { tr, locale } = useTr();
  return (
    <div className="rs-auth">
      <aside className="rs-auth-art" aria-hidden="true">
        <Link href="/employee" className="rs-logo"><span className="rs-logo-mark">R</span>{tr("lp.brand")}</Link>
        <p className="rs-auth-quote">{locale === "ar" ? "اكتب قصتك المهنية مرة واحدة، ودعها تعمل لأجلك في كل مكان." : "Write your professional story once, and let it work for you everywhere."}</p>
        <small style={{ opacity: .6 }}>{tr("lp.foot.tag")}</small>
      </aside>
      <main className="rs-auth-form">
        <div className="rs-auth-box">
          <div className="rs-spread"><Link href="/employee" className="rs-btn rs-btn-quiet rs-btn-sm">← {tr("auth.toLanding")}</Link><a className="rs-btn rs-btn-quiet rs-btn-sm" href={`/api/lang?l=${locale === "ar" ? "en" : "ar"}`}>{tr("lp.langSwitch")}</a></div>
          <div><h1 className="rs-h1">{title}</h1><p className="rs-sub">{sub}</p></div>
          {children}
        </div>
      </main>
    </div>
  );
}

function Password({ label, value, onChange, error, hint, autoComplete }: { label: string; value: string; onChange: (v: string) => void; error?: string; hint?: string; autoComplete: string }) {
  const { tr } = useTr();
  const [show, setShow] = useState(false);
  return (
    <div style={{ position: "relative" }}>
      <TextField label={label} value={value} onChange={onChange} type={show ? "text" : "password"} error={error} hint={hint} autoComplete={autoComplete} dir="ltr" />
      <button type="button" className="rs-btn rs-btn-quiet rs-btn-sm" onClick={() => setShow(!show)} style={{ position: "absolute", top: "1.55rem", insetInlineEnd: ".35rem" }}>{show ? tr("auth.hide") : tr("auth.show")}</button>
    </div>
  );
}

function safeNext(n: string | null, fallback: string) { return n && /^\/employee\/dashboard(\/|$|\?)/.test(n) ? n : fallback; }

export function RegisterForm() {
  const { tr, locale } = useTr();
  const router = useRouter();
  const [f, setF] = useState({ fullName: "", email: "", password: "", headline: "", lang: locale as string });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string>>({});
  const set = (k: string) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(null); setFe({});
    try {
      await rapi("auth/register", { body: f });
      router.push("/employee/welcome");
    } catch (x) { setFe(fieldErrors(tr, x)); setErr(errorText(tr, x)); setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="rs-stack" noValidate>
      <TextField label={tr("auth.fullName")} value={f.fullName} onChange={set("fullName")} error={fe.fullName} autoComplete="name" />
      <TextField label={tr("auth.email")} value={f.email} onChange={set("email")} type="email" error={fe.email} autoComplete="email" dir="ltr" />
      <Password label={tr("auth.password")} value={f.password} onChange={set("password")} error={fe.password} hint={tr("auth.passwordHint")} autoComplete="new-password" />
      <TextField label={tr("auth.headline")} value={f.headline} onChange={set("headline")} hint={tr("auth.headlineHint")} optional error={fe.headline} />
      <SelectField label={tr("auth.lang")} value={f.lang} onChange={set("lang")} options={[{ value: "ar", label: tr("c.lang.ar") }, { value: "en", label: tr("c.lang.en") }]} />
      {err && !Object.keys(fe).length && <div className="rs-notice rs-notice-bad" role="alert">{err}</div>}
      <Btn variant="ember" busy={busy} type="submit" style={{ width: "100%" }}>{tr("auth.register")}</Btn>
      <p className="rs-hint">{tr("auth.terms")}</p>
      <p style={{ margin: 0, fontSize: ".92rem" }}>{tr("auth.haveAccount")} <Link href="/employee/login" style={{ fontWeight: 700 }}>{tr("auth.login")}</Link></p>
    </form>
  );
}

export function LoginForm() {
  const { tr } = useTr();
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"), "/employee/dashboard");
  const [f, setF] = useState({ email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string>>({});
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(null); setFe({});
    try { await rapi("auth/login", { body: f }); router.push(next); }
    catch (x) { setFe(fieldErrors(tr, x)); setErr(errorText(tr, x)); setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="rs-stack" noValidate>
      <TextField label={tr("auth.email")} value={f.email} onChange={(v) => setF({ ...f, email: v })} type="email" error={fe.email} autoComplete="email" dir="ltr" />
      <Password label={tr("auth.password")} value={f.password} onChange={(v) => setF({ ...f, password: v })} autoComplete="current-password" />
      {err && <div className="rs-notice rs-notice-bad" role="alert">{err}</div>}
      <Btn variant="primary" busy={busy} type="submit" style={{ width: "100%" }}>{tr("auth.login")}</Btn>
      <div className="rs-spread" style={{ fontSize: ".92rem" }}>
        <Link href="/employee/forgot" style={{ fontWeight: 700 }}>{tr("auth.forgot")}</Link>
        <span>{tr("auth.noAccount")} <Link href="/employee/register" style={{ fontWeight: 700 }}>{tr("auth.register")}</Link></span>
      </div>
    </form>
  );
}

export function ForgotForm() {
  const { tr } = useTr();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(null);
    try { await rapi("auth/forgot", { body: { email } }); setSent(true); } catch (x) { setErr(errorText(tr, x)); }
    setBusy(false);
  };
  if (sent) return <div className="rs-notice rs-notice-ok" role="status">{tr("auth.forgotSent")}</div>;
  return (
    <form onSubmit={submit} className="rs-stack" noValidate>
      <TextField label={tr("auth.email")} value={email} onChange={setEmail} type="email" autoComplete="email" dir="ltr" />
      {err && <div className="rs-notice rs-notice-bad" role="alert">{err}</div>}
      <Btn variant="primary" busy={busy} type="submit">{tr("auth.sendLink")}</Btn>
      <Link href="/employee/login" style={{ fontWeight: 700, fontSize: ".92rem" }}>← {tr("auth.login")}</Link>
    </form>
  );
}

export function ResetForm() {
  const { tr } = useTr();
  const token = useSearchParams().get("token") ?? "";
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string>>({});
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(null); setFe({});
    try { await rapi("auth/reset", { body: { token, password: pw } }); setDone(true); } catch (x) { setFe(fieldErrors(tr, x)); setErr(errorText(tr, x)); }
    setBusy(false);
  };
  if (done) return <div className="rs-stack"><div className="rs-notice rs-notice-ok" role="status">{tr("auth.resetDone")}</div><Link className="rs-btn rs-btn-primary" href="/employee/login">{tr("auth.login")}</Link></div>;
  if (!token) return <div className="rs-notice rs-notice-bad">{tr("err.INVALID_TOKEN")}</div>;
  return (
    <form onSubmit={submit} className="rs-stack" noValidate>
      <Password label={tr("auth.newPassword")} value={pw} onChange={setPw} error={fe.password} hint={tr("auth.passwordHint")} autoComplete="new-password" />
      {err && !fe.password && <div className="rs-notice rs-notice-bad" role="alert">{err}</div>}
      <Btn variant="primary" busy={busy} type="submit">{tr("c.save")}</Btn>
    </form>
  );
}

export function VerifyView() {
  const { tr } = useTr();
  const token = useSearchParams().get("token") ?? "";
  const [state, setState] = useState<"busy" | "ok" | "bad">("busy");
  useEffect(() => { rapi("auth/verify", { body: { token } }).then(() => setState("ok")).catch(() => setState("bad")); }, [token]);
  return (
    <div className="rs-stack">
      <div className={`rs-notice ${state === "ok" ? "rs-notice-ok" : state === "bad" ? "rs-notice-bad" : ""}`} role="status">{state === "busy" ? tr("auth.verifying") : state === "ok" ? tr("auth.verified") : tr("auth.verifyFailed")}</div>
      <Link className="rs-btn rs-btn-primary" href="/employee/dashboard">{tr("nav.overview")}</Link>
    </div>
  );
}
