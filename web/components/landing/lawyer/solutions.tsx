import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { JsonLd } from "@/lib/seo/lawyer";
import { SOLUTIONS, solutionBySlug } from "@/lib/seo/lawyer-solutions";
import { ENV, Frame } from "./articles";

/**
 * The product pages of elmustashar.net (/solutions, /solutions/{slug}): what the software does for a lawyer, one page per search lawyers make when they look for it.
 * Content lives in lib/seo/lawyer-solutions.ts (real features and prices only).
 */
const OG = (site: boolean) => [{ url: site ? "/brand/mustashar/og.png" : "/brand/og.png", width: 1200, height: 630 }];

export async function solutionsIndexMetadata(): Promise<Metadata> {
  const e = await ENV();
  const title = "منصة المستشار للمحامين: موقع ونظام وبرنامج لإدارة مكتب المحاماة";
  const description = "كل ما تقدمه منصة المستشار ونظامها وبرنامجها للمحامي ومكتب المحاماة في مصر: عمل موقع للمحامي، إدارة القضايا والجلسات، الأتعاب، حجز الاستشارات، وواتساب. أول شهر مجانًا.";
  const url = `${e.base}/solutions`;
  return { title: { absolute: title }, description, alternates: { canonical: url }, openGraph: { title, description, url, type: "website", images: OG(e.site) }, twitter: { card: "summary_large_image", title, description } };
}

export async function solutionMetadata(slug: string): Promise<Metadata> {
  const s = solutionBySlug(slug);
  if (!s) return { robots: { index: false } };
  const e = await ENV();
  const url = `${e.base}/solutions/${s.slug}`;
  return { title: { absolute: `${s.title} | المستشار` }, description: s.description, alternates: { canonical: url },
    openGraph: { title: s.title, description: s.description, url, type: "article", modifiedTime: s.updated, images: OG(e.site) }, twitter: { card: "summary_large_image", title: s.title, description: s.description } };
}

