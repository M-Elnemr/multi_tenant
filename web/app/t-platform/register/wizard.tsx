"use client";

/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { ApiError, api, newKey } from "@/lib/client";
import { OtpBoxes } from "@/components/otp-boxes";
import { latinDigits } from "@/components/inputs";
import { CountryPhone } from "@/components/country-phone";
import { useAction, useApi } from "@/components/hooks";
import { CategoryPicker, categoriesValid, type CategoryOption } from "@/components/category-picker";
import { useI18n } from "@/components/i18n-provider";
import { ErrorText, Field, Input } from "@/components/ui";
import { useFieldErrors } from "@/lib/use-field-errors";
import { Icon, type IconName } from "@/components/icons";
import { BrandName, LogoMark } from "@/components/brand";
import { trackStep } from "@/components/visit-tracker";

type Type = "STORE" | "CLINIC" | "LAWYER" | "SERVICE";

function slugify(s: string) {
  return s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
}

/** A mobile number is required to register: Egyptian 01x xxxxxxxx, or an international +number. */
const validMobile = (p: string) => {
  const v = p.trim();
  if (/^\+20/.test(v)) return /^\+201[0125]\d{8}$/.test(v);        // Egypt
  if (/^\+966/.test(v)) return /^\+9665\d{8}$/.test(v);            // Saudi Arabia: 5X XXX XXXX
  if (/^\+971/.test(v)) return /^\+9715\d{8}$/.test(v);            // Emirates: 5X XXX XXXX
  return /^(\+\d{8,15}|01[0125]\d{8}|1[0125]\d{8})$/.test(v);
};
const pwScore = (p: string) => (p.length < 8 ? 0 : (p.length >= 12 ? 1 : 0) + (/[A-Za-z]/.test(p) && /\d/.test(p) ? 1 : 0) + (/[^A-Za-z0-9]/.test(p) ? 1 : 0) >= 2 ? 2 : 1);

/** Each vertical has its own look in the journey (the shop one is the AI one). */
const THEME: Record<Type, { pane: string; accent: string; btn: string; ring: string; icon: IconName }> = {
  STORE: { pane: "bg-[#07090d] text-white", accent: "#7c5cff", btn: "bg-[#0d1117] text-white hover:bg-black", ring: "focus-within:ring-[#7c5cff]/30", icon: "bag" },
  CLINIC: { pane: "bg-[#0f3d3a] text-[#f3efe6]", accent: "#0f5e57", btn: "bg-[#0f5e57] text-white hover:bg-[#0c4c46]", ring: "focus-within:ring-[#0f5e57]/30", icon: "stethoscope" },
  SERVICE: { pane: "bg-[#1b1233] text-[#f4efff]", accent: "#e0457b", btn: "bg-[#e0457b] text-white hover:bg-[#c93a6c]", ring: "focus-within:ring-[#e0457b]/30", icon: "calendar" },
  LAWYER: { pane: "bg-[#14213d] text-[#f5efe0]", accent: "#b08d57", btn: "bg-[#14213d] text-white hover:bg-[#0e182d]", ring: "focus-within:ring-[#b08d57]/30", icon: "scale" },
};

/**
 * Sign-up as a short journey: (choose type) → name and what you sell → account and address → activation.
 * Creates the business with the same onboarding call as before; the site is live on its own subdomain when it finishes, then the owner is signed in on it:
 * a shop lands on /dashboard/welcome (AI seller setup), a clinic or office on its dashboard.
 */
