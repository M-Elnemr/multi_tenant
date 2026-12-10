import Link from "next/link";
import type { Metadata } from "next";
import { Icon } from "@/components/icons";
import { templateFontVars } from "@/components/shop/templates/fonts";
import { getT } from "@/lib/i18n-server";
import { currentHost } from "@/lib/backend";
import { DIR_ALL, dirBaseFor, dirHref, isLawyerSiteHost } from "@/lib/seo/directory";
import { BRAND_SOCIAL } from "@/lib/seo/brand-social";
import { SOLUTIONS } from "@/lib/seo/lawyer-solutions";
import { LawyerHostingPricing } from "../hosting-pricing";
import { Faq, Head, LandingFooter } from "../common";
import { Reveal, SplitWords } from "../kit";
import { LandingNav } from "../nav";
import { lawyerCopy } from "./copy";
import { Agenda, CaseTimeline, HeroCase, OfficeSite, WaPhone } from "./visuals";

export async function lawyerLandingMetadata(): Promise<Metadata> {
  const { locale } = await getT();
  const c = lawyerCopy(locale);
  const site = isLawyerSiteHost(await currentHost());   // on elmustashar.net the page is «المستشار» at the root
  const title = site ? c.brand.metaTitle : c.meta.title, description = site ? c.brand.metaDescription : c.meta.description;
  const canonical = site ? "/" : "/mohami", image = site ? "/brand/mustashar/og.png" : "/brand/og.png";
  return {
    title: { absolute: title },
    description,
    alternates: { canonical },
    icons: site ? { icon: [{ url: "/brand/mustashar/mark-192.png?v=3", sizes: "192x192", type: "image/png" }, { url: "/brand/mustashar/mark-64.png?v=3", sizes: "64x64", type: "image/png" }], shortcut: "/favicon.ico", apple: "/brand/mustashar/apple-icon.png?v=3" } : undefined,
    openGraph: { title, description, url: canonical, type: "website", siteName: site ? c.brand.name : undefined, images: [{ url: image, width: 1200, height: 630 }] },
    twitter: { card: "summary_large_image", title, description },
  };
}

/**
 * Lawyers & law firms landing page (elmanassa.shop/mohami). Its own identity: deep navy, brass and ivory, a classical serif (Amiri / Cormorant),
 * slow and stately motion. No AI (user decision for lawyers). Claims limited to real features (see copy.ts); prices are the LAWYER billing plans.
 */
