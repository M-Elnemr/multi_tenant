import Link from "next/link";
import { notFound } from "next/navigation";
import { renderLnPage } from "@/components/lawyer/templates/render"; // DR-B
import { getT } from "@/lib/i18n-server";
import { whatsappLink } from "@/lib/whatsapp";
import { LawyerLd, areaIntro, lawyerMetadata, lawyerProfile } from "@/lib/seo/lawyer";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ key: string }> };

export async function generateMetadata({ params }: Props) {
  return lawyerMetadata("area", decodeURIComponent((await params).key));
}

export default async function Page({ params }: Props) {
  const key = decodeURIComponent((await params).key);
  const ln = await renderLnPage("areas", { areaKey: key });
  return <><LawyerLd page="area" areaKey={key} />{ln ?? <ClassicArea areaKey={key} />}</>;
}

/**
 * One practice area on the original (single-page) designs, so every office has a real, indexable page per area
 * («محامي القضايا الجنائية في المعادي»): a keyword heading, the office's own text (or a neutral intro), the ways to reach the office and links to the other areas.
 */
async function ClassicArea({ areaKey }: { areaKey: string }) {
  const p = await lawyerProfile();
  if (!p) notFound();
  const area = p.practiceAreas.find((a) => a.key === areaKey);
  if (!area) notFound();
  const { t, locale } = await getT();
  const where = (locale === "ar" ? p.place?.nameAr : p.place?.nameEn) || p.officeCity;
  const name = `${p.title ? p.title + " " : ""}${p.displayName}`;
  const intro = areaIntro(area.key, locale);
  const book = p.bookingEnabled !== false;
  const others = p.practiceAreas.filter((a) => a.key !== area.key);
  return (
    <>
      <section className="lw-hero lw-hero-grain">
        <div className="lw-container relative py-16 md:py-24">
          <nav aria-label="breadcrumb" className="text-sm opacity-75"><Link href="/" className="hover:underline">{name}</Link> <span aria-hidden>/</span> <span>{area.title}</span></nav>
          <p className="lw-eyebrow mt-6">{t("lws.areasEyebrow")}</p>
          <h1 className="lw-display mt-4 max-w-3xl text-[clamp(2rem,5vw,3.6rem)] font-bold leading-[1.1]">
            {where ? t("lws.areaH1In", { area: area.title, place: where }) : t("lws.areaH1", { area: area.title })}
          </h1>
          <p className="mt-5 max-w-2xl text-lg leading-relaxed opacity-85">{area.description || intro || t("lws.areaDefault")}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            {book && <Link href="/book" className="lw-btn">{t("lws.bookCta")} →</Link>}
            {p.whatsapp && <a href={whatsappLink(p.whatsapp, `${t("lws.waHello")} – ${area.title}`)} target="_blank" rel="noopener noreferrer" className="lw-btn lw-btn-ghost">{t("lws.chat")}</a>}
            {p.phone && <a href={`tel:${p.phone}`} className="lw-btn lw-btn-ghost" dir="ltr">{t("lws.call")}</a>}
          </div>
        </div>
      </section>

      <section className="lw-section">
        <div className="lw-container grid gap-12 lg:grid-cols-[1.4fr_1fr]">
          <div>
            {area.description && intro && <p className="text-lg leading-loose">{intro}</p>}
            <h2 className="lw-title mt-2">{t("lws.areaAsk")}</h2>
            <p className="mt-3 leading-relaxed" style={{ color: "var(--lw-mute)" }}>{t("lws.areaAskText")}</p>
            {(p.officeAddress || p.officeCity) && <p className="mt-6">📍 {[p.officeAddress, p.officeCity].filter(Boolean).join("، ")}</p>}
            {p.mapUrl && <a href={p.mapUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-sm font-bold underline underline-offset-4" style={{ color: "var(--lw-accent)" }}>{t("lws.directions")} ↗</a>}
          </div>
          {others.length > 0 && (
            <aside className="lw-card p-6">
              <p className="font-bold">{t("lws.otherAreas")}</p>
              <ul className="mt-4 space-y-2">
                {others.map((a) => <li key={a.key}><Link href={`/areas/${encodeURIComponent(a.key)}`} className="underline-offset-4 hover:underline">{a.title}</Link></li>)}
              </ul>
            </aside>
          )}
        </div>
      </section>
    </>
  );
}
