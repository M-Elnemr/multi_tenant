import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { templateFontVars } from "@/components/shop/templates/fonts";
import { backendJson, currentHost } from "@/lib/backend";
import { getT } from "@/lib/i18n-server";
import { whatsappLink } from "@/lib/whatsapp";
import { AREA_INTRO, JsonLd } from "@/lib/seo/lawyer";
import { DIR_ALL, areaShort, dirBaseFor, dirHref, isLawyerSiteHost, profileHref, type DirArea, type DirCatalog, type DirFilters, type DirLawyer, type DirPlace } from "@/lib/seo/directory";
import { LandingFooter } from "../common";
import { LandingNav } from "../nav";

/**
 * Public lawyer directory (elmanassa.shop/mohami/{place}[/{area}]). One indexable page per place, per practice area and per place x area, built
 * only from what offices publish on their own websites. Pages with no office are still reachable (a visitor may click a filter) but are
 * `noindex` and left out of the sitemap, so Google never sees empty pages. Same identity as the /mohami landing (navy, brass, ivory).
 */

type Ctx = { place: DirPlace | null; area: DirArea | null; page: number; filters: DirFilters; catalog: DirCatalog; base: string; lawyerSite: boolean };
const PAGE_SIZE = 24;

async function context(placeKey: string, areaKey: string | undefined, pageParam?: string): Promise<Ctx> {
  const [catalog, filters] = await Promise.all([
    backendJson<DirCatalog>("/tenant/lawyers/catalog"),
    backendJson<DirFilters>("/tenant/lawyers/filters").catch(() => ({ total: 0, places: [], areas: [], combos: [], updatedAt: null }) as DirFilters),
  ]);
  const place = placeKey === DIR_ALL ? null : catalog.places.find((p) => p.key === placeKey) ?? undefined;
  const area = areaKey === undefined ? null : catalog.areas.find((a) => a.key === areaKey) ?? undefined;
  if (place === undefined || area === undefined) notFound();
  const page = Math.max(1, Math.min(200, Number.parseInt(pageParam ?? "1", 10) || 1));
  const host = await currentHost();
  return { place, area, page, filters, catalog, base: dirBaseFor(host), lawyerSite: isLawyerSiteHost(host) };
}

function count(c: Ctx) {
  const pk = c.place?.key ?? DIR_ALL;
  if (c.area) return c.filters.combos.find((x) => x.place === pk && x.area === c.area!.key)?.n ?? 0;
  return c.place ? c.filters.places.find((p) => p.key === pk)?.n ?? 0 : c.filters.total;
}

function words(c: Ctx, ar: boolean) {
  const where = c.place ? (ar ? c.place.nameAr : c.place.nameEn) : ar ? "مصر" : "Egypt";
  const short = c.area ? areaShort(c.area, ar) || (ar ? c.area.nameAr : c.area.nameEn) : "";
  const h1 = c.area
    ? ar ? `محامي ${short} في ${where}` : `${short[0]?.toUpperCase() ?? ""}${short.slice(1)} lawyers in ${where}`
    : c.place ? (ar ? `محامين في ${where}` : `Lawyers in ${where}`) : ar ? "دليل المحامين في مصر" : "Find a lawyer in Egypt";
  return { where, short, h1 };
}

async function base() {
  const host = await currentHost();
  return `${/^(localhost|127\.)/.test(host) ? "http" : "https"}://${host}`;
}

