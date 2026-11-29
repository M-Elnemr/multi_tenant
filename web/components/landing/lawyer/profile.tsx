import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { templateFontVars } from "@/components/shop/templates/fonts";
import { backendJson, currentHost } from "@/lib/backend";
import { getT } from "@/lib/i18n-server";
import { whatsappLink } from "@/lib/whatsapp";
import { JsonLd, nameForms } from "@/lib/seo/lawyer";
import type { LawyerSite } from "@/app/t-lawyer/(site)/types";
import { DIR_ALL, dirBaseFor, dirHref, isLawyerSiteHost, lawyerOf, profileHref, type DirLawyer } from "@/lib/seo/directory";
import { LandingFooter } from "../common";
import { LandingNav } from "../nav";

/**
 * A lawyer's page in the public directory (elmustashar.net/p/{slug}): name, photo, bar level, experience, practice areas, city, a short bio and
 * the ways to reach the office, with a link to the office's own website. Made for searches of the lawyer's name: the title is the name, the page
 * carries Person + LegalService structured data pointing to the office site (sameAs), and every area links back into the directory.
 */
type Profile = DirLawyer & { bioFull?: string; address?: string | null; mapUrl?: string | null; hours?: { weekday: number; start: string; end: string }[] };
const DAY = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** The lawyer's name forms (honorific + short name, «المحامي …», with/without hamza) from the directory row. */
const forms = (l: Profile, where: string) => nameForms({ displayName: l.displayName || l.name, title: l.title || "" } as LawyerSite, where);

async function load(slug: string) {
  return backendJson<Profile>(`/tenant/lawyers/${encodeURIComponent(slug)}`).catch(() => null);
}

export async function profileMetadata(slug: string): Promise<Metadata> {
  const l = await load(slug);
  if (!l) return { robots: { index: false } };
  const { locale } = await getT();
  const ar = locale === "ar";
  const host = await currentHost();
  const where = l.place ? (ar ? l.place.nameAr : l.place.nameEn) : l.city;
  const areas = l.areas.slice(0, 3).map((a) => a.title).join(ar ? "، " : ", ");
  // «أحمد محمد – محامي جنائي في المعادي»; the description carries the phone, so «رقم تليفون أحمد محمد المحامي» finds it too
  // a different title from the office's own site (that one leads with «المستشار … | المحامي …»): the directory page leads with «المحامي <full name>»
  const f = forms(l, where || "");
  const title = ar ? `المحامي ${f.full} – ${lawyerOf(l.areas[0]?.key, ar)}${where ? ` ب${where}` : ""}` : `${l.name} – ${lawyerOf(l.areas[0]?.key, ar)}${where ? ` in ${where}` : ""}`;
  const summary = ar ? `${l.name}، محامٍ${where ? ` في ${where}` : ""}${areas ? `: ${areas}` : ""}.` : `${l.name}, lawyer${where ? ` in ${where}` : ""}${areas ? `: ${areas}` : ""}.`;
  const contact = l.phone ? (ar ? ` رقم التواصل: ${l.phone}.` : ` Phone: ${l.phone}.`) : "";
  const booking = l.bookingEnabled ? (ar ? " احجز استشارة أونلاين." : " Book online.") : "";
  const description = `${summary}${contact}${booking}`.slice(0, 160);
  const path = profileHref(l.slug, dirBaseFor(host));
  return {
    title: { absolute: `${title} | ${isLawyerSiteHost(host) ? (ar ? "دليل المستشار" : "Elmustashar") : ar ? "المنصة" : "Elmanassa"}` }, description,
    alternates: { canonical: path },
    openGraph: { title, description, url: path, type: "profile", images: l.photoUrl ? [{ url: l.photoUrl }] : [{ url: isLawyerSiteHost(host) ? "/brand/mustashar/og.png" : "/brand/og.png" }] },
    twitter: { card: l.photoUrl ? "summary_large_image" : "summary", title, description },
  };
}