export function RegisterWizard({ rootDomain: platformDomain, lawyerDomain, initialType }: { rootDomain: string; lawyerDomain?: string; initialType: Type | null }) {
  const { t, locale } = useI18n();
  const reduce = useReducedMotion();
  const [type, setType] = useState<Type | null>(initialType);
  const [step, setStep] = useState(1);
  const [dirn, setDirn] = useState(1);
  const [name, setName] = useState("");
  const [manualSlug, setManualSlug] = useState<string | null>(null);
  const [exists, setExists] = useState(false);   // the number already has an account: no code is sent, the owner signs in or adds a business with the account's password
  // The address is made for the owner: from the name when it has latin letters, else a short random one (an Arabic name has none).
  const [rand] = useState(() => Math.random().toString(36).slice(2, 6));
  const [suffix, setSuffix] = useState("");
  const rootDomain = type === "LAWYER" && lawyerDomain ? lawyerDomain : platformDomain;   // a law office's site is name.<lawyers' domain>, not name.<platform domain>
  const base = slugify(name);
  const auto = (base.length >= 3 ? base : `${type === "CLINIC" ? "clinic" : type === "LAWYER" ? "law" : type === "SERVICE" ? "service" : "shop"}-${rand}`) + (suffix ? `-${suffix}` : "");
  const slug = manualSlug ?? auto;
  const [check, setCheck] = useState<{ slug: string; state: "ok" | "taken" | "invalid" }>({ slug: "", state: "ok" });
  const [owner, setOwner] = useState({ phone: "", password: "" });
  const [showPw, setShowPw] = useState(false);
  const [tried, setTried] = useState(false);
  const fe = useFieldErrors();   // missing / wrong fields are marked yellow and scrolled into view when a button is pressed
  const [cats, setCats] = useState<string[]>([]);
  const [otherCat, setOtherCat] = useState("");
  const catOptions = useApi<CategoryOption[]>(type ? `onboarding/categories?type=${type}` : null);
  const [key] = useState(newKey);
  const [done, setDone] = useState<{ host: string; tenantId: string } | null>(null);
  const [opening, setOpening] = useState(false);
  const [ready, setReady] = useState(false);
  // The WhatsApp code step exists only while the platform's WhatsApp number is linked (the server says so); otherwise sign-up is the two steps it always was.
  const cfg = useApi<{ phoneVerifyEnabled: boolean; codeLength: number }>("onboarding/config");
  const verifyOn = cfg.data?.phoneVerifyEnabled ?? false;
  const codeLen = cfg.data?.codeLength ?? 4;
  const [code, setCode] = useState("");
  const [resendAt, setResendAt] = useState(0);
  const [tick, setTick] = useState(() => Date.now());

  // Debounced live availability check; state is only written after the response arrives.
  useEffect(() => {
    if (slug.length < 3) return;
    const h = setTimeout(async () => {
      try {
        const r = await api<{ available: boolean }>(`onboarding/slug-available?slug=${encodeURIComponent(slug)}`);
        if (!r.available && manualSlug === null) setSuffix(Math.random().toString(36).slice(2, 5));   // taken: quietly try another
        setCheck({ slug, state: r.available ? "ok" : "taken" });
      } catch { setCheck({ slug, state: "invalid" }); }
    }, 350);
    return () => clearTimeout(h);
  }, [slug, manualSlug]);
  const avail: "idle" | "checking" | "ok" | "taken" | "invalid" = slug.length < 3 ? "idle" : check.slug === slug ? check.state : "checking";

  // A brand-new address may need up to a minute before its secure certificate exists. Wait for it here, so the button never lands on a browser warning.
  const doneHost = done?.host;
  useEffect(() => {
    if (!doneHost) return;
    let stop = false;
    const probe = async () => {
      try {
        const port = window.location.port ? `:${window.location.port}` : "";
        await fetch(`${window.location.protocol}//${doneHost}${port}/api/v1/tenant/resolve`, { mode: "no-cors", cache: "no-store" });
        if (!stop) setReady(true);
      } catch {
        if (!stop) setTimeout(() => void probe(), 3000);
      }
    };
    void probe();
    return () => { stop = true; };
  }, [doneHost]);

  const siteUrl = (host: string) => `${window.location.protocol}//${host}${window.location.port ? `:${window.location.port}` : ""}`;

  const go = (s: number) => { setDirn(s > step ? 1 : -1); setStep(s); };
  const createCall = async (typed?: string) => {
    return await api<{ host: string; tenant: { id: string } }>("onboarding/tenants", {
      body: { type, name: name.trim(), slug, ownerFirstName: name.trim(), phone: owner.phone.trim(), password: owner.password, locale, categories: cats, otherCategory: cats.includes("other") ? otherCat.trim() : undefined, code: typed ?? (step === 3 && code.length === codeLen ? code : undefined) },
      idempotencyKey: key,
    });
  };

  // `typed` is the code the boxes just completed: the auto-submit fires before the new digit is in state, so it is handed over instead of read back
  const create = useAction(async (typed?: string) => {
    let r: { host: string; tenant: { id: string } };
    try { r = await createCall(typed); } catch (e) {
      // an address / account / field problem belongs to step 2, so show it there under its input
      if (step === 3 && e instanceof ApiError && ["SLUG_TAKEN", "ACCOUNT_EXISTS", "VALIDATION_ERROR"].includes(e.code)) go(e.code === "SLUG_TAKEN" ? 1 : 2);
      throw e;
    }
    trackStep("/register/~done");
    setDone({ host: r.host, tenantId: r.tenant.id });
  });

  // Step 2 sends the code and moves on to step 3; if the server cannot send it (platform number down) the account is simply created without the code.
  const send = useAction(async () => {
    const r = await api<{ verification: string; resendAfter: number }>("onboarding/phone/send", { body: { phone: owner.phone.trim() } });
    if (r.verification === "EXISTS") { setExists(true); return; }   // already registered: no code, the message under the number says what to do
    if (r.verification === "SENT") { setCode(""); setResendAt(Date.now() + r.resendAfter * 1000); setTick(Date.now()); go(3); }
    else await create.run();
  });
  const resend = useAction(async () => {
    const r = await api<{ verification: string; resendAfter: number }>("onboarding/phone/send", { body: { phone: owner.phone.trim() } });
    setCode(""); setResendAt(Date.now() + (r.resendAfter || 45) * 1000); setTick(Date.now());
  });
  useEffect(() => { if (step !== 3) return; const id = setInterval(() => setTick(Date.now()), 1000); return () => clearInterval(id); }, [step]);
  const wait = Math.max(0, Math.ceil((resendAt - tick) / 1000));
  // «Paste code»: reads the 4 digits the person copied from WhatsApp (only where the browser allows reading the clipboard)
  const [pasteMsg, setPasteMsg] = useState("");
  const canPaste = typeof navigator !== "undefined" && !!navigator.clipboard?.readText;
  const pasteCode = async () => {
    setPasteMsg("");
    try {
      const m = latinDigits(await navigator.clipboard.readText()).match(new RegExp(`\\d{${codeLen}}`));
      if (!m) { setPasteMsg(t("reg2.pasteEmpty")); return; }
      setCode(m[0]);
      if (!create.loading) void create.run(m[0]);
    } catch { setPasteMsg(t("reg2.pasteEmpty")); }
  };
  /**
   * What went wrong, in the page language and next to the input it belongs to. The server's own sentences are English, so none of them is shown: every code and field maps to a
   * message of ours; anything unknown becomes a plain «something went wrong» (never raw English or a technical word).
   */
  type Problems = { phone?: string; password?: string; slug?: string; form?: string };
  const problems = (e: unknown): Problems => {
    if (!e) return {};
    if (!(e instanceof ApiError)) return { form: typeof navigator !== "undefined" && !navigator.onLine ? t("reg2.err.offline") : t("reg2.err.generic") };
    const byCode: Record<string, Problems> = {
      SLUG_TAKEN: { slug: t("register.taken") },
      ACCOUNT_EXISTS: { password: t("reg2.err.passwordMismatch") },
      CODE_REQUIRED: { phone: t("reg2.err.codeRequired") },
      OTP_NOT_AVAILABLE: { phone: t("reg2.err.notAvailable") },
      TOO_MANY_ATTEMPTS: { phone: t("reg2.codeLocked") },
      RESEND_TOO_SOON: { phone: t("reg2.resendWait") },
    };
    if (byCode[e.code]) return byCode[e.code];
    if (e.code === "VALIDATION_ERROR" || e.status === 400) {
      const out: Problems = {};
      for (const k of Object.keys(e.fields ?? {})) {
        if (k === "phone" || k === "ownerPhone") out.phone = t("register.phoneInvalid");
        else if (k === "password") out.password = t("reg2.err.password");
        else if (k === "slug") out.slug = t("register.invalidSlug");
        else if (k === "name" || k === "ownerFirstName") out.form = t("reg2.err.name");
        else out.form = t("reg2.err.generic");
      }
      return Object.keys(out).length ? out : { form: t("reg2.err.generic") };
    }
    if (e.status === 429) return { form: t("reg2.err.tooMany") };
    return { form: t("reg2.err.generic") };
  };
  const p2 = problems(send.error ?? create.error);
  /** A friendly message in the page language for the errors the code step can get. */
  const codeProblem = (e: unknown) => (e instanceof ApiError ? ({ INVALID_CODE: t("reg2.codeWrong"), CODE_REQUIRED: t("reg2.codeWrong"), TOO_MANY_ATTEMPTS: t("reg2.codeLocked"), RESEND_TOO_SOON: t("reg2.resendWait") } as Record<string, string>)[e.code] : undefined);

  const next = "/dashboard/start";   // every kind of business lands on «ابدأ موقعك»
  const openDashboard = async () => {
    if (!done) return;
    setOpening(true);
    try {
      const r = await api<{ ticket: string }>("auth/handoff", { body: { tenantId: done.tenantId } });
      window.location.assign(`${siteUrl(done.host)}/api/sso?ticket=${encodeURIComponent(r.ticket)}&next=${encodeURIComponent(next)}`);
    } catch {
      window.location.assign(`${siteUrl(done.host)}/dashboard/login?phone=${encodeURIComponent(owner.phone)}&next=${encodeURIComponent(next)}`);   // fall back to the normal login
    }
  };

  // As soon as the secure address answers, go straight in: nobody has to find and press a button.
  const autoOpened = useRef(false);
  useEffect(() => {
    if (done && ready && !autoOpened.current) { autoOpened.current = true; const id = setTimeout(() => void openDashboard(), 900); return () => clearTimeout(id); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done, ready]);

  useEffect(() => { if (create.error) trackStep("/register/~error"); }, [create.error]);
  useEffect(() => { if (type) trackStep(`/register/~form-${type.toLowerCase()}`); }, [type]);
  const touched = useRef(false);
  const onStart = () => { if (!touched.current) { touched.current = true; trackStep("/register/~typing"); } };

  const th = type ? THEME[type] : THEME.STORE;
  const step1ok = name.trim().length >= 2 && (cats.length === 0 || categoriesValid(cats, otherCat)) && avail === "ok";
  const step2ok = validMobile(owner.phone) && owner.password.length >= 8;
  const score = pwScore(owner.password);
  const slide = {
    initial: (d: number) => (reduce ? { opacity: 0 } : { opacity: 0, x: d * (locale === "ar" ? -40 : 40) }),
    animate: { opacity: 1, x: 0, transition: { duration: 0.4, ease: [0.2, 0.8, 0.2, 1] as const } },
    exit: (d: number) => (reduce ? { opacity: 0 } : { opacity: 0, x: d * (locale === "ar" ? 40 : -40), transition: { duration: 0.2 } }),
  };

  const topBar = (
    <div className="flex items-center justify-between gap-3 px-5 py-4 sm:px-8">
      <Link href={type === "CLINIC" ? "/tabib" : type === "LAWYER" ? "/mohami" : type === "SERVICE" ? "/services" : "/"} className="flex items-center gap-2"><LogoMark className="h-8 w-8" /><span className="font-display font-bold"><BrandName fallback={t("brand.name")} /></span></Link>
      <div className="flex items-center gap-1 text-sm">
        <a href={`/api/lang?l=${locale === "ar" ? "en" : "ar"}`} className="rounded-full px-3 py-1.5 font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900">{locale === "ar" ? "EN" : "عربي"}</a>
        {!done && <Link href="/login" className="rounded-full px-3 py-1.5 font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900">{t("nav.login")}</Link>}
      </div>
    </div>
  );

  // ---------- choose the kind of business ----------
  if (!type) {
    const opts: [Type, string, string, IconName][] = [["STORE", "type.store", "register.storeDesc", "bag"], ["CLINIC", "type.clinic", "register.clinicDesc", "stethoscope"], ["LAWYER", "type.lawyer", "register.lawyerDesc", "scale"], ["SERVICE", "type.service", "register.serviceDesc", "calendar"]];
    return (
      <div className="min-h-dvh bg-[#f6f6f3]">
        {topBar}
        <div className="mx-auto max-w-3xl px-5 pb-16 pt-10 sm:pt-16">
          <motion.h1 initial={reduce ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="text-center font-display text-3xl font-bold tracking-tight sm:text-4xl">{t("reg2.chooseTitle")}</motion.h1>
          <p className="mt-3 text-center text-slate-500">{t("reg2.chooseSub")}</p>
          <div className="mt-10 grid gap-4 sm:grid-cols-3">
            {opts.map(([v, title, desc, icon], i) => (
              <motion.button key={v} initial={reduce ? false : { opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0, transition: { delay: 0.08 * i } }} whileHover={reduce ? undefined : { y: -4 }}
                onClick={() => setType(v)} className="group rounded-3xl border border-black/[.07] bg-white p-6 text-start shadow-[0_1px_0_rgba(0,0,0,.03)] transition hover:shadow-[0_30px_60px_-30px_rgba(0,0,0,.3)]">
                <span className="mb-5 grid h-12 w-12 place-items-center rounded-2xl text-white" style={{ background: THEME[v].accent }}><Icon name={icon} className="h-6 w-6" /></span>
                <p className="font-display text-lg font-bold">{t(title)}</p>
                <p className="mt-1 text-sm leading-relaxed text-slate-500">{t(desc)}</p>
                <p className="mt-4 inline-flex rounded-lg px-2.5 py-1 text-xs font-bold" style={{ background: `color-mix(in srgb, ${THEME[v].accent} 12%, transparent)`, color: THEME[v].accent }}>{t(v === "STORE" ? "reg2.priceStore" : "reg2.priceHosting")}</p>
                <span className="mt-5 inline-flex items-center gap-1 text-sm font-semibold" style={{ color: THEME[v].accent }}>{t("reg2.next")}<Icon name="arrow" className="h-4 w-4 flip-rtl transition group-hover:translate-x-1 rtl:group-hover:-translate-x-1" /></span>
              </motion.button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const host = `${slug}.${rootDomain}`;
  const gets = type === "SERVICE" ? ["reg2.getService1", "reg2.getService2", "reg2.getService3", "reg2.getService4"] : type === "STORE" ? ["reg2.getStore1", "reg2.getStore2", "reg2.getStore3", "reg2.getStore4"] : type === "CLINIC" ? ["reg2.getClinic1", "reg2.getClinic2", "reg2.getClinic3", "reg2.getHosting4"] : ["reg2.getLawyer1", "reg2.getLawyer2", "reg2.getLawyer3", "reg2.getHosting4"];
  const bill = type === "STORE" || type === "SERVICE" ? ["reg2.billStore1", "reg2.billStore2", "reg2.billStore3", "reg2.billStore4"] : ["reg2.billHosting1", "reg2.billHosting2", "reg2.billHosting3"];

  return (
    <div className="grid min-h-dvh grid-cols-[minmax(0,1fr)] overflow-x-clip lg:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)]">
      {/* ---------- form side ---------- */}
      <div className="flex min-h-dvh flex-col bg-[#fbfbf9]">
        {topBar}
        <div className="flex flex-1 items-start justify-center px-5 pb-12 pt-4 sm:items-center sm:px-8">
          <div className="w-full max-w-md">
            {!done && (
              <div className="mb-8">
                <div className="mb-3 flex items-center justify-between text-xs font-semibold text-slate-500">
                  <span>{t("reg2.step", { n: step, total: verifyOn ? 3 : 2 })}</span>
                  {step === 1 && !initialType && <button type="button" onClick={() => { setType(null); setCats([]); setOtherCat(""); }} className="hover:text-slate-900">{t("reg2.back")}</button>}
                </div>
                <div className="flex gap-1.5">{(verifyOn ? [1, 2, 3] : [1, 2]).map((s) => <span key={s} className="h-1 flex-1 overflow-hidden rounded-full bg-black/[.06]"><motion.span className="block h-full origin-left rounded-full rtl:origin-right" style={{ background: th.accent }} initial={false} animate={{ scaleX: step >= s ? 1 : 0 }} transition={{ duration: 0.5, ease: [0.2, 0.8, 0.2, 1] }} /></span>)}</div>
              </div>
            )}
            <AnimatePresence mode="wait" custom={dirn} initial={false}>
              {done ? (
                <motion.div key="act" custom={1} variants={slide} initial="initial" animate="animate" exit="exit">
                  <Activation t={t} type={type} ready={ready} opening={opening} accent={th.accent} host={done.host} onOpen={() => void openDashboard()} siteHref={siteUrl(done.host)} />
                </motion.div>
              ) : step === 1 ? (
                <motion.form noValidate key="s1" custom={dirn} variants={slide} initial="initial" animate="animate" exit="exit" onFocus={onStart}
                  onSubmit={(e) => { e.preventDefault(); if (fe.check({ name: name.trim().length < 2 && t("reg2.err.name"), cats: !categoriesValid(cats, otherCat) && t("reg2.err.cats"), slug: avail !== "ok" && (avail === "taken" ? t("register.taken") : avail === "checking" || avail === "idle" ? t("register.checking") : t("register.invalidSlug")) })) go(2); }}>
                  <h1 className="font-display text-3xl font-bold tracking-tight">{type === "SERVICE" ? t("reg2.s1Service") : type === "STORE" ? t("reg2.s1Store") : type === "LAWYER" ? t("reg2.s1Lawyer") : t("reg2.s1Clinic")}</h1>
                  <p className="mt-2 text-slate-500">{t("reg2.s1Hint")}</p>
                  <div data-field="name" className={`mt-6 scroll-mt-24 ${fe.err("name") ? "field-error" : ""}`}>
                  <div className={`rounded-2xl ring-4 ring-transparent transition ${th.ring}`}>
                    <Input value={name} onChange={(e) => { setName(e.target.value); fe.clear("name"); }} maxLength={200} autoComplete="organization" autoFocus className="!h-14 !rounded-2xl !text-lg" aria-label={type === "SERVICE" ? t("register.serviceName") : type === "STORE" ? t("register.storeName") : type === "LAWYER" ? t("register.lawyerName") : t("register.clinicName")} />
                  </div>
                  {fe.err("name") ? <p role="alert" className="mt-1.5 text-xs font-semibold text-amber-700">{fe.err("name")}</p> : null}
                  </div>
                  <div data-field="slug" className={`mt-6 scroll-mt-24 ${fe.err("slug") ? "rounded-2xl bg-amber-50 p-3 ring-2 ring-amber-400" : ""}`}>
                    <label htmlFor="reg-slug" className="text-sm font-semibold">{t("reg2.yourAddress")}</label>
                    <p className="mt-0.5 text-xs text-slate-500">{t("register.addressHint")}</p>
                    <div dir="ltr" className="mt-2">
                      {/* always editable, pre-filled with the suggested address */}
                      <div className={`flex items-center overflow-hidden rounded-xl border bg-white transition focus-within:ring-4 ${avail === "taken" || avail === "invalid" ? "border-red-300 focus-within:ring-red-100" : "border-black/10 focus-within:border-black/30 focus-within:ring-black/5"}`}>
                        <input id="reg-slug" value={slug} onChange={(e) => { fe.clear("slug"); setManualSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "")); }} maxLength={40}
                          autoCapitalize="none" autoCorrect="off" spellCheck={false} suppressHydrationWarning className="h-12 min-w-0 flex-1 bg-transparent ps-3.5 font-mono text-sm text-slate-800 outline-none" />
                        <span className="shrink-0 whitespace-nowrap border-s border-black/[.06] bg-slate-50 px-3 py-3.5 font-mono text-sm text-slate-500">.{rootDomain}</span>
                      </div>
                      <p className={`mt-1.5 text-xs ${avail === "ok" ? "text-emerald-600" : avail === "checking" || avail === "idle" ? "text-slate-500" : "text-red-600"}`}>
                        {fe.err("slug") ? fe.err("slug") : p2.slug ? p2.slug : avail === "checking" ? t("register.checking") : avail === "ok" ? `✓ ${t("register.available")}` : avail === "taken" ? t("register.taken") : avail === "invalid" ? t("register.invalidSlug") : " "}
                      </p>
                    </div>
                                      <p className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600">🌐 {t("reg2.ownDomainNote")}</p>
                  </div>
                  <div data-field="cats" className={`mt-8 scroll-mt-24 ${fe.err("cats") ? "field-error" : ""}`}>
                    <p className="font-semibold">{type === "SERVICE" ? t("reg2.whatService") : type === "STORE" ? t("reg2.whatSell") : type === "LAWYER" ? t("reg2.whatPractice") : t("reg2.whatSpecialty")}</p>
                    <p className="mb-3 mt-1 text-sm text-slate-500">{type === "STORE" || type === "SERVICE" ? t("reg2.whatHint") : t("reg2.whatHintPro")}</p>
                    {catOptions.data ? <CategoryPicker key={type} options={catOptions.data} value={cats} onChange={setCats} other={otherCat} onOther={setOtherCat} /> : <div className="skeleton h-40 rounded-xl" />}
                    {fe.err("cats") ? <p role="alert" className="mt-1.5 text-xs font-semibold text-amber-700">{fe.err("cats")}</p> : null}
                  </div>
                  <button type="submit" className={`mt-8 flex h-13 w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-base font-bold transition active:scale-[.98] ${th.btn}`}>
                    {t("reg2.next")}<Icon name="arrow" className="h-5 w-5 flip-rtl" />
                  </button>
                </motion.form>
              ) : step === 2 ? (
                <motion.form noValidate key="s2" custom={dirn} variants={slide} initial="initial" animate="animate" exit="exit" className="space-y-5"
                  onSubmit={(e) => {
                    e.preventDefault(); setTried(true);
                    const ok = fe.check({
                      phone: !validMobile(owner.phone) && t("register.phoneInvalid"),
                      password: owner.password.length < 8 && t("login.passwordRule"),
                    });
                    if (ok) { trackStep("/register/~submit"); if (verifyOn) void send.run(); else void create.run(); }
                  }}>
                  <div>
                    <h1 className="font-display text-3xl font-bold tracking-tight">{t("reg2.s2")}</h1>
                    <p className="mt-2 text-slate-500">{t("reg2.s2Hint")}</p>
                  </div>
                  <Field name="phone" label={t("reg2.whatsapp")} hint={verifyOn ? t("reg2.whatsappHint") : t("register.phoneHint")} error={fe.err("phone") ?? (exists ? t("reg2.err.phoneExists") : p2.phone)}>
                    <CountryPhone onValue={(phone) => { setExists(false); fe.clear("phone"); setOwner((o) => ({ ...o, phone })); }} />
                  </Field>
                  {exists ? <a href="/login" className="inline-flex min-h-11 items-center rounded-full bg-slate-900 px-5 text-sm font-bold text-white">{t("reg2.err.signIn")}</a> : null}
                  {verifyOn ? (
                    <div className="flex items-start gap-3 rounded-2xl bg-emerald-50 p-3.5 ring-1 ring-emerald-300">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-emerald-500 text-white"><Icon name="chat" className="h-5 w-5" /></span>
                      <div className="min-w-0"><p className="text-sm font-bold text-emerald-900">{t("reg2.waNote")}</p><p className="mt-0.5 text-xs text-emerald-800">{t("reg2.waNoteSub")}</p></div>
                    </div>
                  ) : null}
                  <Field name="password" label={t("login.password")} hint={t("login.passwordRule")} error={fe.err("password") ?? p2.password}>
                    <div className="relative">
                      <Input type={showPw ? "text" : "password"} value={owner.password} onChange={(e) => { setOwner({ ...owner, password: e.target.value }); fe.clear("password"); }} autoComplete="new-password" className="pe-16" />
                      <button type="button" onClick={() => setShowPw(!showPw)} className="absolute end-3 top-1/2 -translate-y-1/2 text-xs font-semibold" style={{ color: th.accent }}>{showPw ? t("register.hidePw") : t("register.showPw")}</button>
                    </div>
                    {owner.password && (
                      <div className="mt-2 flex items-center gap-2">
                        <div className="flex flex-1 gap-1">{[0, 1, 2].map((i) => <span key={i} className="h-1 flex-1 rounded-full transition-colors duration-300" style={{ background: i <= score && owner.password.length >= 8 ? (score === 2 ? "#16a34a" : "#f59e0b") : i === 0 && owner.password.length < 8 ? "#ef4444" : "rgba(0,0,0,.08)" }} />)}</div>
                        <span className="text-xs font-semibold text-slate-500">{owner.password.length < 8 ? t("reg2.pwWeak") : score === 2 ? t("reg2.pwStrong") : t("reg2.pwOk")}</span>
                      </div>
                    )}
                  </Field>
                  <div className="rounded-2xl border border-black/[.07] bg-white p-4">
                    <p className="flex items-center gap-2 text-sm font-bold"><Icon name="wallet" className="h-4 w-4" style={{ color: th.accent }} />{t("reg2.billTitle")}</p>
                    <ul className="mt-2.5 space-y-1.5">
                      {bill.map((k) => <li key={k} className="flex items-start gap-2 text-[13px] leading-relaxed text-slate-600"><Icon name="check" className="mt-0.5 h-3.5 w-3.5 shrink-0" style={{ color: th.accent }} />{t(k)}</li>)}
                    </ul>
                  </div>
                  {p2.form ? <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-3 text-sm font-medium text-red-700 ring-1 ring-red-200">{p2.form}</p> : null}
                  <div className="flex gap-2">
                    <button type="button" onClick={() => go(1)} className="h-13 rounded-2xl border border-black/10 bg-white px-5 font-semibold text-slate-700 transition hover:bg-slate-50">{t("reg2.back")}</button>
                    <button type="submit" disabled={create.loading || send.loading} className={`flex h-13 flex-1 items-center justify-center gap-2 rounded-2xl py-3.5 text-base font-bold transition active:scale-[.98] disabled:opacity-60 ${th.btn}`}>
                      {create.loading || send.loading ? <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/40 border-t-white" /> : <Icon name={verifyOn ? "arrow" : "sparkles"} className={`h-5 w-5 ${verifyOn ? "flip-rtl" : ""}`} />}
                      {verifyOn ? t("reg2.next") : type === "SERVICE" ? t("reg2.createService") : type === "STORE" ? t("reg2.createStore") : type === "LAWYER" ? t("reg2.createLawyer") : t("reg2.createClinic")}
                    </button>
                  </div>
                  <p className="text-center text-xs text-slate-500">{t("register.reassure")} · <Link href="/privacy" className="underline">{t("reg2.terms")}</Link></p>
                </motion.form>
              ) : (
                <motion.form noValidate key="s3" custom={dirn} variants={slide} initial="initial" animate="animate" exit="exit" className="space-y-6"
                  onSubmit={(e) => { e.preventDefault(); if (create.loading) return; if (fe.check({ code: code.length !== codeLen && t("reg2.err.codeShort") })) void create.run(code); }}>
                  <div>
                    <h1 className="font-display text-3xl font-bold tracking-tight">{t("reg2.s3")}</h1>
                    <p className="mt-2 text-slate-500">{t("reg2.s3Hint")} <bdi dir="ltr" className="font-semibold text-slate-800">{owner.phone.trim()}</bdi></p>
                  </div>
                  <div className="space-y-3 rounded-2xl bg-emerald-50 p-4 ring-1 ring-emerald-300">
                    <div className="flex items-center gap-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-emerald-500 text-white"><Icon name="chat" className="h-5 w-5" /></span>
                      <p className="text-sm font-bold text-emerald-900">{t("reg2.waSent")}</p>
                    </div>
                    <p className="text-xs leading-relaxed text-emerald-900">{t("reg2.waCopyHint")}</p>
                    <div className="flex flex-wrap gap-2">
                      <a href="https://wa.me/" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-emerald-600 px-4 text-sm font-bold text-white transition hover:bg-emerald-700">{t("reg2.openWhatsApp")}</a>
                      {canPaste ? <button type="button" onClick={() => void pasteCode()} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-4 text-sm font-bold text-emerald-800 ring-1 ring-emerald-400 transition hover:bg-emerald-100">{t("reg2.pasteCode")}</button> : null}
                    </div>
                    {pasteMsg ? <p role="status" className="text-xs font-medium text-amber-800">{pasteMsg}</p> : null}
                  </div>
                  <div data-field="code" className={`scroll-mt-24 ${fe.err("code") ? "rounded-2xl bg-amber-50 p-2 ring-2 ring-amber-400" : ""}`}><OtpBoxes length={codeLen} value={create.error ? "" : code} onChange={(v) => { if (create.error) create.setError(null); setCode(v); }} onComplete={(c) => { if (!create.loading) void create.run(c); }} accent={th.accent} invalid={!!create.error} disabled={create.loading} autoFocus label={t("reg2.code")} />{fe.err("code") ? <p role="alert" className="mt-2 text-center text-xs font-semibold text-amber-700">{fe.err("code")}</p> : null}</div>
                  {create.error ? <p role="alert" className="text-center text-sm font-medium text-red-600">{codeProblem(create.error) ?? Object.values(problems(create.error))[0]}</p> : null}
                  {resend.error && !codeProblem(resend.error) ? <p role="alert" className="text-center text-sm font-medium text-red-600">{Object.values(problems(resend.error))[0]}</p> : null}
                  {resend.error && codeProblem(resend.error) ? <p role="alert" className="text-center text-sm font-medium text-red-600">{codeProblem(resend.error)}</p> : null}
                  <button type="submit" disabled={create.loading} className={`flex h-13 w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-base font-bold transition active:scale-[.98] disabled:opacity-60 ${th.btn}`}>
                    {create.loading ? <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/40 border-t-white" /> : <Icon name="sparkles" className="h-5 w-5" />}{t("reg2.confirm")}
                  </button>
                  <div className="flex items-center justify-between text-sm">
                    <button type="button" onClick={() => { create.setError(null); go(2); }} className="min-h-11 font-semibold text-slate-600 hover:text-slate-900">{t("reg2.changeNumber")}</button>
                    <button type="button" disabled={wait > 0 || resend.loading} onClick={() => { create.setError(null); void resend.run(); }} className="min-h-11 font-semibold disabled:text-slate-400" style={{ color: wait > 0 ? undefined : th.accent }}>{wait > 0 ? t("reg2.resendIn", { s: wait }) : t("reg2.resend")}</button>
                  </div>
                </motion.form>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* ---------- preview side (desktop) ---------- */}
      <aside className={`relative hidden overflow-hidden lg:flex lg:flex-col lg:justify-center ${th.pane}`}>
        <div className="pointer-events-none absolute inset-0" style={{ background: `radial-gradient(60% 50% at 70% 20%, ${th.accent}55, transparent 70%)` }} aria-hidden />
        <div className="relative mx-auto w-full max-w-md px-10 py-16">
          <p className="mb-4 text-xs font-bold uppercase tracking-widest opacity-60">{t("reg2.previewLabel")}</p>
          <Preview type={type} name={name.trim() || (type === "SERVICE" ? t("reg2.previewService") : type === "STORE" ? t("reg2.previewName") : type === "LAWYER" ? t("reg2.previewLawyer") : t("reg2.previewClinic"))} host={host} accent={th.accent} cats={cats} options={catOptions.data ?? []} locale={locale} />
          <p className="mb-4 mt-12 text-sm font-bold opacity-80">{t("reg2.getTitle")}</p>
          <ul className="space-y-3">
            {gets.map((g, i) => (
              <motion.li key={g} initial={reduce ? false : { opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0, transition: { delay: 0.2 + i * 0.08 } }} className="flex items-start gap-3 text-[15px] opacity-90">
                <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-white/15"><Icon name="check" className="h-3 w-3" /></span>{t(g)}
              </motion.li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}

/** The site they are creating, drawn live from what they type (name, address, categories). */
function Preview({ type, name, host, accent, cats, options, locale }: { type: Type; name: string; host: string; accent: string; cats: string[]; options: CategoryOption[]; locale: string }) {
  const labels = cats.map((c) => options.find((o) => o.code === c)).filter(Boolean).map((o) => (locale === "ar" ? o!.nameAr : o!.nameEn));
  return (
    <motion.div layout className="overflow-hidden rounded-2xl bg-white text-[#111] shadow-[0_40px_80px_-30px_rgba(0,0,0,.6)]">
      <div className="flex items-center gap-1.5 border-b border-black/5 bg-[#f6f6f3] px-3 py-2.5">
        {["#ff5f57", "#febc2e", "#28c840"].map((c) => <span key={c} className="h-2 w-2 rounded-full" style={{ background: c }} />)}
        <span dir="ltr" suppressHydrationWarning className="ms-2 flex-1 truncate rounded-md bg-white px-2 py-0.5 text-[11px] text-slate-500"><Icon name="lock" className="me-1 inline h-3 w-3 align-[-2px]" />{host}</span>
      </div>
      <div className="p-4">
        <div className="flex items-center justify-between">
          <motion.p key={name} initial={{ opacity: 0.4 }} animate={{ opacity: 1 }} className="truncate font-display text-lg font-bold">{name}</motion.p>
          <span className="grid h-7 w-7 place-items-center rounded-full text-white" style={{ background: accent }}><Icon name={THEME[type].icon} className="h-3.5 w-3.5" /></span>
        </div>
        <div className="mt-2 flex min-h-6 flex-wrap gap-1">
          <AnimatePresence>{labels.slice(0, 4).map((l) => <motion.span key={l} initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} className="rounded-full bg-black/[.05] px-2 py-0.5 text-[10px] font-semibold">{l}</motion.span>)}</AnimatePresence>
        </div>
        {type === "STORE" ? (
          <div className="mt-3 grid grid-cols-3 gap-2">
            {["85624674", "b865ad31", "495912d5"].map((im) => (
              <div key={im} className="overflow-hidden rounded-lg bg-[#f1f2f4]"><img src={`/demo-colors/${im}.png`} alt="" className="aspect-square w-full object-contain p-1.5" /><div className="space-y-1 bg-white p-1.5"><span className="block h-1.5 w-4/5 rounded bg-black/10" /><span className="block h-1.5 w-2/5 rounded" style={{ background: `${accent}88` }} /></div></div>
            ))}
          </div>
        ) : (
          <div className="mt-3 space-y-2">
            <div className="h-20 rounded-xl" style={{ background: `linear-gradient(135deg, ${accent}22, ${accent}08)` }} />
            <div className="flex gap-2"><span className="h-8 flex-1 rounded-lg bg-black/[.05]" /><span className="flex h-8 items-center rounded-lg px-3 text-[11px] font-bold text-white" style={{ background: accent }}>{type === "CLINIC" ? (locale === "ar" ? "احجز" : "Book") : (locale === "ar" ? "تواصل" : "Contact")}</span></div>
          </div>
        )}
      </div>
    </motion.div>
  );
}

/** After "create": real milestones (account + site created by the call, address answering, sign-in) with a calm animation. */
function Activation({ t, type, ready, opening, accent, host, onOpen, siteHref }: { t: (k: string, v?: Record<string, string | number>) => string; type: Type; ready: boolean; opening: boolean; accent: string; host: string; onOpen: () => void; siteHref: string }) {
  const reduce = useReducedMotion();
  const steps = [t("reg2.act1"), type === "STORE" ? t("reg2.act2Store") : t("reg2.act2"), t("reg2.act3"), t("reg2.act4")];
  const doneCount = opening ? 4 : ready ? 3 : 2;
  return (
    <div className="text-center">
      <div className="relative mx-auto h-28 w-28">
        <motion.span className="absolute inset-0 rounded-full" style={{ background: `conic-gradient(${accent} ${doneCount * 25}%, rgba(0,0,0,.06) 0)` }} initial={false} animate={{ rotate: reduce ? 0 : 360 }} transition={{ duration: 8, repeat: Infinity, ease: "linear" }} />
        <span className="absolute inset-2 grid place-items-center rounded-full bg-[#fbfbf9]">
          <AnimatePresence mode="wait">
            {doneCount >= 3 ? <motion.span key="ok" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="grid h-14 w-14 place-items-center rounded-full text-white" style={{ background: accent }}><Icon name="check" className="h-7 w-7" /></motion.span>
              : <motion.span key="sp" exit={{ scale: 0.6, opacity: 0 }}><Icon name="sparkles" className="h-9 w-9" style={{ color: accent }} /></motion.span>}
          </AnimatePresence>
        </span>
      </div>
      <h1 className="mt-6 font-display text-2xl font-bold tracking-tight">{type === "STORE" ? t("reg2.actTitleStore") : t("reg2.actTitle")}</h1>
      <p className="mt-2 text-slate-500">{t("reg2.actBody")}</p>
      <ol className="mx-auto mt-8 max-w-xs space-y-3 text-start">
        {steps.map((s, i) => {
          const on = i < doneCount, busy = i === doneCount;
          return (
            <motion.li key={s} initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0, transition: { delay: i * 0.15 } }} className={`flex items-center gap-3 text-sm font-medium ${on ? "text-slate-900" : "text-slate-400"}`}>
              <span className="grid h-6 w-6 place-items-center rounded-full transition-colors duration-500" style={{ background: on ? accent : "rgba(0,0,0,.06)", color: on ? "#fff" : undefined }}>
                {on ? <Icon name="check" className="h-3.5 w-3.5" /> : busy ? <span className="h-3 w-3 animate-spin rounded-full border-2 border-black/15 border-t-black/60" /> : null}
              </span>{s}
            </motion.li>
          );
        })}
      </ol>
      <p dir="ltr" className="mx-auto mt-8 w-fit rounded-full border border-black/[.07] bg-white px-4 py-2 font-mono text-xs text-slate-600">{host}</p>
      <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
        <button type="button" onClick={onOpen} disabled={opening || !ready} className="rounded-2xl px-6 py-3 text-sm font-bold text-white transition active:scale-[.97] disabled:opacity-50" style={{ background: accent }}>{opening ? t("myplaces.opening") : !ready ? t("register.preparing") : t("register.openDashboard")}</button>
        {ready && <a href={siteHref} className="rounded-2xl border border-black/10 bg-white px-6 py-3 text-sm font-semibold">{t("register.viewSite")}</a>}
      </div>
    </div>
  );
}