export async function directoryMetadata(placeKey: string, areaKey?: string, pageParam?: string): Promise<Metadata> {
  const c = await context(placeKey, areaKey, pageParam);
  const dh = (p: string = DIR_ALL, a?: string) => dirHref(p, a, c.base);
  const { locale } = await getT();
  const ar = locale === "ar";
  const { where, h1 } = words(c, ar);
  const n = count(c);
  const brand = c.lawyerSite ? (ar ? "المستشار" : "Elmustashar") : ar ? "المنصة" : "Elmanassa";
  const title = ar ? `${h1} | ${n === 1 ? "مكتب واحد" : n === 2 ? "مكتبان" : n ? `${n.toLocaleString("ar-EG")} ${n <= 10 ? "مكاتب" : "مكتب"}` : "دليل المحامين"} – ${brand}` : `${h1} | ${n ? `${n} offices` : "Lawyer directory"} – ${brand}`;
  const description = c.area
    ? ar ? `ابحث عن محامي ${words(c, true).short || c.area.nameAr} في ${where}: بيانات المكتب والعنوان ومجالات العمل، واحجز استشارة أو تواصل واتساب مباشرة.`
         : `Find a ${words(c, false).short} lawyer in ${where}: office details, address and practice areas; book a consultation or message on WhatsApp.`
    : ar ? `دليل مكاتب المحاماة في ${where}: محامون في القضايا الجنائية والأسرة والمدني والتجاري والعمل والعقارات. اعرف المكتب واحجز استشارة.`
         : `Law offices in ${where}: criminal, family, civil, commercial, labour and real-estate lawyers. See the office and book a consultation.`;
  const path = dh(c.place?.key ?? DIR_ALL, c.area?.key) + (c.page > 1 ? `?page=${c.page}` : "");
  return {
    title: { absolute: title }, description,
    alternates: { canonical: path },
    robots: n === 0 ? { index: false, follow: true } : undefined,
    openGraph: { title, description, url: path, type: "website", locale: ar ? "ar_EG" : "en_US", images: [{ url: c.lawyerSite ? "/brand/mustashar/og.png" : "/brand/og.png", width: 1200, height: 630 }] },
    twitter: { card: "summary_large_image", title, description },
  };
}

