import type { Metadata } from "next";
import { cache } from "react";
import { backendJson, currentHost } from "@/lib/backend";
import { getLocale } from "@/lib/i18n-server";
import type { Locale } from "@/lib/i18n";
import type { LawyerSite } from "@/app/t-lawyer/(site)/types";
import { lawyerOf } from "@/lib/seo/directory";

/**
 * SEO for every law office website (t-lawyer): one title / description / canonical per page, Open Graph + Twitter, and schema.org JSON-LD
 * (LegalService + the lawyer as a Person, FAQPage, BreadcrumbList, Service per practice area). Everything comes from the office's real public
 * profile — nothing is invented (no ratings: Google penalises self-made review stars).
 */

export type LawyerPage = "home" | "about" | "team" | "areas" | "area" | "services" | "faq" | "reviews" | "contact" | "book" | "track";

/** One backend call per request, shared by generateMetadata, the page and the JSON-LD. */
export const lawyerProfile = cache(() => backendJson<LawyerSite>("/lawyer/public/profile").catch(() => null));

/** The address search engines should index: the verified custom domain, else the sub-domain, else the host the visitor used. */
export async function lawyerBase(p: LawyerSite | null): Promise<string> {
  const host = p?.canonicalHost || (await currentHost());
  return `${/^(localhost|127\.)/.test(host) ? "http" : "https"}://${host}`;
}

const PATH: Record<Exclude<LawyerPage, "area">, string> = { home: "/", about: "/about", team: "/team", areas: "/areas", services: "/services", faq: "/faq", reviews: "/reviews", contact: "/contact", book: "/book", track: "/booking" };

/** Short neutral intros per practice area, used when the office wrote no description (never promises results). */
export const AREA_INTRO: Record<string, { ar: string; en: string }> = {
  criminal: { ar: "تمثيل ودفاع في القضايا الجنائية والجنح أمام النيابة والمحاكم، من التحقيق الأول حتى الحكم والطعن عليه.", en: "Defence and representation in criminal and misdemeanour cases before the prosecution and the courts, from the first interrogation to judgment and appeal." },
  family: { ar: "قضايا الأحوال الشخصية: الطلاق والخلع والنفقة والحضانة والرؤية وإثبات النسب، بتعامل يحفظ الخصوصية.", en: "Personal status matters: divorce, khul', alimony, custody, visitation and paternity, handled with full discretion." },
  civil: { ar: "الدعاوى المدنية والتعويضات ونزاعات الالتزامات والديون، ومتابعة الدعوى في كل درجات التقاضي.", en: "Civil lawsuits, compensation claims and disputes over obligations and debts, followed through every level of court." },
  commercial: { ar: "تأسيس الشركات وعقودها والنزاعات التجارية والشيكات والإفلاس، مع استشارات مستمرة لأصحاب الأعمال.", en: "Company formation and contracts, commercial disputes, cheques and bankruptcy, with ongoing advice for business owners." },
  labour: { ar: "قضايا العمل والعمال: الفصل التعسفي والمستحقات والتأمينات الاجتماعية وعقود العمل.", en: "Employment matters: unfair dismissal, end-of-service dues, social insurance and employment contracts." },
  real_estate: { ar: "عقود البيع والإيجار وتسجيل العقارات وصحة التوقيع والنزاعات بين الملاك والمستأجرين.", en: "Sale and lease contracts, property registration, signature validation and landlord–tenant disputes." },
  administrative: { ar: "الطعون أمام مجلس الدولة والقضاء الإداري: قرارات الجهات الحكومية والتعويض عنها وقضايا الموظفين.", en: "Challenges before the State Council and administrative courts: government decisions, compensation and civil-servant cases." },
  economic: { ar: "قضايا المحاكم الاقتصادية وجرائم الأموال العامة والإنترنت والضرائب والجمارك.", en: "Economic court cases: public funds, cyber crime, tax and customs offences." },
  inheritance: { ar: "حصر الإرث وتوزيع التركات وإعلام الوراثة وقسمة الأملاك بين الورثة.", en: "Inheritance certificates, estate distribution and dividing property between heirs." },
  contracts: { ar: "صياغة ومراجعة العقود بأنواعها وتنبيهك إلى البنود التي تحتاج إلى تعديل قبل التوقيع.", en: "Drafting and reviewing all kinds of contracts, flagging the clauses that need changes before you sign." },
  intellectual_property: { ar: "تسجيل العلامات التجارية وحقوق المؤلف وبراءات الاختراع والدفاع عنها ضد التقليد.", en: "Registering trademarks, copyright and patents, and defending them against infringement." },
  tax: { ar: "النزاعات الضريبية والطعن على تقديرات مصلحة الضرائب ولجان الطعن والتسويات.", en: "Tax disputes, challenging tax assessments, appeal committees and settlements." },
  arbitration: { ar: "التحكيم التجاري والوساطة لفض المنازعات خارج المحاكم بسرعة وسرية.", en: "Commercial arbitration and mediation to settle disputes outside court, quickly and confidentially." },
  cassation: { ar: "إعداد مذكرات الطعن بالنقض أمام محكمة النقض في القضايا المدنية والجنائية.", en: "Preparing cassation appeals before the Court of Cassation in civil and criminal cases." },
  other: { ar: "استشارات قانونية في موضوعات أخرى؛ تواصل مع المكتب لمعرفة إن كانت قضيتك ضمن اختصاصه.", en: "Legal advice on other matters; contact the office to check whether your case is within its practice." },
};