export async function SolutionsIndex() {
  const e = await ENV();
  const url = `${e.origin}${e.base}/solutions`;
  const ld = [
    { "@context": "https://schema.org", "@type": "CollectionPage", name: "منصة المستشار للمحامين", url, hasPart: SOLUTIONS.map((s) => ({ "@type": "WebPage", name: s.title, url: `${e.origin}${e.base}/solutions/${s.slug}` })) },
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "المستشار", item: `${e.origin}/` }, { "@type": "ListItem", position: 2, name: "منصة المستشار", item: url }] },
  ];
  return (
    <Frame ld={ld}>
      <section className="lp-law-navy relative isolate overflow-hidden pt-16">
        <div className="lp-law-lines" aria-hidden />
        <div className="relative mx-auto max-w-5xl px-4 pb-14 pt-12 text-center sm:px-6">
          <h1 className="lp-h1 lp-classic text-[clamp(2rem,5vw,3.4rem)]">منصة المستشار للمحامين: موقع ونظام وبرنامج</h1>
          <p className="lp-lead mx-auto mt-4 max-w-2xl">كل ما يحتاجه المحامي ومكتب المحاماة في مصر في مكان واحد: موقع باسمك يظهر على جوجل، وإدارة القضايا والجلسات والموكلين والأتعاب، وحجز الاستشارات وواتساب.</p>
          <Link href="/register?type=LAWYER" className="lp-cta lp-cta-lg mt-8 inline-flex">ابدأ شهرك المجاني</Link>
        </div>
      </section>
      <section className="py-14">
        <ul className="mx-auto grid max-w-5xl gap-5 px-4 sm:grid-cols-2 sm:px-6">
          {SOLUTIONS.map((s) => (
            <li key={s.slug}>
              <Link href={`${e.base}/solutions/${s.slug}`} className="block h-full rounded-2xl border border-[#14213d]/10 bg-white p-6 transition hover:border-[#b08d57]/60 hover:shadow-lg">
                <span className="rounded-full bg-[#f3ecdd] px-2.5 py-1 text-xs font-semibold text-[#14213d]/80">{s.eyebrow}</span>
                <h2 className="lp-classic mt-3 text-xl font-semibold leading-snug text-[#14213d]">{s.h1}</h2>
                <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-[#14213d]/70">{s.description}</p>
                <span className="mt-4 inline-flex items-center gap-1 text-sm font-bold text-[#8a6a3a]">اعرف أكثر<Icon name="arrow" className="h-4 w-4 flip-rtl" /></span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </Frame>
  );
}

export async function SolutionPage({ slug }: { slug: string }) {
  const s = solutionBySlug(slug);
  if (!s) notFound();
  const e = await ENV();
  const url = `${e.origin}${e.base}/solutions/${s.slug}`;
  const related = s.related.map((r) => solutionBySlug(r)).filter((x): x is NonNullable<typeof x> => !!x);
  const ld = [
    { "@context": "https://schema.org", "@type": "WebPage", name: s.title, description: s.description, url, inLanguage: "ar", dateModified: s.updated, about: { "@type": "SoftwareApplication", name: "المستشار", alternateName: ["Elmustashar", "منصة المستشار", "نظام المستشار", "برنامج المستشار", "المستشار لإدارة مكاتب المحاماة"] } },
    { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: s.faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) },
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "المستشار", item: `${e.origin}/` }, { "@type": "ListItem", position: 2, name: "منصة المستشار", item: `${e.origin}${e.base}/solutions` }, { "@type": "ListItem", position: 3, name: s.h1, item: url }] },
  ];
  return (
    <Frame ld={ld}>
      <article>
        <header className="lp-law-navy relative isolate overflow-hidden pt-16">
          <div className="lp-law-lines" aria-hidden />
          <div className="relative mx-auto max-w-3xl px-4 pb-12 pt-10 sm:px-6">
            <nav aria-label="breadcrumb" className="text-sm text-[#f5efe0]/60"><Link href={`${e.base}/solutions`} className="hover:text-[#d9b97f]">منصة المستشار</Link></nav>
            <p className="mt-4 text-sm font-semibold text-[#d9b97f]">{s.eyebrow}</p>
            <h1 className="lp-h1 lp-classic mt-2 text-[clamp(1.8rem,4.5vw,3rem)] leading-snug">{s.h1}</h1>
          </div>
        </header>
        <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
          <p className="text-lg leading-loose text-[#14213d]/85">{s.intro}</p>
          {s.sections.map((x) => (
            <section key={x.h} className="mt-9">
              <h2 className="lp-classic text-2xl font-semibold text-[#14213d]">{x.h}</h2>
              {x.p.map((p, i) => <p key={i} className="mt-3 leading-loose text-[#14213d]/80">{p}</p>)}
              {x.list && <ul className="mt-3 space-y-2">{x.list.map((i) => <li key={i} className="flex items-start gap-2 text-[#14213d]/80"><Icon name="check" className="mt-1.5 h-4 w-4 shrink-0 text-[#b08d57]" />{i}</li>)}</ul>}
            </section>
          ))}
          <section className="mt-12">
            <h2 className="lp-classic text-2xl font-semibold text-[#14213d]">أسئلة شائعة</h2>
            <div className="mt-4 divide-y divide-[#14213d]/10 rounded-2xl border border-[#14213d]/10 bg-white">
              {s.faq.map((f) => <div key={f.q} className="p-5"><h3 className="font-bold text-[#14213d]">{f.q}</h3><p className="mt-2 leading-relaxed text-[#14213d]/75">{f.a}</p></div>)}
            </div>
          </section>
          <aside className="mt-12 rounded-2xl bg-[#14213d] p-7 text-[#f5efe0]">
            <h2 className="lp-classic text-2xl font-semibold">جرّب المستشار ١٤ يومًا مجانًا</h2>
            <p className="mt-2 text-sm text-[#f5efe0]/70">سجّل مكتبك في دقائق، بدون بطاقة وبدون عقد.</p>
            <Link href="/register?type=LAWYER" className="lp-cta mt-6 inline-flex">ابدأ الآن</Link>
          </aside>
          <section className="mt-12">
            <h2 className="lp-classic text-2xl font-semibold text-[#14213d]">اقرأ أيضًا</h2>
            <ul className="mt-4 grid gap-3 sm:grid-cols-2">{related.map((x) => <li key={x.slug}><Link href={`${e.base}/solutions/${x.slug}`} className="block rounded-xl border border-[#14213d]/10 bg-white p-4 font-semibold text-[#14213d] transition hover:border-[#b08d57]/60">{x.h1}</Link></li>)}</ul>
          </section>
        </div>
      </article>
    </Frame>
  );
}
