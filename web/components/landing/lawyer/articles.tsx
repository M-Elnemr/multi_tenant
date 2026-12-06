import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { templateFontVars } from "@/components/shop/templates/fonts";
import { backendJson, currentHost } from "@/lib/backend";
import { getT } from "@/lib/i18n-server";
import { ARTICLES, articleBySlug, type Article } from "@/lib/articles/lawyer-articles";
import { JsonLd } from "@/lib/seo/lawyer";
import { SOLUTIONS } from "@/lib/seo/lawyer-solutions";
import { DIR_ALL, areaShort, dirBaseFor, dirHref, isLawyerSiteHost, profileHref, type DirArea, type DirCatalog, type DirLawyer } from "@/lib/seo/directory";
import { LandingFooter } from "../common";
import { LandingNav } from "../nav";

/**
 * Legal-awareness articles on elmustashar.net (/articles, /articles/{slug}): general information written for the searches people really make
 * («كيف أرفع دعوى نفقة», «الشيك بدون رصيد»), each linked to its practice area in the directory and to the real lawyers who handle that kind of case.
 * Never advice: every article says to ask a lawyer about the reader's own case.
 */
export const ENV = async () => {
  const host = await currentHost();
  const site = isLawyerSiteHost(host);
  const base = dirBaseFor(host);
  const origin = `${/^(localhost|127\.)/.test(host) ? "http" : "https"}://${host}`;
  return { host, site, base, origin, articles: `${base}/articles`, brand: site ? "المستشار" : "المنصة", logo: site ? "/brand/mustashar/mark-192.png" : undefined };
};

export async function articlesIndexMetadata(): Promise<Metadata> {
  const e = await ENV();
  const title = `مقالات قانونية مبسطة | ${e.brand}`;
  const description = "مقالات توعوية مبسطة في القانون المصري: النفقة، الشيكات، العقارات، العمل، المواريث والعقود. معلومات عامة تساعدك قبل أن تستشير محاميًا.";
  return { title: { absolute: title }, description, alternates: { canonical: e.articles },
    openGraph: { title, description, url: e.articles, type: "website", images: [{ url: e.site ? "/brand/mustashar/og.png" : "/brand/og.png", width: 1200, height: 630 }] }, twitter: { card: "summary_large_image", title, description } };
}

export async function articleMetadata(slug: string): Promise<Metadata> {
  const a = articleBySlug(slug);
  if (!a) return { robots: { index: false } };
  const e = await ENV();
  const path = `${e.articles}/${a.slug}`;
  return { title: { absolute: `${a.title} | ${e.brand}` }, description: a.description, alternates: { canonical: path },
    openGraph: { title: a.title, description: a.description, url: path, type: "article", publishedTime: a.published, modifiedTime: a.updated, images: [{ url: e.site ? "/brand/mustashar/og.png" : "/brand/og.png", width: 1200, height: 630 }] },
    twitter: { card: "summary_large_image", title: a.title, description: a.description } };
}

export async function Frame({ children, ld }: { children: React.ReactNode; ld: object[] }) {
  const e = await ENV();
  const { t, locale } = await getT();
  const ar = locale === "ar";
  return (
    <div className={`lp lp-law ${templateFontVars}`}>
      <JsonLd data={ld} />
      <LandingNav tone="lawyer" brand={e.site ? "المستشار" : t("brand.name")} logo={e.logo} locale={locale} login={ar ? "دخول" : "Log in"} cta={ar ? "سجّل مكتبك مجانًا" : "List your office"} ctaHref="/register?type=LAWYER"
        links={[{ href: dirHref(DIR_ALL, undefined, e.base), label: "دليل المحامين" }, { href: e.articles, label: "مقالات" }]} other={{ href: e.base || "/", label: "للمحامين" }} />
      {children}
      <div className="lp-law-navy border-t border-[#d9b97f]/15">
        <LandingFooter brand={e.site ? "المستشار" : t("brand.name")} logo={e.logo} tag="دليل المحامين ومكاتب المحاماة في مصر." copyright={e.site ? "المستشار" : t("brand.name")}
          cols={[{ title: "المقالات", links: ARTICLES.slice(0, 5).map((a) => ({ href: `${e.articles}/${a.slug}`, label: a.title })) },
            { title: "الدليل", links: [{ href: dirHref(DIR_ALL, undefined, e.base), label: "كل المحامين" }, { href: e.articles, label: "كل المقالات" }] },
            { title: "برنامج المستشار", links: SOLUTIONS.slice(0, 5).map((x) => ({ href: `${e.base}/solutions/${x.slug}`, label: x.h1 })) }]} />
      </div>
    </div>
  );
}