export const areaIntro = (key: string, locale: Locale) => AREA_INTRO[key]?.[locale === "ar" ? "ar" : "en"] ?? "";

const clip = (s: string, n = 158) => { const t = (s || "").replace(/\s+/g, " ").trim(); return t.length <= n ? t : t.slice(0, n).replace(/\s+\S*$/, "") + "…"; };

function names(p: LawyerSite, locale: Locale) {
  const name = `${p.title ? p.title + " " : ""}${p.displayName}`;
  const where = (locale === "ar" ? p.place?.nameAr : p.place?.nameEn) || p.officeCity || "";
  return { name, where };
}

const noHamza = (s: string) => s.replace(/[أإآ]/g, "ا").replace(/ة(?=\s|$)/g, "ه");

/**
 * The ways people search for a lawyer by name: «المستشار أحمد الحسيني», «المحامي أحمد الحسيني», «أحمد الحسيني المحامي بالزقازيق»,
 * with and without the third name and with and without hamza. Only built from the lawyer's own title and name (nothing invented).
 */
export function nameForms(p: LawyerSite, where = "") {
  const full = p.displayName.trim().replace(/\s+/g, " ");
  const short = full.split(" ").slice(0, 2).join(" ");
  const honor = (p.title || "").trim();
  const forms = [
    honor ? `${honor} ${short}` : "", honor ? `${honor} ${full}` : "",
    `المحامي ${short}`, `المحامي ${full}`, `${short} المحامي`,
    where ? `${short} المحامي ب${where}` : "", where ? `${short} محامي ${where}` : "",
  ].filter(Boolean);
  const all = [...forms, ...forms.map(noHamza)];
  return { full, short, honor, forms, alternateNames: [...new Set(all)].filter((f) => f !== `${honor ? honor + " " : ""}${full}`) };
}

