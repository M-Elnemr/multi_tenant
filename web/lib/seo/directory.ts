/**
 * The public lawyer directory on the platform site: /mohami/{place} and /mohami/{place}/{area} («محامي جنائي في المعادي»).
 * Everything that names the directory's address lives here, so moving it to the dedicated lawyers domain later is one change here plus a 301
 * of every old URL to the same path on the new host (and «Change of address» in Search Console).
 */
export const DIR_BASE = "/mohami";
/** The lawyers' own domain (env LAWYER_DOMAIN, e.g. elmustashar.net): there the directory sits at the root (/{place}/{area}). */
export const LAWYER_DOMAIN = (process.env.LAWYER_DOMAIN ?? "").toLowerCase();
export const isLawyerSiteHost = (host: string) => !!LAWYER_DOMAIN && [LAWYER_DOMAIN, `www.${LAWYER_DOMAIN}`].includes(host.toLowerCase().replace(/:\d+$/, ""));
/** The directory's base path on this host: "" on the lawyers' site, "/mohami" on the platform site. */
export const dirBaseFor = (host: string) => (isLawyerSiteHost(host) ? "" : DIR_BASE);
/** The place key meaning "all of Egypt". */
export const DIR_ALL = "egypt";

export type DirPlace = { key: string; nameAr: string; nameEn: string; parent: string | null; n?: number };
export type DirArea = { key: string; nameAr: string; nameEn: string; icon?: string; n?: number };
export type DirFilters = { total: number; places: DirPlace[]; areas: DirArea[]; combos: { place: string; area: string; n: number }[]; updatedAt: string | null };
export type DirCatalog = { places: DirPlace[]; areas: DirArea[] };
export type DirLawyer = {
  slug: string; name: string; displayName?: string; title?: string; headline: string; bio: string; photoUrl: string | null; barLevel: string; barListed: boolean; yearsExperience: number;
  city: string; place: { key: string; nameAr: string; nameEn: string } | null; areas: { key: string; title: string }[];
  phone: string; whatsapp: string; bookingEnabled: boolean; baseUrl: string;
};

export const dirHref = (place: string = DIR_ALL, area?: string, base: string = DIR_BASE) => `${base}/${place}${area ? `/${area}` : ""}`;
export const profileHref = (slug: string, base: string = DIR_BASE) => `${base}/p/${encodeURIComponent(slug)}`;

/** Short area names for headings («محامي جنائي» reads better than «محامي القضايا الجنائية»); unknown keys fall back to the catalog name. */
const SHORT: Record<string, { ar: string; en: string }> = {
  criminal: { ar: "جنائي", en: "criminal" }, family: { ar: "أحوال شخصية", en: "family" }, civil: { ar: "مدني", en: "civil" },
  commercial: { ar: "تجاري وشركات", en: "commercial" }, labour: { ar: "عمالي", en: "labour" }, real_estate: { ar: "عقارات وإيجارات", en: "real estate" },
  administrative: { ar: "مجلس الدولة", en: "administrative" }, economic: { ar: "اقتصادي", en: "economic crimes" }, inheritance: { ar: "مواريث", en: "inheritance" },
  contracts: { ar: "عقود", en: "contracts" }, intellectual_property: { ar: "ملكية فكرية", en: "intellectual property" }, tax: { ar: "ضرائب", en: "tax" },
  company_formation: { ar: "تأسيس شركات", en: "company formation" }, arbitration: { ar: "تحكيم", en: "arbitration" }, cassation: { ar: "نقض", en: "cassation" }, other: { ar: "", en: "" },
};
/** «محامي جنائي» style words for a practice-area key (empty for unknown/custom keys). */
export const lawyerOf = (key: string | undefined, ar: boolean) => (key && SHORT[key] && SHORT[key].ar ? (ar ? `محامي ${SHORT[key].ar}` : `${SHORT[key].en} lawyer`) : ar ? "محامي" : "Lawyer");
export const areaShort = (a: DirArea, ar: boolean) => (ar ? SHORT[a.key]?.ar ?? a.nameAr : SHORT[a.key]?.en ?? a.nameEn);
