import Link from "next/link";
import RootNotFound from "@/app/not-found";
import { buildLnCtx } from "@/components/lawyer/templates/shared/ctx";

/** A missing page of a law office's site: branded like the office's design when it is on LEGACY, NOIR, ATELIER or IMPERIUM, the platform's plain 404 otherwise. */
export default async function SiteNotFound() {
  const ctx = await buildLnCtx();
  if (!ctx || !ctx.isLn || (ctx.id !== "ln-legacy" && ctx.id !== "ln-noir" && ctx.id !== "ln-atelier" && ctx.id !== "ln-imperium" && ctx.id !== "ln-monument")) return <RootNotFound />;
  const { t } = ctx;
  if (ctx.id === "ln-monument") return (
    <section className="mn-nf"><div className="mn-wrap">
      <p className="mn-nf-n" aria-hidden="true">404</p>
      <h1>{t("common.notFound")}</h1>
      <div className="mn-cta-row">
        <Link href="/" className="mn-cta"><span>{t("lnx.home")}</span></Link>
        {ctx.p.practiceAreas.length > 0 && <Link href="/areas" className="mn-ghost"><span>{t("lws.areasEyebrow")}</span></Link>}
      </div>
    </div></section>
  );
  if (ctx.id === "ln-imperium") return (
    <section className="im-nf"><div className="im-wrap">
      <p className="im-nf-n" aria-hidden="true">404</p>
      <h1>{t("common.notFound")}</h1>
      <div className="im-cta-row">
        <Link href="/" className="im-btn"><span>{t("lnx.home")}</span></Link>
        {ctx.p.practiceAreas.length > 0 && <Link href="/areas" className="im-btn im-btn-line"><span>{t("lws.areasEyebrow")}</span></Link>}
      </div>
    </div></section>
  );
  if (ctx.id === "ln-atelier") return (
    <section className="at-nf"><div className="at-wrap">
      <p className="at-nf-n" aria-hidden="true">404</p>
      <h1>{t("common.notFound")}</h1>
      <div className="at-cta-row">
        <Link href="/" className="at-btn"><span>{t("lnx.home")}</span></Link>
        {ctx.p.practiceAreas.length > 0 && <Link href="/areas" className="at-btn at-btn-line"><span>{t("lws.areasEyebrow")}</span></Link>}
      </div>
    </div></section>
  );
  if (ctx.id === "ln-noir") return (
    <section className="nx-nf"><div className="nx-wrap">
      <p className="nx-nf-n" aria-hidden="true">404</p>
      <h1>{t("common.notFound")}</h1>
      <div className="nx-cta-row">
        <Link href="/" className="nx-btn nx-btn-gold"><span>{t("lnx.home")}</span></Link>
        {ctx.p.practiceAreas.length > 0 && <Link href="/areas" className="nx-btn nx-btn-ghost"><span>{t("lws.areasEyebrow")}</span></Link>}
      </div>
    </div></section>
  );
  return (
    <section className="lc-sec lc-dark lc-nf"><div className="lc-wrap">
      <p className="lc-nf-n" aria-hidden="true">404</p>
      <h1>{t("common.notFound")}</h1>
      <div className="lc-cta-row">
        <Link href="/" className="lc-btn lc-btn-gold">{t("lnx.home")}</Link>
        {ctx.p.practiceAreas.length > 0 && <Link href="/areas" className="lc-btn lc-btn-line">{t("lws.areasEyebrow")}</Link>}
      </div>
    </div></section>
  );
}