/** Title + description + canonical + social tags for one page of a law office website. */
export async function lawyerMetadata(page: LawyerPage, areaKey?: string): Promise<Metadata> {
  const p = await lawyerProfile();
  if (!p) return {};
  const locale = await getLocale();
  const ar = locale === "ar";
  const base = await lawyerBase(p);
  const { name, where } = names(p, locale);
  const lawyerIn = where ? (ar ? `محامي في ${where}` : `Lawyer in ${where}`) : ar ? "محامي" : "Lawyer";
  const topAreas = p.practiceAreas.slice(0, 2).map((a) => a.title).filter(Boolean).join(ar ? " و" : " & ");
  const bioLine = p.headline || p.bio;
  let title = "", description = "", path = "/";
  switch (page) {
    case "area": {
      const a = p.practiceAreas.find((x) => x.key === areaKey);
      if (!a) return {};
      path = `/areas/${encodeURIComponent(a.key)}`;
      title = ar ? `محامي ${a.title}${where ? ` في ${where}` : ""} | ${name}` : `${a.title} lawyer${where ? ` in ${where}` : ""} | ${name}`;
      description = a.description || areaIntro(a.key, locale) || bioLine;
      break;
    }
    case "home": {
      // both ways people search the name in the title: «المستشار أحمد الحسيني | المحامي أحمد الحسيني بالزقازيق»;
      // the specialty and the phone go in the description («محامي جنائي بالزقازيق … للتواصل»)
      const f = nameForms(p, where);
      const role = lawyerOf(p.practiceAreas[0]?.key, ar);
      if (ar) {
        title = f.honor && f.honor !== "المحامي"
          ? `${f.honor} ${f.short} | المحامي ${f.short}${where ? ` ب${where}` : ""}`
          : `المحامي ${f.full} – ${role}${where ? ` ب${where}` : ""}`;
      } else title = `${name} – ${role}${where ? ` in ${where}` : ""}`;
      const contact = p.phone ? (ar ? ` للتواصل: ${p.phone}` : ` Call ${p.phone}`) : "";
      description = ar
        ? `المحامي ${f.full}${where ? ` ب${where}` : ""}${f.honor && f.honor !== "المحامي" ? ` (${f.honor} ${f.short})` : ""} – ${role}${topAreas ? `: ${topAreas}` : ""}.${contact}`
        : (bioLine ? clip(bioLine, 120) : `${name}, ${lawyerIn}.`) + contact;
      break;
    }
    case "about": { const f = nameForms(p, where); title = ar ? `عن ${name} – المحامي ${f.short}${where ? ` ب${where}` : ""}` : `About ${name} – ${lawyerIn}`; description = p.bio || bioLine; break; }
    case "team": title = ar ? `فريق المكتب | ${name}` : `Our team | ${name}`; description = bioLine; break;
    case "areas": title = ar ? `مجالات العمل | ${name}` : `Practice areas | ${name}`; description = p.practiceAreas.map((a) => a.title).join(ar ? "، " : ", ") || bioLine; break;
    case "services": title = ar ? `الخدمات القانونية والاستشارات | ${name}` : `Legal services & consultations | ${name}`; description = p.services.map((s) => s.name).join(ar ? "، " : ", ") || bioLine; break;
    case "faq": title = ar ? `أسئلة شائعة | ${name}` : `FAQ | ${name}`; description = p.faq.map((f) => f.q).join(" ") || bioLine; break;
    case "reviews": title = ar ? `آراء الموكلين | ${name}` : `Client reviews | ${name}`; description = bioLine; break;
    case "contact": title = ar ? `العنوان ومواعيد العمل | ${name}` : `Address & opening hours | ${name}`; description = [p.officeAddress, p.officeCity, p.phone].filter(Boolean).join(" · ") || bioLine; break;
    case "book": title = ar ? `احجز استشارة مع ${name}` : `Book a consultation with ${name}`; description = ar ? `اختر الخدمة والموعد المناسب واحجز مع ${name} أونلاين.` : `Choose a service and a time and book with ${name} online.`; break;
    case "track": return { title: { absolute: ar ? `متابعة الحجز | ${name}` : `Track a booking | ${name}` }, robots: { index: false, follow: true } };
  }
  if (page !== "area") path = PATH[page];
  // the original (single-page) designs send these routes to a section of the home page: never index them, point search engines home
  if (!p.template?.startsWith("ln-") && ["about", "team", "areas", "services", "faq", "reviews", "contact"].includes(page))
    return { title: { absolute: title }, robots: { index: false, follow: true }, alternates: { canonical: `${base}/` } };
  const url = `${base}${path}`;
  const image = p.coverUrl || p.photoUrl || undefined;
  const abs = (u?: string) => (u && u.startsWith("/") ? `${base}${u}` : u);
  description = clip(description);
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: url },
    openGraph: { type: page === "about" || page === "home" ? "profile" : "website", url, title, description, siteName: name, locale: ar ? "ar_EG" : "en_US", images: image ? [{ url: abs(image)! }] : undefined },
    twitter: { card: image ? "summary_large_image" : "summary", title, description, images: image ? [abs(image)!] : undefined },
  };
}

/** The pin of a Google Maps link when it carries one («…/@30.04,31.23,17z», «!3d30.04!4d31.23», «?q=30.04,31.23»): lets Google Maps and local search place the office exactly. */
export function coordsOf(url?: string | null): { latitude: number; longitude: number } | null {
  if (!url) return null;
  const m = /@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/.exec(url) ?? /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/.exec(url) ?? /[?&](?:q|ll|query)=(-?\d{1,2}\.\d+)(?:,|%2C)(-?\d{1,3}\.\d+)/.exec(url);
  if (!m) return null;
  const latitude = Number(m[1]), longitude = Number(m[2]);
  return Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 ? { latitude, longitude } : null;
}

