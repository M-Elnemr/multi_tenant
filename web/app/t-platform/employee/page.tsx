import type { Metadata } from "next";
import Link from "next/link";
import { getT } from "@/lib/i18n-server";
import { makeTr } from "@/lib/resume/strings";
import { ldJson, originOf } from "@/lib/resume/public";
import { AtsMock, HeroStage, LandingNav, PortfolioMock, ScoreRing, TemplateShowcase } from "./landing-client";

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await getT();
  const tr = makeTr(locale);
  return {
    title: { absolute: tr("lp.meta.title") }, description: tr("lp.meta.desc"), alternates: { canonical: "/employee" }, robots: { index: true, follow: true },
    openGraph: { title: tr("lp.meta.title"), description: tr("lp.meta.desc"), url: "/employee", siteName: "Elmanassa Resume", locale: locale === "ar" ? "ar_EG" : "en_US", images: [{ url: "/employee/cv-modern-en.jpg", width: 992, height: 1403 }] },
    twitter: { card: "summary_large_image", title: tr("lp.meta.title"), description: tr("lp.meta.desc") },
  };
}

const CAPS = [1, 2, 3, 4, 5, 6] as const;
const ICON: Record<number, string> = { 1: "M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18", 2: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h6", 3: "M9 12l2 2 4-4M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6z", 4: "M4 5h16v14H4zM4 7l8 6 8-6", 5: "M11 4a7 7 0 1 0 4.2 12.6L20 21M8 11h6M11 8v6", 6: "M6 11V8a6 6 0 1 1 12 0v3M5 11h14v9H5z" };

export default async function Page() {
  const { locale } = await getT();
  const tr = makeTr(locale);
  const origin = await originOf();
  const faqs = [1, 2, 3, 4, 5, 6];
  const ld = [
    { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faqs.map((n) => ({ "@type": "Question", name: tr(`lp.faq.${n}.q`), acceptedAnswer: { "@type": "Answer", text: tr(`lp.faq.${n}.a`) } })) },
    { "@context": "https://schema.org", "@type": "WebApplication", name: "Elmanassa Resume", url: `${origin}/employee`, applicationCategory: "BusinessApplication", operatingSystem: "Any", description: tr("lp.meta.desc"), inLanguage: ["ar", "en"] },
  ];
  const ar = locale === "ar";
  return (
    <div className="ld">
      <LandingNav />
      <main>
        <section className="ld-hero">
          <div className="ld-wrap ld-hero-in">
            <div className="ld-hero-copy">
              <p className="ld-eyebrow"><span />{tr("lp.hero.eyebrow")}</p>
              <h1 className="ld-h1"><span>{tr("lp.hero.h1a")}</span> <em>{tr("lp.hero.h1b")}</em> <span>{tr("lp.hero.h1c")}</span></h1>
              <p className="ld-lead">{tr("lp.hero.sub")}</p>
              <div className="ld-cta"><Link className="rs-btn rs-btn-ember" href="/employee/register">{tr("lp.hero.cta")} <span aria-hidden="true">{ar ? "←" : "→"}</span></Link><a className="rs-btn rs-btn-ghost" href="#templates">{tr("lp.hero.cta2")}</a></div>
              <p className="ld-note">{tr("lp.hero.note")}</p>
            </div>
            <HeroStage />
          </div>
        </section>

        <section aria-label="Highlights" className="ld-stats">
          <ul className="ld-wrap">{[1, 2, 3, 4].map((n) => <li key={n}>{tr(`lp.stat.${n}`)}</li>)}</ul>
        </section>

        <section id="features" className="ld-sec">
          <div className="ld-wrap">
            <p className="ld-eyebrow"><span />{tr("lp.cap.eyebrow")}</p>
            <h2 className="ld-h2">{tr("lp.cap.h2")}</h2><p className="ld-lead">{tr("lp.cap.sub")}</p>
            <ul className="ld-caps">
              {CAPS.map((n) => (
                <li key={n} className="ld-cap"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICON[n]} /></svg><h3>{tr(`lp.cap.${n}.t`)}</h3><p>{tr(`lp.cap.${n}.d`)}</p></li>
              ))}
            </ul>
          </div>
        </section>

        <section className="ld-sec ld-dark">
          <div className="ld-wrap ld-two">
            <div>
              <p className="ld-eyebrow"><span />{tr("lp.web.eyebrow")}</p>
              <h2 className="ld-h2">{tr("lp.web.h2")}</h2><p className="ld-lead">{tr("lp.web.sub")}</p>
              <ul className="ld-ticks">{[1, 2, 3, 4].map((n) => <li key={n}>{tr(`lp.web.b${n}`)}</li>)}</ul>
            </div>
            <div className="ld-float"><PortfolioMock big /><span className="ld-sample">{tr("lp.hero.sample")}</span></div>
          </div>
        </section>

        <section className="ld-sec">
          <div className="ld-wrap ld-two ld-two-rev">
            <div className="ld-cvpair">
              <img src={`/employee/cv-executive-${ar ? "ar" : "en"}.jpg`} alt="" width={992} height={1403} loading="lazy" className="ld-cvback" />
              <img src={`/employee/cv-technical-${ar ? "ar" : "en"}.jpg`} alt="" width={992} height={1403} loading="lazy" className="ld-cvfront" />
            </div>
            <div>
              <p className="ld-eyebrow"><span />{tr("lp.cv.eyebrow")}</p>
              <h2 className="ld-h2">{tr("lp.cv.h2")}</h2><p className="ld-lead">{tr("lp.cv.sub")}</p>
              <ul className="ld-ticks">{[1, 2, 3, 4].map((n) => <li key={n}>{tr(`lp.cv.b${n}`)}</li>)}</ul>
            </div>
          </div>
        </section>

        <section id="ats" className="ld-sec ld-tint">
          <div className="ld-wrap ld-two">
            <div>
              <p className="ld-eyebrow"><span />{tr("lp.ats.eyebrow")}</p>
              <h2 className="ld-h2">{tr("lp.ats.h2")}</h2><p className="ld-lead">{tr("lp.ats.sub")}</p>
              <ul className="ld-ticks">{[1, 2, 3, 4, 5].map((n) => <li key={n}>{tr(`lp.ats.r${n}`)}</li>)}</ul>
              <p className="ld-honest">{tr("lp.ats.honest")}</p>
            </div>
            <div className="ld-card-big"><AtsMock /></div>
          </div>
        </section>

        <section className="ld-sec">
          <div className="ld-wrap ld-two ld-two-rev">
            <div className="ld-letter" aria-hidden="true">
              <p className="ld-letter-h">{ar ? "السيدة دانا كول،" : "Dear Dana,"}</p>
              <p>{ar ? <>يسعدني التقدم لوظيفة <mark>مصممة رئيسية</mark> في Globex. قدت في Acme فريقًا من <mark>خمسة</mark> مصممين وخفضت زمن التحميل بنسبة <mark>38%</mark>…</> : <>I would like to apply for the <mark>Lead Designer</mark> role at Globex. At Acme I led a team of <mark>five</mark> designers and cut load time by <mark>38%</mark>…</>}</p>
              <div className="ld-letter-chips"><span className="ok">✓ {ar ? "الأرقام مطابقة لسيرتك" : "Numbers match your CV"}</span><span className="warn">! {ar ? "رقم غير موجود: 400" : "Not in your data: 400"}</span></div>
              <small>{tr("lp.hero.sample")}</small>
            </div>
            <div>
              <p className="ld-eyebrow"><span />{tr("lp.let.eyebrow")}</p>
              <h2 className="ld-h2">{tr("lp.let.h2")}</h2><p className="ld-lead">{tr("lp.let.sub")}</p>
              <ul className="ld-ticks">{[1, 2, 3, 4].map((n) => <li key={n}>{tr(`lp.let.b${n}`)}</li>)}</ul>
            </div>
          </div>
        </section>

        <section id="templates" className="ld-sec ld-dark">
          <div className="ld-wrap">
            <p className="ld-eyebrow"><span />{tr("lp.tpl.eyebrow")}</p>
            <h2 className="ld-h2">{tr("lp.tpl.h2")}</h2><p className="ld-lead">{tr("lp.tpl.sub")}</p>
            <TemplateShowcase />
          </div>
        </section>

        <section id="how" className="ld-sec">
          <div className="ld-wrap">
            <p className="ld-eyebrow"><span />{tr("lp.how.eyebrow")}</p>
            <h2 className="ld-h2">{tr("lp.how.h2")}</h2>
            <ol className="ld-steps">{[1, 2, 3, 4].map((n) => <li key={n}><b>{n}</b><h3>{tr(`lp.how.${n}.t`)}</h3><p>{tr(`lp.how.${n}.d`)}</p></li>)}</ol>
          </div>
        </section>

        <section className="ld-sec ld-tint">
          <div className="ld-wrap">
            <p className="ld-eyebrow"><span />{tr("lp.ben.eyebrow")}</p>
            <h2 className="ld-h2">{tr("lp.ben.h2")}</h2>
            <ul className="ld-bens">{[1, 2, 3, 4].map((n) => <li key={n}><h3>{tr(`lp.ben.${n}.t`)}</h3><p>{tr(`lp.ben.${n}.d`)}</p></li>)}</ul>
          </div>
        </section>

        <section id="pricing" className="ld-sec ld-dark">
          <div className="ld-wrap">
            <p className="ld-eyebrow"><span />{tr("lp.price.eyebrow")}</p>
            <h2 className="ld-h2">{tr("lp.price.h2")}</h2><p className="ld-lead">{tr("lp.price.sub")}</p>
            <div className="ld-price">
              <div className="ld-price-trial">
                <span className="ld-price-tag">{tr("lp.price.trialTitle")}</span>
                <b className="rs-display">{ar ? "١٤" : "14"}<small>{ar ? "يومًا" : "days"}</small></b>
                <p>{tr("lp.price.trialNote")}</p>
              </div>
              <div className="ld-price-main">
                <p className="ld-price-name">{tr("lp.price.planTitle")}</p>
                <p className="ld-price-amt"><b className="rs-display">{tr("lp.price.amount")}</b><span>{tr("lp.price.unit")}</span></p>
                <p className="ld-price-note">{tr("lp.price.plan.note")}</p>
                <ul className="ld-price-list">{[1, 2, 3, 4, 5, 6].map((n) => <li key={n}>{tr(`lp.price.f${n}`)}</li>)}</ul>
                <Link className="rs-btn rs-btn-ember" href="/employee/register">{tr("lp.price.cta")} <span aria-hidden="true">{ar ? "←" : "→"}</span></Link>
                <p className="ld-note">{tr("lp.price.after")}</p>
              </div>
            </div>
          </div>
        </section>

        <section id="faq" className="ld-sec">
          <div className="ld-wrap ld-faq">
            <div><p className="ld-eyebrow"><span />{tr("lp.faq.eyebrow")}</p><h2 className="ld-h2">{tr("lp.faq.h2")}</h2></div>
            <div>{faqs.map((n) => <details key={n}><summary>{tr(`lp.faq.${n}.q`)}</summary><p>{tr(`lp.faq.${n}.a`)}</p></details>)}</div>
          </div>
        </section>

        <section className="ld-cta-band">
          <div className="ld-wrap"><h2 className="ld-h2">{tr("lp.cta.h2")}</h2><p className="ld-lead">{tr("lp.cta.sub")}</p><Link className="rs-btn rs-btn-ember" href="/employee/register">{tr("lp.cta.btn")} <span aria-hidden="true">{ar ? "←" : "→"}</span></Link></div>
        </section>
      </main>
      <footer className="ld-foot">
        <div className="ld-wrap ld-foot-in">
          <div><b className="rs-display" style={{ fontSize: "1.4rem" }}>{tr("lp.brand")}</b><p>{tr("lp.foot.tag")}</p></div>
          <nav aria-label="Footer"><Link href="/employee/login">{tr("lp.login")}</Link><Link href="/employee/register">{tr("lp.start")}</Link><Link href="/privacy">{tr("lp.foot.privacy")}</Link><Link href="/">{tr("lp.foot.platform")}</Link></nav>
          <small>© {new Date().getFullYear()} Elmanassa. {tr("lp.foot.rights")}</small>
        </div>
      </footer>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(ld) }} />
    </div>
  );
}