export async function LawyerDirectory({ placeKey, areaKey, pageParam }: { placeKey: string; areaKey?: string; pageParam?: string }) {
  const c = await context(placeKey, areaKey, pageParam);
  const dh = (p: string = DIR_ALL, a?: string) => dirHref(p, a, c.base);
  const { t, locale } = await getT();
  const ar = locale === "ar";
  const { where, short, h1 } = words(c, ar);
  const pk = c.place?.key ?? DIR_ALL;
  const list = await backendJson<{ data: DirLawyer[]; meta: { total: number; hasNext: boolean } }>(
    `/tenant/lawyers?place=${encodeURIComponent(pk)}${c.area ? `&area=${encodeURIComponent(c.area.key)}` : ""}&page=${c.page}&pageSize=${PAGE_SIZE}`,
  ).catch(() => ({ data: [] as DirLawyer[], meta: { total: 0, hasNext: false } }));
  const n = list.meta.total;
  const b = await base();
  const fmt = (x: number) => x.toLocaleString(ar ? "ar-EG" : "en-US");
  const register = "/register?type=LAWYER";

  // filters that never lead to an empty page: areas that have offices in this place, and places (sub-areas first) that have offices in this area
  const areasHere = c.filters.areas.filter((a) => c.filters.combos.some((x) => x.place === pk && x.area === a.key));
  const placeCount = (key: string) => (c.area ? c.filters.combos.find((x) => x.place === key && x.area === c.area!.key)?.n ?? 0 : c.filters.places.find((p) => p.key === key)?.n ?? 0);
  const placesNear = c.filters.places
    .filter((p) => p.key !== pk && (c.place ? p.parent === c.place.key || (c.place.parent !== null && (p.key === c.place.parent || p.parent === c.place.parent)) : p.parent === null))
    .filter((p) => placeCount(p.key) > 0);
  const intro = c.area
    ? AREA_INTRO[c.area.key]?.[ar ? "ar" : "en"] ?? ""
    : ar ? "اختر مجال قضيتك لتصل إلى المحامين المتخصصين فيه، أو تصفّح كل المكاتب. كل مكتب له موقعه الخاص بالعنوان ومواعيد العمل والحجز أونلاين." : "Pick the area of your case to see the lawyers who handle it, or browse every office. Each office has its own site with address, hours and online booking.";

  const crumbs = [{ name: c.lawyerSite ? (ar ? "المستشار" : "Elmustashar") : ar ? "المنصة" : "Elmanassa", url: `${b}/` }, { name: ar ? "دليل المحامين" : "Lawyer directory", url: `${b}${dh()}` }];
  if (c.place) { const parent = c.place.parent ? c.catalog.places.find((p) => p.key === c.place!.parent) : null; if (parent) crumbs.push({ name: ar ? parent.nameAr : parent.nameEn, url: `${b}${dh(parent.key)}` }); crumbs.push({ name: where, url: `${b}${dh(pk)}` }); }
  if (c.area) crumbs.push({ name: h1, url: `${b}${dh(pk, c.area.key)}` });
  const ld = [
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: crumbs.map((x, i) => ({ "@type": "ListItem", position: i + 1, name: x.name, item: x.url })) },
    ...(list.data.length ? [{
      "@context": "https://schema.org", "@type": "ItemList", name: h1, numberOfItems: n,
      itemListElement: list.data.map((l, i) => ({ "@type": "ListItem", position: (c.page - 1) * PAGE_SIZE + i + 1, item: { "@type": "LegalService", name: l.name, url: l.baseUrl, image: l.photoUrl ?? undefined, telephone: l.phone || undefined, address: l.city || l.place ? { "@type": "PostalAddress", addressLocality: l.city || (ar ? l.place?.nameAr : l.place?.nameEn), addressCountry: "EG" } : undefined, knowsAbout: l.areas.map((a) => a.title) } })),
    }] : []),
  ];

  return (
    <div className={`lp lp-law ${templateFontVars}`}>
      <JsonLd data={ld} />
      <LandingNav tone="lawyer" brand={c.lawyerSite ? (ar ? "المستشار" : "Elmustashar") : t("brand.name")} logo={c.lawyerSite ? "/brand/mustashar/mark-192.png" : undefined} locale={locale} login={ar ? "دخول" : "Log in"} cta={ar ? "سجّل مكتبك مجانًا" : "List your office"} ctaHref={register}
        links={[{ href: dh(), label: ar ? "دليل المحامين" : "Directory" }, { href: `${c.base}/articles`, label: ar ? "مقالات" : "Articles" }]} other={{ href: c.base || "/", label: ar ? "للمحامين" : "For lawyers" }} />

      <section className="lp-law-navy relative isolate overflow-hidden pt-16">
        <div className="lp-law-lines" aria-hidden />
        <div className="relative mx-auto max-w-7xl px-4 pb-14 pt-10 sm:px-6">
          <nav aria-label="breadcrumb" className="flex flex-wrap items-center gap-1.5 text-sm text-[#f5efe0]/60">
            {crumbs.slice(1).map((x, i, all) => (
              <span key={x.url} className="flex items-center gap-1.5">{i < all.length - 1 ? <Link href={x.url.slice(b.length)} className="hover:text-[#d9b97f]">{x.name}</Link> : <span className="text-[#f5efe0]/85">{x.name}</span>}{i < all.length - 1 && <span aria-hidden>‹</span>}</span>
            ))}
          </nav>
          <h1 className="lp-h1 lp-classic mt-6 text-[clamp(2rem,5vw,3.6rem)]">{h1}</h1>
          <p className="lp-lead mt-4 max-w-3xl">
            {n > 0
              ? ar ? `${n === 1 ? "مكتب محاماة واحد" : n === 2 ? "مكتبا محاماة" : `${fmt(n)} ${n <= 10 ? "مكاتب" : "مكتب"} محاماة`} ${c.area ? `تعمل في قضايا ${short || c.area.nameAr}` : ""} في ${where}. ${intro}` : `${fmt(n)} law office${n === 1 ? "" : "s"}${c.area ? ` handling ${short} cases` : ""} in ${where}. ${intro}`
              : ar ? `لا توجد مكاتب مسجّلة هنا حتى الآن. جرّب مكانًا قريبًا أو مجالًا آخر.` : `No offices listed here yet. Try a nearby place or another area.`}
          </p>
          {areasHere.length > 0 && (
            <div className="mt-8 flex flex-wrap gap-2">
              <Link href={dh(pk)} className={`rounded-full border px-4 py-2 text-sm font-semibold transition ${!c.area ? "border-[#d9b97f] bg-[#d9b97f] text-[#14213d]" : "border-[#d9b97f]/40 text-[#f5efe0]/85 hover:border-[#d9b97f]"}`}>{ar ? "كل المجالات" : "All areas"}</Link>
              {areasHere.map((a) => (
                <Link key={a.key} href={dh(pk, a.key)} className={`rounded-full border px-4 py-2 text-sm font-semibold transition ${c.area?.key === a.key ? "border-[#d9b97f] bg-[#d9b97f] text-[#14213d]" : "border-[#d9b97f]/40 text-[#f5efe0]/85 hover:border-[#d9b97f]"}`}>{ar ? a.nameAr : a.nameEn}</Link>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="py-14">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 lg:grid-cols-[1fr_17rem]">
          <div>
            {list.data.length > 0 ? (
              <ul className="grid gap-5 sm:grid-cols-2">
                {list.data.map((l) => <li key={l.slug}><LawyerCard l={l} ar={ar} profile={profileHref(l.slug, c.base)} /></li>)}
              </ul>
            ) : (
              <div className="rounded-2xl border border-[#14213d]/12 bg-white p-10 text-center">
                <Icon name="scale" className="mx-auto h-10 w-10 text-[#b08d57]" />
                <p className="mt-4 text-lg font-semibold">{ar ? "لا توجد نتائج هنا بعد" : "Nothing here yet"}</p>
                <Link href={dh(c.place?.parent ?? DIR_ALL, c.area?.key)} className="mt-4 inline-block font-semibold text-[#8a6a3a] underline underline-offset-4">{ar ? "وسّع البحث" : "Widen the search"}</Link>
              </div>
            )}
            {(c.page > 1 || list.meta.hasNext) && (
              <nav className="mt-10 flex justify-between gap-3" aria-label="pagination">
                {c.page > 1 ? <Link href={`${dh(pk, c.area?.key)}${c.page > 2 ? `?page=${c.page - 1}` : ""}`} className="lp-cta-ghost">{ar ? "السابق" : "Previous"}</Link> : <span />}
                {list.meta.hasNext && <Link href={`${dh(pk, c.area?.key)}?page=${c.page + 1}`} className="lp-cta-ghost">{ar ? "التالي" : "Next"}</Link>}
              </nav>
            )}
          </div>

          <aside className="space-y-8 text-sm">
            {placesNear.length > 0 && (
              <div>
                <p className="font-bold text-[#14213d]">{c.place ? (ar ? "أماكن قريبة" : "Nearby") : (ar ? "حسب المحافظة" : "By governorate")}</p>
                <ul className="mt-3 space-y-1.5">
                  {placesNear.map((p) => <li key={p.key}><Link href={dh(p.key, c.area?.key)} className="flex justify-between gap-2 text-[#14213d]/80 hover:text-[#8a6a3a]"><span>{c.area ? (ar ? `محامي ${short} في ${p.nameAr}` : `${short} lawyers in ${p.nameEn}`) : ar ? p.nameAr : p.nameEn}</span><span className="tnum opacity-60">{fmt(placeCount(p.key))}</span></Link></li>)}
                </ul>
              </div>
            )}
            {c.place && (
              <Link href={dh(DIR_ALL, c.area?.key)} className="block font-semibold text-[#8a6a3a] underline underline-offset-4">{c.area ? (ar ? `محامي ${short} في كل مصر` : `${short} lawyers in all of Egypt`) : ar ? "كل المحامين في مصر" : "All lawyers in Egypt"}</Link>
            )}
            <div className="rounded-2xl bg-[#14213d] p-6 text-[#f5efe0]">
              <p className="lp-classic text-xl font-semibold">{ar ? "أنت محامٍ؟" : "Are you a lawyer?"}</p>
              <p className="mt-2 opacity-75">{ar ? "اظهر في الدليل بموقع خاص لمكتبك وحجز أونلاين وإدارة للقضايا." : "Get listed with your own office website, online booking and case management."}</p>
              <Link href={register} className="lp-cta mt-4 w-full justify-center">{ar ? "سجّل مكتبك" : "List your office"}</Link>
            </div>
            <p className="text-xs leading-relaxed text-[#14213d]/55">{ar ? "يعرض الدليل البيانات التي ينشرها كل مكتب على موقعه. الترتيب حسب اكتمال بيانات المكتب وليس تقييمًا لجودته، ولا يضمن أي مكتب نتيجة قضية." : "The directory shows what each office publishes on its own site. Order reflects how complete an office's details are, not a quality rating; no office can guarantee an outcome."}</p>
          </aside>
        </div>
      </section>

      <div className="lp-law-navy border-t border-[#d9b97f]/15">
        <LandingFooter brand={c.lawyerSite ? (ar ? "المستشار" : "Elmustashar") : t("brand.name")} logo={c.lawyerSite ? "/brand/mustashar/mark-192.png" : undefined} tag={ar ? "دليل المحامين ومكاتب المحاماة في مصر." : "The directory of lawyers and law offices in Egypt."} copyright={c.lawyerSite ? (ar ? "المستشار" : "Elmustashar") : t("brand.name")}
          cols={[
            { title: ar ? "المجالات" : "Areas", links: c.filters.areas.slice(0, 6).map((a) => ({ href: dh(DIR_ALL, a.key), label: ar ? `محامي ${areaShort(a, true) || a.nameAr}` : `${areaShort(a, false)} lawyers` })) },
            { title: ar ? "المحافظات" : "Governorates", links: c.filters.places.filter((p) => p.parent === null).slice(0, 6).map((p) => ({ href: dh(p.key), label: ar ? `محامين في ${p.nameAr}` : `Lawyers in ${p.nameEn}` })) },
          ]} />
      </div>
    </div>
  );
}

function LawyerCard({ l, ar, profile }: { l: DirLawyer; ar: boolean; profile: string }) {
  const place = l.place ? (ar ? l.place.nameAr : l.place.nameEn) : l.city;
  return (
    <article className="flex h-full flex-col rounded-2xl border border-[#14213d]/10 bg-white p-5 shadow-[0_1px_0_rgba(20,33,61,.04)] transition hover:border-[#b08d57]/50 hover:shadow-lg">
      <div className="flex gap-4">
        {l.photoUrl
          /* eslint-disable-next-line @next/next/no-img-element */
          ? <img src={l.photoUrl} alt={l.name} width={72} height={88} loading="lazy" decoding="async" className="h-[88px] w-[72px] shrink-0 rounded-xl object-cover" />
          : <span className="grid h-[88px] w-[72px] shrink-0 place-items-center rounded-xl bg-[#14213d] text-[#d9b97f]"><Icon name="scale" className="h-8 w-8" /></span>}
        <div className="min-w-0">
          <h2 className="lp-classic text-lg font-semibold leading-snug text-[#14213d]"><Link href={profile} className="hover:text-[#8a6a3a]">{l.name}</Link></h2>
          {l.barLevel && <p className="mt-0.5 text-xs font-semibold text-[#8a6a3a]">{l.barLevel}</p>}
          <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#14213d]/65">
            {place && <span className="inline-flex items-center gap-1"><Icon name="pin" className="h-3.5 w-3.5" />{place}</span>}
            {l.yearsExperience > 0 && <span>{ar ? `${l.yearsExperience.toLocaleString("ar-EG")} سنة خبرة` : `${l.yearsExperience} yrs experience`}</span>}
          </p>
        </div>
      </div>
      {(l.headline || l.bio) && <p className="mt-4 line-clamp-3 text-sm leading-relaxed text-[#14213d]/75">{l.headline || l.bio}</p>}
      {l.areas.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-1.5">
          {l.areas.slice(0, 5).map((a) => <li key={a.key} className="rounded-full bg-[#f3ecdd] px-2.5 py-1 text-xs font-semibold text-[#14213d]/80">{a.title}</li>)}
        </ul>
      )}
      <div className="mt-auto flex flex-wrap gap-2 pt-5">
        <a href={l.bookingEnabled ? `${l.baseUrl}/book` : l.baseUrl} className="lp-cta lp-cta-sm">{l.bookingEnabled ? (ar ? "احجز استشارة" : "Book") : (ar ? "زيارة الموقع" : "Visit site")}</a>
        {l.whatsapp && <a href={whatsappLink(l.whatsapp, ar ? "مرحبًا، وجدت مكتبكم في دليل المحامين وأرغب في استشارة" : "Hello, I found your office in the lawyer directory and would like a consultation")} target="_blank" rel="noopener noreferrer nofollow" className="lp-cta-ghost lp-cta-sm">WhatsApp</a>}
        {l.phone && <a href={`tel:${l.phone}`} className="lp-cta-ghost lp-cta-sm" dir="ltr"><Icon name="phone" className="h-4 w-4" /></a>}
      </div>
    </article>
  );
}