/** schema.org day names; the profile's weekday is 1 = Monday … 7 = Sunday (ISO). */
const DAY = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** The structured data for one page. The office itself is described on every page with a stable @id so search engines join them. */
export async function lawyerJsonLd(page: LawyerPage, areaKey?: string): Promise<object[]> {
  const p = await lawyerProfile();
  if (!p) return [];
  const locale = await getLocale();
  const ar = locale === "ar";
  const base = await lawyerBase(p);
  const { name, where } = names(p, locale);
  const abs = (u?: string | null) => (u ? (u.startsWith("/") ? `${base}${u}` : u) : undefined);
  const sameAs = [...Object.values(p.social ?? {}).filter((v) => typeof v === "string" && v.startsWith("https://")), ...(p.directoryUrl ? [p.directoryUrl] : [])];
  const officeId = `${base}/#office`, personId = `${base}/#lawyer`;
  const out: object[] = [];
  out.push({
    "@context": "https://schema.org", "@type": "LegalService", "@id": officeId, name, alternateName: nameForms(p, where).alternateNames, url: `${base}/`,
    description: clip(p.headline || p.bio, 300) || undefined, image: abs(p.coverUrl || p.photoUrl), logo: abs(p.photoUrl),
    telephone: p.phone || undefined, email: p.email || undefined,
    address: p.officeAddress || p.officeCity ? { "@type": "PostalAddress", streetAddress: p.officeAddress || undefined, addressLocality: p.officeCity || where || undefined, addressRegion: p.place?.nameAr || undefined, addressCountry: "EG" } : undefined,
    hasMap: p.mapUrl || undefined,
    geo: coordsOf(p.mapUrl) ? { "@type": "GeoCoordinates", ...coordsOf(p.mapUrl)! } : undefined,
    areaServed: where ? { "@type": "City", name: where } : { "@type": "Country", name: ar ? "مصر" : "Egypt" },
    knowsAbout: p.practiceAreas.map((a) => a.title).filter(Boolean),
    openingHoursSpecification: p.hours.length ? p.hours.map((h) => ({ "@type": "OpeningHoursSpecification", dayOfWeek: DAY[h.weekday], opens: h.start.slice(0, 5), closes: h.end.slice(0, 5) })) : undefined,
    sameAs: sameAs.length ? sameAs : undefined,
    founder: { "@id": personId },
    potentialAction: p.bookingEnabled !== false ? { "@type": "ReserveAction", target: `${base}/book`, name: ar ? "احجز استشارة" : "Book a consultation" } : undefined,
  });
  if (page === "home") out.push({ "@context": "https://schema.org", "@type": "WebSite", "@id": `${base}/#website`, name, alternateName: nameForms(p, where).alternateNames, url: `${base}/`, inLanguage: locale });
  if (page === "home" || page === "about") out.push({
    "@context": "https://schema.org", "@type": "Person", "@id": personId, name: p.displayName, alternateName: nameForms(p, where).alternateNames, honorificPrefix: p.title || undefined, jobTitle: ar ? "محامٍ" : "Lawyer",
    description: clip(p.bio, 300) || undefined, image: abs(p.photoUrl), worksFor: { "@id": officeId }, knowsLanguage: p.languages.length ? p.languages : undefined,
    url: `${base}/`, sameAs: p.directoryUrl ? [p.directoryUrl] : undefined, knowsAbout: p.practiceAreas.map((a) => a.title).filter(Boolean), telephone: p.phone || undefined,
    hasCredential: p.barLevel ? { "@type": "EducationalOccupationalCredential", credentialCategory: ar ? "قيد نقابة المحامين" : "Bar admission", name: p.barLevel } : undefined,
    alumniOf: p.education.length ? p.education.map((e) => ({ "@type": "EducationalOrganization", name: e.place || e.title })) : undefined,
  });
  if ((page === "home" || page === "faq") && p.faq.length) out.push({
    "@context": "https://schema.org", "@type": "FAQPage", mainEntity: p.faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  });
  if (page !== "home" && page !== "track") {
    const crumbs: { name: string; url: string }[] = [{ name: ar ? "الرئيسية" : "Home", url: `${base}/` }];
    const label: Record<string, string> = ar
      ? { about: "عن المكتب", team: "الفريق", areas: "مجالات العمل", services: "الخدمات", faq: "أسئلة شائعة", reviews: "آراء الموكلين", contact: "تواصل معنا", book: "احجز استشارة" }
      : { about: "About", team: "Team", areas: "Practice areas", services: "Services", faq: "FAQ", reviews: "Reviews", contact: "Contact", book: "Book" };
    if (page === "area") {
      const a = p.practiceAreas.find((x) => x.key === areaKey);
      crumbs.push({ name: label.areas, url: `${base}/areas` });
      if (a) {
        crumbs.push({ name: a.title, url: `${base}/areas/${encodeURIComponent(a.key)}` });
        out.push({ "@context": "https://schema.org", "@type": "Service", serviceType: a.title, name: ar ? `محامي ${a.title}` : `${a.title} lawyer`, description: a.description || areaIntro(a.key, locale), provider: { "@id": officeId }, areaServed: where || undefined, url: `${base}/areas/${encodeURIComponent(a.key)}` });
      }
    } else crumbs.push({ name: label[page], url: `${base}${PATH[page]}` });
    out.push({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: c.url })) });
  }
  return out;
}

/** <script type="application/ld+json"> with `<` escaped so profile text can never close the tag. */
export function JsonLd({ data }: { data: object | object[] }) {
  if (Array.isArray(data) && !data.length) return null;
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}

/** Server component: the JSON-LD of one law-office page. */
export async function LawyerLd({ page, areaKey }: { page: LawyerPage; areaKey?: string }) {
  return <JsonLd data={await lawyerJsonLd(page, areaKey)} />;
}