export async function ArticlesIndex() {
  const e = await ENV();
  const catalog = await backendJson<DirCatalog>("/tenant/lawyers/catalog").catch(() => null);
  const areaName = (key: string) => { const a = catalog?.areas.find((x: DirArea) => x.key === key); return a ? a.nameAr : ""; };
  const ld = [
    { "@context": "https://schema.org", "@type": "CollectionPage", name: "مقالات قانونية مبسطة", url: `${e.origin}${e.articles}`, hasPart: ARTICLES.map((a) => ({ "@type": "Article", headline: a.title, url: `${e.origin}${e.articles}/${a.slug}` })) },
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: e.brand, item: `${e.origin}/` }, { "@type": "ListItem", position: 2, name: "مقالات", item: `${e.origin}${e.articles}` }] },
  ];
  return (
    <Frame ld={ld}>
      <section className="lp-law-navy relative isolate overflow-hidden pt-16">
        <div className="lp-law-lines" aria-hidden />
        <div className="relative mx-auto max-w-5xl px-4 pb-14 pt-12 text-center sm:px-6">
          <h1 className="lp-h1 lp-classic text-[clamp(2rem,5vw,3.4rem)]">مقالات قانونية مبسطة</h1>
          <p className="lp-lead mx-auto mt-4 max-w-2xl">معلومات توعوية عامة في القانون المصري بلغة واضحة، لتعرف حقوقك وخطواتك قبل أن تستشير محاميًا.</p>
        </div>
      </section>
      <section className="py-14">
        <ul className="mx-auto grid max-w-5xl gap-5 px-4 sm:grid-cols-2 sm:px-6">
          {ARTICLES.map((a) => (
            <li key={a.slug}>
              <Link href={`${e.articles}/${a.slug}`} className="block h-full rounded-2xl border border-[#14213d]/10 bg-white p-6 transition hover:border-[#b08d57]/60 hover:shadow-lg">
                {areaName(a.area) && <span className="rounded-full bg-[#f3ecdd] px-2.5 py-1 text-xs font-semibold text-[#14213d]/80">{areaName(a.area)}</span>}
                <h2 className="lp-classic mt-3 text-xl font-semibold leading-snug text-[#14213d]">{a.title}</h2>
                <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-[#14213d]/70">{a.description}</p>
                <span className="mt-4 inline-flex items-center gap-1 text-sm font-bold text-[#8a6a3a]">اقرأ المقال<Icon name="arrow" className="h-4 w-4 flip-rtl" /></span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="mx-auto mt-10 max-w-5xl px-4 text-center text-xs text-[#14213d]/55 sm:px-6">محتوى توعوي عام، لا يغني عن استشارة محامٍ في حالتك الخاصة.</p>
      </section>
    </Frame>
  );
}

export async function ArticlePage({ slug }: { slug: string }) {
  const a: Article | undefined = articleBySlug(slug);
  if (!a) notFound();
  const e = await ENV();
  const catalog = await backendJson<DirCatalog>("/tenant/lawyers/catalog").catch(() => null);
  const area = catalog?.areas.find((x: DirArea) => x.key === a.area);
  const lawyers = a.area === "other" ? [] : (await backendJson<{ data: DirLawyer[] }>(`/tenant/lawyers?place=${DIR_ALL}&area=${encodeURIComponent(a.area)}&pageSize=3`).catch(() => null))?.data ?? [];
  const others = ARTICLES.filter((x) => x.slug !== a.slug).slice(0, 4);
  const url = `${e.origin}${e.articles}/${a.slug}`;
  const ld = [
    { "@context": "https://schema.org", "@type": "Article", headline: a.title, description: a.description, datePublished: a.published, dateModified: a.updated, inLanguage: "ar", mainEntityOfPage: url,
      author: { "@type": "Organization", name: "المستشار", url: `${e.origin}/` }, publisher: { "@type": "Organization", name: "المستشار", logo: { "@type": "ImageObject", url: `${e.origin}/brand/mustashar/mark-512.png` } },
      image: `${e.origin}${e.site ? "/brand/mustashar/og.png" : "/brand/og.png"}` },
    { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: a.faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) },
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: e.brand, item: `${e.origin}/` }, { "@type": "ListItem", position: 2, name: "مقالات", item: `${e.origin}${e.articles}` }, { "@type": "ListItem", position: 3, name: a.title, item: url }] },
  ];
  const areaWord = area ? areaShort(area, true) : "";
  return (
    <Frame ld={ld}>
      <article>
        <header className="lp-law-navy relative isolate overflow-hidden pt-16">
          <div className="lp-law-lines" aria-hidden />
          <div className="relative mx-auto max-w-3xl px-4 pb-12 pt-10 sm:px-6">
            <nav aria-label="breadcrumb" className="text-sm text-[#f5efe0]/60"><Link href={e.articles} className="hover:text-[#d9b97f]">مقالات</Link>{area && <> ‹ <Link href={dirHref(DIR_ALL, a.area, e.base)} className="hover:text-[#d9b97f]">{area.nameAr}</Link></>}</nav>
            <h1 className="lp-h1 lp-classic mt-4 text-[clamp(1.8rem,4.5vw,3rem)] leading-snug">{a.title}</h1>
            <p className="mt-4 text-sm text-[#f5efe0]/65">آخر تحديث: {new Date(a.updated).toLocaleDateString("ar-EG", { year: "numeric", month: "long", day: "numeric" })}{a.reviewedBy ? ` · راجعه: ${a.reviewedBy}` : ""}</p>
          </div>
        </header>
        <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
          <p className="text-lg leading-loose text-[#14213d]/85">{a.intro}</p>
          {a.sections.map((s) => (
            <section key={s.h} className="mt-9">
              <h2 className="lp-classic text-2xl font-semibold text-[#14213d]">{s.h}</h2>
              {s.p.map((p, i) => <p key={i} className="mt-3 leading-loose text-[#14213d]/80">{p}</p>)}
              {s.list && <ul className="mt-3 space-y-2">{s.list.map((x) => <li key={x} className="flex items-start gap-2 text-[#14213d]/80"><Icon name="check" className="mt-1.5 h-4 w-4 shrink-0 text-[#b08d57]" />{x}</li>)}</ul>}
            </section>
          ))}
          <section className="mt-12">
            <h2 className="lp-classic text-2xl font-semibold text-[#14213d]">أسئلة شائعة</h2>
            <div className="mt-4 divide-y divide-[#14213d]/10 rounded-2xl border border-[#14213d]/10 bg-white">
              {a.faq.map((f) => <div key={f.q} className="p-5"><h3 className="font-bold text-[#14213d]">{f.q}</h3><p className="mt-2 leading-relaxed text-[#14213d]/75">{f.a}</p></div>)}
            </div>
          </section>

          <aside className="mt-12 rounded-2xl bg-[#14213d] p-7 text-[#f5efe0]">
            <h2 className="lp-classic text-2xl font-semibold">{lawyers.length ? `محامون ${areaWord ? `في ${areaWord}` : "متخصصون"} على المستشار` : "هل تحتاج إلى استشارة؟"}</h2>
            <p className="mt-2 text-sm text-[#f5efe0]/70">هذه المعلومات عامة. لتفهم حالتك الخاصة احجز استشارة مع محامٍ.</p>
            {lawyers.length > 0 && (
              <ul className="mt-5 space-y-3">{lawyers.map((l) => (
                <li key={l.slug}><Link href={profileHref(l.slug, e.base)} className="flex items-center justify-between gap-3 rounded-xl bg-white/[.06] px-4 py-3 transition hover:bg-white/[.12]">
                  <span><b className="block">{l.name}</b><span className="text-xs text-[#f5efe0]/65">{l.place ? l.place.nameAr : l.city}{l.yearsExperience > 0 ? ` · ${l.yearsExperience.toLocaleString("ar-EG")} سنة خبرة` : ""}</span></span>
                  <Icon name="arrow" className="h-4 w-4 shrink-0 flip-rtl" /></Link></li>
              ))}</ul>
            )}
            <Link href={dirHref(DIR_ALL, a.area === "other" ? undefined : a.area, e.base)} className="lp-cta mt-6 inline-flex">{area ? `كل محامي ${areaWord}` : "دليل المحامين"}</Link>
          </aside>

          <section className="mt-12">
            <h2 className="lp-classic text-2xl font-semibold text-[#14213d]">مقالات أخرى</h2>
            <ul className="mt-4 grid gap-3 sm:grid-cols-2">{others.map((x) => <li key={x.slug}><Link href={`${e.articles}/${x.slug}`} className="block rounded-xl border border-[#14213d]/10 bg-white p-4 font-semibold text-[#14213d] transition hover:border-[#b08d57]/60">{x.title}</Link></li>)}</ul>
          </section>
          <p className="mt-10 text-xs leading-relaxed text-[#14213d]/55">محتوى توعوي عام لا يُعدّ استشارة قانونية ولا يغني عنها؛ القوانين والإجراءات قد تتغير وتختلف حسب كل حالة. لا يضمن أي مكتب نتيجة قضية.</p>
        </div>
      </article>
    </Frame>
  );
}
