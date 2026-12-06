import { DAYS, hasHours } from "@/lib/hours";
import { currentHost } from "@/lib/backend";
import { coordsOf } from "@/lib/seo/lawyer";
import type { ShopProfile } from "./types";

const SCHEMA_DAY: Record<string, string> = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" };

/**
 * What search engines and Google Maps should know about the shop, from what the owner really entered: name, address, phone, opening hours, map pin, social pages.
 * (Products carry their own Product data on their pages.) Only fields that exist are written.
 */
export async function StoreJsonLd({ p, name, logoId }: { p: ShopProfile; name: string; logoId?: string | null }) {
  const host = await currentHost();
  const origin = `${/^(localhost|127\.)/.test(host) ? "http" : "https"}://${host}`;
  const sameAs = [p.facebookUrl, p.instagramUrl, p.tiktokUrl, p.websiteUrl].filter((u): u is string => !!u && u.startsWith("https://"));
  const pin = coordsOf(p.mapsUrl);
  const hours = hasHours(p.workingHours)
    ? DAYS.flatMap((d) => { const h = p.workingHours?.[d]; return h && !h.closed && SCHEMA_DAY[String(d)] ? [{ "@type": "OpeningHoursSpecification", dayOfWeek: SCHEMA_DAY[String(d)], opens: h.open, closes: h.close }] : []; })
    : [];
  const ld = {
    "@context": "https://schema.org", "@type": "OnlineStore", "@id": `${origin}/#store`, name, url: `${origin}/`,
    description: (p.shortDescription || p.about || "").slice(0, 300) || undefined,
    logo: logoId ? `${origin}/site-icon.png` : undefined, image: p.coverFileId ? `${origin}/api/bff/files/${p.coverFileId}/content?variant=medium` : undefined,
    telephone: p.supportPhone || p.whatsapp || undefined, email: p.supportEmail || undefined,
    address: p.addressText ? { "@type": "PostalAddress", streetAddress: p.addressText, addressCountry: "EG" } : undefined,
    hasMap: p.mapsUrl || undefined, geo: pin ? { "@type": "GeoCoordinates", ...pin } : undefined,
    openingHoursSpecification: hours.length ? hours : undefined, sameAs: sameAs.length ? sameAs : undefined,
    currenciesAccepted: "EGP", paymentAccepted: "Cash",
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />;
}
