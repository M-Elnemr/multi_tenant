"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import { useTr } from "@/lib/resume/use-tr";

const TPLS = ["executive", "modern", "ats", "technical", "creative"] as const;

/** Sticky navigation of the landing page: turns solid after the first scroll. */
export function LandingNav() {
  const { tr, locale } = useTr();
  const [solid, setSolid] = useState(false);
  useEffect(() => { const on = () => setSolid(window.scrollY > 24); on(); window.addEventListener("scroll", on, { passive: true }); return () => window.removeEventListener("scroll", on); }, []);
  return (
    <header className="ld-nav" data-solid={solid}>
      <div className="ld-wrap ld-nav-in">
        <Link href="/employee" className="rs-logo" style={{ color: "inherit" }}><span className="rs-logo-mark">R</span><span className="ld-brand">{tr("lp.brand")}</span></Link>
        <nav aria-label="Main" className="ld-nav-links">
          <a href="#features">{tr("lp.nav.features")}</a><a href="#templates">{tr("lp.nav.templates")}</a><a href="#ats">{tr("lp.nav.ats")}</a><a href="#how">{tr("lp.nav.how")}</a><a href="#pricing">{tr("lp.nav.pricing")}</a><a href="#faq">{tr("lp.nav.faq")}</a>
        </nav>
        <div className="ld-nav-end">
          <a className="ld-lang" href={`/api/lang?l=${locale === "ar" ? "en" : "ar"}`}>{tr("lp.langSwitch")}</a>
          <Link className="ld-login" href="/employee/login">{tr("lp.login")}</Link>
          <Link className="rs-btn rs-btn-ember rs-btn-sm" href="/employee/register">{tr("lp.start")}</Link>
        </div>
      </div>
    </header>
  );
}