export async function LawyerProfile({ slug }: { slug: string }) {
  const l = await load(slug);
  if (!l) notFound();
  const { t, locale } = await getT();
  const ar = locale === "ar";
  const host = await currentHost();
  const site = isLawyerSiteHost(host);
  const base = dirBaseFor(host);
  const b = `${/^(localhost|127\.)/.test(host) ? "http" : "https"}://${host}`;
  const brand = site ? (ar ? "المستشار" : "Elmustashar") : t("brand.name");
  const logo = site ? "/brand/mustashar/mark-192.png" : undefined;
  const where = l.place ? (ar ? l.place.nameAr : l.place.nameEn) : l.city;
  const placeKey = l.place?.key ?? DIR_ALL;
  const ld = [
    {
      "@context": "https://schema.org", "@type": "Person", "@id": `${b}${profileHref(l.slug, base)}#person`, name: l.name, alternateName: forms(l, where || "").alternateNames, jobTitle: ar ? "محامٍ" : "Lawyer",
      image: l.photoUrl ?? undefined, description: (l.bioFull || l.bio || undefined)?.slice(0, 500), url: l.baseUrl, sameAs: [l.baseUrl],
      knowsAbout: l.areas.map((a) => a.title), telephone: l.phone || undefined,
      address: where || l.address ? { "@type": "PostalAddress", streetAddress: l.address || undefined, addressLocality: where || undefined, addressCountry: "EG" } : undefined,
      hasCredential: l.barLevel ? { "@type": "EducationalOccupationalCredential", name: l.barLevel } : undefined,
      worksFor: { "@type": "LegalService", name: l.name, url: l.baseUrl, telephone: l.phone || undefined, areaServed: where || undefined, hasMap: l.mapUrl || undefined,
        address: l.address || where ? { "@type": "PostalAddress", streetAddress: l.address || undefined, addressLocality: where || undefined, addressCountry: "EG" } : undefined,
        openingHoursSpecification: l.hours?.length ? l.hours.map((h) => ({ "@type": "OpeningHoursSpecification", dayOfWeek: DAY[h.weekday], opens: h.start, closes: h.end })) : undefined },
    },
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: brand, item: `${b}/` },
      { "@type": "ListItem", position: 2, name: ar ? "دليل المحامين" : "Lawyer directory", item: `${b}${dirHref(DIR_ALL, undefined, base)}` },
      ...(l.place ? [{ "@type": "ListItem", position: 3, name: where, item: `${b}${dirHref(placeKey, undefined, base)}` }] : []),
      { "@type": "ListItem", position: l.place ? 4 : 3, name: l.name, item: `${b}${profileHref(l.slug, base)}` },
    ] },
  ];
  return (
    <div className={`lp lp-law ${templateFontVars}`}>
      <JsonLd data={ld} />
      <LandingNav tone="lawyer" brand={brand} logo={logo} locale={locale} login={ar ? "دخول" : "Log in"} cta={ar ? "سجّل مكتبك" : "List your office"} ctaHref="/register?type=LAWYER"
        links={[{ href: dirHref(DIR_ALL, undefined, base), label: ar ? "دليل المحامين" : "Directory" }]} other={{ href: base || "/", label: ar ? "للمحامين" : "For lawyers" }} />
      <section className="lp-law-navy relative isolate overflow-hidden pt-16">
        <div className="lp-law-lines" aria-hidden />
        <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 pb-14 pt-10 sm:px-6 md:grid-cols-[auto_1fr]">
          {l.photoUrl
            /* eslint-disable-next-line @next/next/no-img-element */
            ? <img src={l.photoUrl} alt={`${l.name}${where ? ` – ${ar ? "محامي في" : "lawyer in"} ${where}` : ""}`} width={220} height={270} className="mx-auto h-[270px] w-[220px] rounded-3xl object-cover ring-4 ring-[#d9b97f]/40" />
            : <span className="mx-auto grid h-[270px] w-[220px] place-items-center rounded-3xl bg-[#1e2f55] text-[#d9b97f] ring-4 ring-[#d9b97f]/30"><Icon name="scale" className="h-16 w-16" /></span>}
          <div className="text-center md:text-start">
            <nav aria-label="breadcrumb" className="text-sm text-[#f5efe0]/60"><Link href={dirHref(DIR_ALL, undefined, base)} className="hover:text-[#d9b97f]">{ar ? "دليل المحامين" : "Lawyer directory"}</Link>{l.place && <> ‹ <Link href={dirHref(placeKey, undefined, base)} className="hover:text-[#d9b97f]">{where}</Link></>}</nav>
            <h1 className="lp-h1 lp-classic mt-4 text-[clamp(2rem,5vw,3.4rem)]">{l.name}</h1>
            {l.barLevel && <p className="mt-2 font-semibold text-[#d9b97f]">{l.barLevel}</p>}
            {ar && <p className="mt-1 text-sm text-[#f5efe0]/70">{[forms(l, where || "").honor && forms(l, where || "").honor !== "المحامي" ? `${forms(l, where || "").honor} ${forms(l, where || "").short}` : "", `المحامي ${forms(l, where || "").full}`, where ? `محامٍ ب${where}` : ""].filter(Boolean).join(" · ")}</p>}
            <p className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1 text-[#f5efe0]/75 md:justify-start">
              {where && <span className="inline-flex items-center gap-1"><Icon name="pin" className="h-4 w-4" />{where}</span>}
              {l.yearsExperience > 0 && <span>{ar ? `${l.yearsExperience.toLocaleString("ar-EG")} سنة خبرة` : `${l.yearsExperience} years of experience`}</span>}
            </p>
            {l.headline && <p className="lp-lead mt-4 max-w-2xl">{l.headline}</p>}
            <div className="mt-7 flex flex-wrap justify-center gap-3 md:justify-start">
              <a href={l.bookingEnabled ? `${l.baseUrl}/book` : l.baseUrl} className="lp-cta lp-cta-lg">{l.bookingEnabled ? (ar ? "احجز استشارة" : "Book a consultation") : (ar ? "موقع المكتب" : "Office website")}<Icon name="arrow" className="h-5 w-5 flip-rtl" /></a>
              {l.whatsapp && <a href={whatsappLink(l.whatsapp, ar ? "مرحبًا، وجدت مكتبكم في المستشار وأرغب في استشارة" : "Hello, I found your office on Elmustashar")} target="_blank" rel="noopener noreferrer nofollow" className="lp-cta-ghost lp-cta-lg">WhatsApp</a>}
              {l.phone && <a href={`tel:${l.phone}`} className="lp-cta-ghost lp-cta-lg" dir="ltr"><Icon name="phone" className="h-5 w-5" />{l.phone}</a>}
            </div>
          </div>
        </div>
      </section>
      <section className="py-14">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 sm:px-6 md:grid-cols-[1.4fr_1fr]">
          <div className="rounded-2xl border border-[#14213d]/10 bg-white p-7">
            <h2 className="lp-classic text-2xl font-semibold">{ar ? "نبذة" : "About"}</h2>
            <p className="mt-3 whitespace-pre-line leading-loose text-[#14213d]/80">{l.bioFull || l.bio || (ar ? "لم يضف المحامي نبذة بعد." : "No bio yet.")}</p>
            <a href={l.baseUrl} className="mt-5 inline-flex items-center gap-1.5 font-semibold text-[#8a6a3a] underline underline-offset-4">{ar ? "زيارة موقع المكتب" : "Visit the office website"}<Icon name="external" className="h-4 w-4" /></a>
          </div>
          {l.areas.length > 0 && (
            <div className="rounded-2xl border border-[#14213d]/10 bg-white p-7">
              <h2 className="lp-classic text-2xl font-semibold">{ar ? "مجالات العمل" : "Practice areas"}</h2>
              <ul className="mt-4 space-y-2">{l.areas.map((a) => (
                <li key={a.key}><Link href={dirHref(placeKey, a.key, base)} className="flex items-center gap-2 text-[#14213d]/85 hover:text-[#8a6a3a]"><Icon name="check" className="h-4 w-4 text-[#b08d57]" />{a.title}</Link></li>
              ))}</ul>
            </div>
          )}
        </div>
        {(l.address || l.mapUrl || (l.hours && l.hours.length > 0)) && (
          <div className="mx-auto mt-8 max-w-6xl px-4 sm:px-6">
            <div className="grid gap-6 rounded-2xl border border-[#14213d]/10 bg-white p-7 md:grid-cols-2">
              <div>
                <h2 className="lp-classic text-2xl font-semibold">{ar ? "عنوان المكتب" : "Office address"}</h2>
                {l.address && <p className="mt-3 flex items-start gap-2 text-[#14213d]/80"><Icon name="pin" className="mt-1 h-4 w-4 shrink-0 text-[#b08d57]" />{[l.address, where].filter(Boolean).join("، ")}</p>}
                {l.mapUrl && <a href={l.mapUrl} target="_blank" rel="noopener noreferrer nofollow" className="mt-3 inline-flex items-center gap-1.5 font-semibold text-[#8a6a3a] underline underline-offset-4">{ar ? "الاتجاهات على الخريطة" : "Directions"}<Icon name="external" className="h-4 w-4" /></a>}
              </div>
              {l.hours && l.hours.length > 0 && (
                <div>
                  <h2 className="lp-classic text-2xl font-semibold">{ar ? "مواعيد العمل" : "Opening hours"}</h2>
                  <ul className="mt-3 space-y-1 text-sm text-[#14213d]/80">
                    {[6, 7, 1, 2, 3, 4, 5].map((d) => {
                      const rows = l.hours!.filter((h) => h.weekday === d);
                      const day = new Intl.DateTimeFormat(ar ? "ar-EG" : "en-GB", { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, d)));
                      return <li key={d} className="flex justify-between gap-3 border-b border-[#14213d]/5 pb-1"><span className="font-semibold">{day}</span><span dir="ltr">{rows.length ? rows.map((r) => `${r.start} – ${r.end}`).join(" · ") : ar ? "مغلق" : "Closed"}</span></li>;
                    })}
                  </ul>
                </div>
              )}
            </div>
          </div>
        )}
        <p className="mx-auto mt-8 max-w-6xl px-4 text-xs text-[#14213d]/55 sm:px-6">{ar ? "تعرض هذه الصفحة البيانات التي ينشرها المكتب على موقعه. لا يضمن أي مكتب نتيجة قضية." : "This page shows what the office publishes on its own site. No office can guarantee an outcome."}</p>
      </section>
      <div className="lp-law-navy border-t border-[#d9b97f]/15">
        <LandingFooter brand={brand} logo={logo} tag={ar ? "دليل المحامين ومكاتب المحاماة في مصر." : "The directory of lawyers and law offices in Egypt."} copyright={brand}
          cols={[{ title: ar ? "الدليل" : "Directory", links: [{ href: dirHref(DIR_ALL, undefined, base), label: ar ? "كل المحامين" : "All lawyers" }, ...(l.place ? [{ href: dirHref(placeKey, undefined, base), label: ar ? `محامون في ${where}` : `Lawyers in ${where}` }] : [])] },
            { title: ar ? "للمحامين" : "For lawyers", links: [{ href: base || "/", label: ar ? "المستشار للمحامين" : "Elmustashar for lawyers" }, { href: "/register?type=LAWYER", label: ar ? "سجّل مكتبك" : "List your office" }] }]} />
      </div>
    </div>
  );
}