export async function LawyerLanding() {
  const { t, locale } = await getT();
  const c = lawyerCopy(locale);
  const register = "/register?type=LAWYER";
  const host = await currentHost();
  const site = isLawyerSiteHost(host);
  const brand = site ? c.brand.name : t("brand.name");
  const logo = site ? "/brand/mustashar/mark-192.png" : undefined;
  const directory = dirHref(DIR_ALL, undefined, dirBaseFor(host));
  const fmt = (n: number) => n.toLocaleString(locale === "ar" ? "ar-EG" : "en-US");
  const ld = [
    // the site name Google shows and matches: «المستشار», «Elmustashar», «elmustashar.net» (WebSite + Organization with the same alternate names)
    ...(site ? [
      { "@context": "https://schema.org", "@type": "WebSite", "@id": `https://${host}/#website`, name: "المستشار", alternateName: ["Elmustashar", "El Mustashar", "elmustashar.net", "برنامج المستشار", "منصة المستشار", "نظام المستشار", "موقع المستشار", "تطبيق المستشار للمحامين", "المستشار للمحامين", "المستشار لإدارة مكاتب المحاماة", "المستشار لعمل موقع للمحامي", "دليل المستشار"], url: `https://${host}/`, inLanguage: "ar" },
      { "@context": "https://schema.org", "@type": "Organization", "@id": `https://${host}/#org`, name: "المستشار", alternateName: ["Elmustashar", "elmustashar.net", "برنامج المستشار", "منصة المستشار", "نظام المستشار"], url: `https://${host}/`, logo: `https://${host}/brand/mustashar/mark-512.png`, slogan: c.brand.tag, sameAs: BRAND_SOCIAL.length ? BRAND_SOCIAL : undefined },
    ] : []),
    { "@context": "https://schema.org", "@type": "SoftwareApplication", ...(site ? { alternateName: ["Elmustashar", "منصة المستشار", "نظام المستشار", "برنامج المستشار", "المستشار لإدارة مكاتب المحاماة", "نظام إدارة مكتب محاماة", "منصة لعمل موقع للمحامي"] } : {}), name: site ? (locale === "ar" ? "المستشار: منصة ونظام وبرنامج للمحامين" : c.brand.name) : `${t("brand.name")} · ${c.hero.eyebrow}`, applicationCategory: "BusinessApplication", applicationSubCategory: "Legal practice management", operatingSystem: "Web, Android, iOS", description: c.meta.description, offers: { "@type": "Offer", price: "250", priceCurrency: "EGP", description: c.pricing.title } },
    { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: c.faq.items.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) },
  ];
  return (
    <div className={`lp lp-law ${templateFontVars}`}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
      <LandingNav tone="lawyer" brand={brand} logo={logo} locale={locale} login={c.nav.login} cta={c.nav.cta} ctaHref={register}
        links={[{ href: "#features", label: c.nav.features }, { href: "#grow", label: c.grow.eyebrow }, { href: "#cases", label: c.nav.cases }, { href: "#website", label: c.nav.website }, { href: "#pricing", label: c.nav.pricing }, { href: "#faq", label: c.nav.faq }]}
        other={site ? { href: directory, label: c.brand.directory } : { href: "/", label: c.nav.others }} />

      {/* ---------------- hero (navy) ---------------- */}
      <section className="lp-law-navy relative isolate overflow-hidden pt-16">
        <div className="lp-law-lines" aria-hidden />
        <div className="mx-auto grid max-w-7xl items-center gap-16 px-4 pb-28 pt-12 sm:px-6 lg:min-h-[calc(100svh-4rem)] lg:grid-cols-[1.05fr_1fr]">
          <div className="text-center lg:text-start">
            <Reveal y={10}><h1 className="lp-eyebrow mx-auto w-fit border-y border-[#b08d57]/40 py-1.5 text-[#d9b97f] lg:mx-0"><Icon name="scale" className="h-4 w-4" />{site ? "منصة المستشار لعمل موقع للمحامي وإدارة مكتب المحاماة · Elmustashar" : c.hero.eyebrow}</h1></Reveal>
            <p className="lp-h1 lp-classic mt-8">
              <SplitWords text={c.hero.title1} className="block" />
              <SplitWords text={c.hero.title2} className="block" delay={0.18} />
              <SplitWords text={c.hero.title3} className="block text-[#d9b97f]" delay={0.36} />
            </p>
            <Reveal delay={0.5}><p className="lp-lead mx-auto mt-7 lg:mx-0">{c.hero.sub}</p></Reveal>
            <Reveal delay={0.65}>
              <div className="mt-9 flex flex-wrap justify-center gap-3 lg:justify-start">
                <Link href={register} className="lp-cta lp-cta-lg">{c.hero.cta}<Icon name="arrow" className="h-5 w-5 flip-rtl" /></Link>
                <a href="#features" className="lp-cta-ghost lp-cta-lg">{c.hero.cta2}</a>
              </div>
              <ul className="mt-7 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-[#f5efe0]/60 lg:justify-start">
                {c.hero.trust.map((x) => <li key={x} className="flex items-center gap-1.5"><Icon name="check" className="h-4 w-4 text-[#d9b97f]" />{x}</li>)}
              </ul>
            </Reveal>
          </div>
          <HeroCase h={c.hero} />
        </div>
      </section>

      {/* ---------------- real screens: the dashboard and a website ---------------- */}
      <section id="screens" className="lp-section bg-[#efe8d8]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <Reveal><Head eyebrow={c.shots.eyebrow} title={c.shots.title} sub={c.shots.sub} center /></Reveal>
          <div className="mt-14 grid gap-8 lg:grid-cols-2">
            {[
              { src: "/landing/mustashar-dashboard.jpg", w: 1600, h: 1000, alt: c.shots.dashboardAlt, label: c.shots.dashboard },
              { src: "/theme-previews/lawyer/ln-monument.jpg", w: 900, h: 562, alt: c.shots.siteAlt, label: c.shots.site },
            ].map((s, i) => (
              <Reveal key={s.src} delay={i * 0.12}>
                <figure>
                  <div className="overflow-hidden rounded-2xl border border-[#14213d]/15 bg-white shadow-[0_30px_60px_-30px_rgba(20,33,61,.45)]">
                    <div dir="ltr" className="flex items-center gap-1.5 border-b border-[#14213d]/10 bg-[#f6f2e9] px-4 py-2.5" aria-hidden>
                      <span className="h-2.5 w-2.5 rounded-full bg-[#14213d]/15" /><span className="h-2.5 w-2.5 rounded-full bg-[#14213d]/15" /><span className="h-2.5 w-2.5 rounded-full bg-[#14213d]/15" />
                    </div>
                    {/* eslint-disable-next-line @next/next/no-img-element -- static screenshot, shown as is */}
                    <img src={s.src} alt={s.alt} width={s.w} height={s.h} loading="lazy" decoding="async" className="block aspect-[16/10] h-auto w-full object-cover object-top" />
                  </div>
                  <figcaption className="lp-classic mt-4 text-center text-lg font-semibold text-[#14213d]">{s.label}</figcaption>
                </figure>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ---------------- features (ivory) ---------------- */}
      <section id="features" className="lp-section">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <Reveal><Head eyebrow={c.features.eyebrow} title={c.features.title} center /></Reveal>
          <div className="mt-16 grid border-t border-[#14213d]/15 sm:grid-cols-2 lg:grid-cols-3">
            {c.features.items.map((f, i) => (
              <Reveal key={f.title} delay={(i % 3) * 0.1} className="lp-law-cell">
                <span className="lp-classic text-sm font-semibold text-[#b08d57] tnum">{fmt(i + 1).padStart(2, locale === "ar" ? "٠" : "0")}</span>
                <Icon name={f.icon} className="mt-5 h-6 w-6 text-[#14213d]" />
                <p className="lp-classic mt-4 text-2xl font-semibold text-[#14213d]">{f.title}</p>
                <p className="mt-2 leading-relaxed text-[#14213d]/65">{f.body}</p>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ---------------- what's new (navy) ---------------- */}
      <section id="grow" className="lp-section lp-law-navy relative isolate overflow-hidden">
        <div className="lp-law-lines" aria-hidden />
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6">
          <Reveal><Head eyebrow={c.grow.eyebrow} title={c.grow.title} sub={c.grow.sub} center /></Reveal>
          <div className="mt-16 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {c.grow.items.map((g, i) => (
              <Reveal key={g.title} delay={(i % 3) * 0.12}>
                <div className="group h-full rounded-[22px] border border-[#d9b97f]/20 bg-white/[.04] p-7 transition duration-500 hover:-translate-y-1 hover:border-[#d9b97f]/60 hover:bg-white/[.07]">
                  <span className="grid h-12 w-12 place-items-center rounded-2xl bg-[#d9b97f] text-[#14213d] transition duration-500 group-hover:rotate-6 group-hover:scale-110"><Icon name={g.icon} className="h-6 w-6" /></span>
                  <p className="lp-classic mt-5 text-2xl font-semibold text-[#f5efe0]">{g.title}</p>
                  <p className="mt-2 leading-relaxed text-[#f5efe0]/65">{g.body}</p>
                </div>
              </Reveal>
            ))}
          </div>
          {site && <Reveal delay={0.2}><div className="mt-12 text-center"><Link href={directory} className="lp-cta-ghost lp-cta-lg">{c.brand.directory}<Icon name="arrow" className="h-5 w-5 flip-rtl" /></Link></div></Reveal>}
        </div>
      </section>

      {/* ---------------- free WhatsApp messages ---------------- */}
      <section id="whatsapp" className="lp-section">
        <div className="mx-auto grid max-w-7xl items-center gap-16 px-4 sm:px-6 lg:grid-cols-[0.95fr_1.05fr]">
          <Reveal>
            <Head eyebrow={c.wa.eyebrow} title={c.wa.title} sub={c.wa.sub} />
            <ul className="mt-8 grid gap-2 sm:grid-cols-2">
              {c.wa.items.map((m) => <li key={m.title} className="flex items-center gap-2 text-[15px] font-semibold text-[#14213d]"><Icon name="check" className="h-4 w-4 text-[#b08d57]" />{m.title}<span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">{c.wa.free}</span></li>)}
            </ul>
          </Reveal>
          <Reveal delay={0.1}><WaPhone items={c.wa.items} brand={brand} logo={logo} /></Reveal>
        </div>
      </section>

      {/* ---------------- cases ---------------- */}
      <section id="cases" className="lp-section bg-[#efe8d8]">
        <div className="mx-auto grid max-w-7xl items-center gap-16 px-4 sm:px-6 lg:grid-cols-[0.85fr_1.15fr]">
          <Reveal><Head eyebrow={c.cases.eyebrow} title={c.cases.title} sub={c.cases.sub} /></Reveal>
          <Reveal delay={0.1}><CaseTimeline c={c.cases} locale={locale} /></Reveal>
        </div>
      </section>

      {/* ---------------- agenda (navy) ---------------- */}
      <section className="lp-section lp-law-navy">
        <div className="mx-auto grid max-w-7xl items-center gap-16 px-4 sm:px-6 lg:grid-cols-[1.1fr_0.9fr]">
          <Reveal className="lg:order-2"><Head eyebrow={c.agenda.eyebrow} title={c.agenda.title} sub={c.agenda.sub} /></Reveal>
          <Reveal delay={0.1} className="lg:order-1"><div className="mx-auto max-w-lg"><Agenda a={c.agenda} /></div></Reveal>
        </div>
      </section>

      {/* ---------------- website ---------------- */}
      <section id="website" className="lp-section">
        <div className="mx-auto grid max-w-7xl items-center gap-16 px-4 sm:px-6 lg:grid-cols-[0.8fr_1.2fr]">
          <Reveal><Head eyebrow={c.website.eyebrow} title={c.website.title} sub={c.website.sub} /></Reveal>
          <Reveal delay={0.1} className="pt-12"><OfficeSite w={c.website} /></Reveal>
        </div>
      </section>

      {/* ---------------- clients ---------------- */}
      <section className="lp-section bg-[#efe8d8]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <Reveal><Head eyebrow={c.clients.eyebrow} title={c.clients.title} center /></Reveal>
          <div className="mt-14 grid gap-4 md:grid-cols-3">
            {c.clients.items.map((x, i) => (
              <Reveal key={x.title} delay={i * 0.1}>
                <div className="lp-ivory-card h-full p-7">
                  <span className="grid h-12 w-12 place-items-center rounded-full border border-[#b08d57]/50 text-[#8a6a3a]"><Icon name={x.icon} className="h-5 w-5" /></span>
                  <p className="lp-classic mt-5 text-2xl font-semibold text-[#14213d]">{x.title}</p>
                  <p className="mt-2 leading-relaxed text-[#14213d]/65">{x.body}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ---------------- how ---------------- */}
      <section className="lp-section lp-law-navy">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <Reveal><Head eyebrow={c.how.eyebrow} title={c.how.title} center /></Reveal>
          <ol className="mt-16 grid gap-10 md:grid-cols-4 md:gap-6">
            {c.how.steps.map((s, i) => (
              <Reveal as="li" key={s.title} delay={i * 0.12} className="border-t border-[#d9b97f]/30 pt-6">
                <span className="lp-classic text-5xl font-semibold text-[#d9b97f]">{fmt(i + 1)}</span>
                <p className="mt-4 text-lg font-bold text-[#f5efe0]">{s.title}</p>
                <p className="mt-2 leading-relaxed text-[#f5efe0]/65">{s.body}</p>
              </Reveal>
            ))}
          </ol>
        </div>
      </section>

      {/* ---------------- pricing + faq ---------------- */}
      <section id="pricing" className="lp-section">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <Reveal><Head eyebrow={c.pricing.eyebrow} title={c.pricing.title} sub={c.pricing.sub} center /></Reveal>
          <LawyerHostingPricing p={c.pricing} register={register} />
        </div>
      </section>
      <section id="faq" className="pb-28">
        <div className="mx-auto max-w-3xl px-4 sm:px-6">
          <Reveal><h2 className="lp-h2 lp-classic mb-8 text-center">{c.faq.title}</h2></Reveal>
          <Faq items={c.faq.items} className="divide-[#14213d]/12 border-y border-[#14213d]/12" />
        </div>
      </section>

      {/* ---------------- final ---------------- */}
      <section className="lp-law-navy relative isolate overflow-hidden py-28 text-center">
        <div className="lp-law-lines" aria-hidden />
        <div className="relative mx-auto max-w-3xl px-4">
          <Reveal><Icon name="scale" className="mx-auto h-10 w-10 text-[#d9b97f]" /></Reveal>
          <Reveal delay={0.05}><h2 className="lp-h1 lp-classic mt-6 text-[clamp(2.2rem,5vw,4rem)]">{c.final.title}</h2></Reveal>
          <Reveal delay={0.1}><p className="lp-lead mx-auto mt-5">{c.final.sub}</p></Reveal>
          <Reveal delay={0.2}>
            <div className="mt-10 flex flex-wrap justify-center gap-3">
              <Link href={register} className="lp-cta lp-cta-lg">{c.final.cta}<Icon name="arrow" className="h-5 w-5 flip-rtl" /></Link>
              <a href="#pricing" className="lp-cta-ghost lp-cta-lg">{c.final.cta2}</a>
            </div>
          </Reveal>
        </div>
      </section>

      {site && (
        <section className="bg-[#faf8f3] py-16" aria-labelledby="solutions-h">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 id="solutions-h" className="lp-classic text-center text-3xl font-semibold text-[#14213d]">منصة المستشار للمحامين: موقع ونظام وبرنامج في مكان واحد</h2>
            <p className="mx-auto mt-3 max-w-2xl text-center text-[#14213d]/70">عمل موقع للمحامي يظهر في جوجل، وإدارة القضايا والجلسات والأتعاب، وحجز الاستشارات، ومحادثات واتساب وماسنجر وإنستجرام، لمحامٍ فرد أو مكتب به عدة محامين.</p>
            <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {SOLUTIONS.map((s) => <li key={s.slug}><Link href={`/solutions/${s.slug}`} className="block h-full rounded-xl border border-[#14213d]/10 bg-white p-4 font-semibold text-[#14213d] transition hover:border-[#b08d57]/60 hover:shadow-md">{s.h1}<span className="mt-1 block text-xs font-normal text-[#14213d]/60">{s.eyebrow}</span></Link></li>)}
            </ul>
          </div>
        </section>
      )}
      <div className="lp-law-navy border-t border-[#d9b97f]/15">
        <LandingFooter brand={brand} logo={logo} tag={site ? c.brand.tag : c.footer.tag} copyright={brand}
          cols={[
            { title: c.footer.product, links: [{ href: "#features", label: c.nav.features }, { href: "#cases", label: c.nav.cases }, { href: "#pricing", label: c.nav.pricing }, { href: register, label: c.nav.cta }] },
            ...(site ? [{ title: "منصة المستشار", links: SOLUTIONS.slice(0, 6).map((s) => ({ href: `/solutions/${s.slug}`, label: s.h1 })) }] : []),
            { title: c.footer.company, links: [{ href: directory, label: c.brand.directory }, { href: `${dirBaseFor(host)}/articles`, label: locale === "ar" ? "مقالات قانونية" : "Legal articles" }, ...(site ? BRAND_SOCIAL.map((u) => ({ href: u, label: new URL(u).hostname.replace(/^www\./, "").split(".")[0].replace(/^./, (x) => x.toUpperCase()) })) : [{ href: "/", label: c.footer.shops }, { href: "/tabib", label: c.footer.clinics }]), { href: "/login", label: c.nav.login }, { href: "/privacy", label: c.footer.privacy }] },
          ]} />
      </div>
      <div className="lp-sticky-cta lp-sticky-law sm:hidden"><Link href={register} className="lp-cta w-full justify-center py-3.5">{c.hero.cta}<Icon name="arrow" className="h-4 w-4 flip-rtl" /></Link></div>
    </div>
  );
}