/** The hero's interactive stage: switch between the website, the CV and the ATS report; the cards follow the pointer a little (still on touch and with reduced motion). */
export function HeroStage() {
  const { tr, locale } = useTr();
  const reduce = useReducedMotion();
  const [tab, setTab] = useState<"web" | "cv" | "ats">("web");
  const mx = useMotionValue(0), my = useMotionValue(0);
  const sx = useSpring(mx, { stiffness: 120, damping: 20 }), sy = useSpring(my, { stiffness: 120, damping: 20 });
  const rx = useTransform(sy, [-1, 1], [6, -6]), ry = useTransform(sx, [-1, 1], [-8, 8]);
  const box = useRef<HTMLDivElement>(null);
  const move = (e: React.PointerEvent) => { if (reduce || e.pointerType === "touch") return; const r = box.current!.getBoundingClientRect(); mx.set(((e.clientX - r.left) / r.width) * 2 - 1); my.set(((e.clientY - r.top) / r.height) * 2 - 1); };
  const leave = () => { mx.set(0); my.set(0); };
  const ar = locale === "ar";
  return (
    <div className="ld-stage" ref={box} onPointerMove={move} onPointerLeave={leave}>
      <div className="ld-stage-tabs" role="tablist">
        {([["web", ar ? "الموقع" : "Website"], ["cv", ar ? "السيرة" : "CV"], ["ats", "ATS"]] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      <motion.div className="ld-stage-card" style={reduce ? undefined : { rotateX: rx, rotateY: ry, transformPerspective: 1100 }} key={tab} initial={reduce ? false : { opacity: 0, y: 18, scale: .97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: .45, ease: [0.2, 0.8, 0.2, 1] }}>
        {tab === "web" && <PortfolioMock />}
        {tab === "cv" && <img src={`/employee/cv-modern-${ar ? "ar" : "en"}.jpg`} alt="" width={992} height={1403} className="ld-cvshot" />}
        {tab === "ats" && <AtsMock />}
      </motion.div>
      <span className="ld-sample">{tr("lp.hero.sample")}</span>
    </div>
  );
}

export function PortfolioMock({ big }: { big?: boolean }) {
  const { tr } = useTr();
  return (
    <div className={`ld-browser ${big ? "ld-browser-big" : ""}`} aria-hidden="true">
      <div className="ld-browser-bar"><i /><i /><i /><span dir="ltr">elmanassa.shop/employee/layla</span></div>
      <div className="ld-mock">
        <div className="ld-mock-hero">
          <div><small>{tr("lp.web.mockRole")}</small><h3>{tr("lp.web.mockName")}</h3><p>{tr("lp.web.mockIntro")}</p><div className="ld-mock-btns"><b>{tr("lp.web.mockView")}</b><u /></div></div>
          <div className="ld-mock-portrait"><span /></div>
        </div>
        <div className="ld-mock-cards"><div><i style={{ background: "linear-gradient(135deg,#d9481f,#f4a261)" }} /><b>{tr("lp.web.mockP1")}</b></div><div><i style={{ background: "linear-gradient(135deg,#0f6a63,#7bc4b8)" }} /><b>{tr("lp.web.mockP2")}</b></div><div><i style={{ background: "linear-gradient(135deg,#2f5bd3,#9db5f5)" }} /><b>{tr("lp.web.mockP3")}</b></div></div>
      </div>
    </div>
  );
}

export function AtsMock() {
  const { tr } = useTr();
  return (
    <div className="ld-atsmock" aria-hidden="true">
      <ScoreRing value={86} label={tr("lp.ats.demoScore")} />
      <ul>
        <li><i className="bad" />{tr("lp.ats.demoCrit")}<b>0</b></li>
        <li><i className="warn" />{tr("lp.ats.demoWarn")}<b>2</b></li>
        <li><i className="ok" />{tr("lp.ats.demoOk")}<b>17</b></li>
      </ul>
      <div className="ld-atsbars"><span style={{ width: "92%" }} /><span style={{ width: "74%" }} /><span style={{ width: "88%" }} /></div>
      <small>{tr("lp.ats.demoNote")}</small>
    </div>
  );
}

/** A score ring that counts up when it scrolls into view (the final number is in the HTML from the start). */
export function ScoreRing({ value, label }: { value: number; label: string }) {
  const [v, setV] = useState(value);
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  useEffect(() => {
    if (reduce || !ref.current) return;
    setV(0);
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const t0 = performance.now();
      const tick = (t: number) => { const k = Math.min(1, (t - t0) / 1100); setV(Math.round(value * (1 - Math.pow(1 - k, 3)))); if (k < 1) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    }, { threshold: .4 });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [value, reduce]);
  return <div ref={ref} className="ld-ring" style={{ "--p": v } as React.CSSProperties} role="img" aria-label={`${label} ${value}`}><b>{v}</b><small>{label}</small></div>;
}

/** Template showcase: five real CV pages drawn by the PDF engine, in both languages. */
export function TemplateShowcase() {
  const { tr, locale } = useTr();
  const [t, setT] = useState<(typeof TPLS)[number]>("modern");
  const [lang, setLang] = useState<"ar" | "en">(locale === "ar" ? "ar" : "en");
  return (
    <div className="ld-showcase">
      <div className="ld-show-side">
        <div className="rs-seg" role="group" aria-label={tr("cv.language")}>{(["ar", "en"] as const).map((l) => <button key={l} aria-pressed={lang === l} onClick={() => setLang(l)}>{tr(`c.lang.${l}`)}</button>)}</div>
        <div className="ld-show-list" role="tablist" aria-orientation="vertical">
          {TPLS.map((k) => (
            <button key={k} role="tab" aria-selected={t === k} onClick={() => setT(k)}><b>{tr(`tpl.${k}`)}</b><small>{tr(`tpl.${k}.d`)}</small></button>
          ))}
        </div>
        <small className="ld-note">{tr("lp.tpl.sample")}</small>
      </div>
      <div className="ld-show-page">
        {TPLS.map((k) => <img key={k + lang} src={`/employee/cv-${k}-${lang}.jpg`} alt={`${tr(`tpl.${k}`)} CV`} width={992} height={1403} loading="lazy" className={t === k ? "on" : ""} />)}
      </div>
    </div>
  );
}
