import Link from "next/link";
import type { ReactNode } from "react";
import { money } from "@/lib/format";
import { IArrow } from "../shared/icons";
import { CountUp, Reveal } from "../shared/motion";
import { initials, type LnArea, type LnCtx } from "../shared/ctx";
import { LcAccordion, LcParallax } from "./fx";

const Arrow = () => <IArrow className="lc-arrow" />;
const nf = (ctx: LnCtx) => new Intl.NumberFormat(ctx.locale === "ar" ? "ar-EG" : "en-GB", { minimumIntegerDigits: 2, useGrouping: false });
const num = (ctx: LnCtx, i: number) => nf(ctx).format(i + 1);
const areaHref = (a: LnArea) => `/areas/${encodeURIComponent(a.key)}`;

/** Dark page opener used by every inner page: breadcrumb, one h1, a line of context. */
function PageHead({ ctx, title, sub, crumb }: { ctx: LnCtx; title: string; sub?: string; crumb?: ReactNode }) {
  return (
    <section className="lc-ph"><div className="lc-wrap">
      <nav className="lc-crumb" aria-label="breadcrumb"><Link href="/">{ctx.t("lnx.home")}</Link><span aria-hidden="true">/</span>{crumb ?? <span aria-current="page">{title}</span>}</nav>
      <h1 className="lc-ent" style={{ "--d": "80ms" } as React.CSSProperties}>{title}</h1>
      {sub && <p className="lc-ent" style={{ "--d": "180ms" } as React.CSSProperties}>{sub}</p>}
    </div></section>
  );
}

function SecHead({ eyebrow, title, light, children }: { eyebrow: string; title: string; light?: boolean; children?: ReactNode }) {
  return (
    <div className={`lc-sh${light ? " lc-sh-l" : ""}`}>
      <Reveal><p className="lc-eye">{eyebrow}</p><h2>{title}</h2></Reveal>
      {children}
    </div>
  );
}

function Cta({ ctx }: { ctx: LnCtx }) {
  const { t, p } = ctx;
  return (
    <section className="lc-sec lc-dark lc-cta"><div className="lc-wrap">
      <Reveal><p className="lc-eye">{t("lws.contactEyebrow")}</p><h2>{t("lws.contactTitle")}</h2><p className="lc-lead">{t("lws.contactText")}</p></Reveal>
      <div className="lc-cta-row">
        {ctx.book && <Link href="/book" className="lc-btn lc-btn-gold">{t("lws.bookCta")}<Arrow /></Link>}
        {ctx.waHref && <a href={ctx.waHref} target="_blank" rel="noopener noreferrer" className="lc-btn lc-btn-line">{t("lws.chat")}</a>}
        {!ctx.book && p.phone && <a href={`tel:${p.phone}`} className="lc-btn lc-btn-gold" dir="ltr">{p.phone}</a>}
      </div>
    </div></section>
  );
}

function Empty({ ctx }: { ctx: LnCtx }) {
  return (
    <div className="lc-wrap"><div className="lc-empty"><i aria-hidden="true" /><h2>{ctx.t("lnx.empty.title")}</h2><p>{ctx.t("lnx.empty.text")}</p>
      {ctx.book && <Link href="/book" className="lc-btn lc-btn-navy">{ctx.t("lws.bookCta")}<Arrow /></Link>}</div></div>
  );
}

function Portrait({ ctx, eager, tall }: { ctx: LnCtx; eager?: boolean; tall?: boolean }) {
  const l = ctx.lawyers[0];
  return (
    <div className={`lc-arch${tall ? " lc-arch-t" : ""}`}>
      {l.photoUrl
        /* eslint-disable-next-line @next/next/no-img-element */
        ? <img src={l.photoUrl} width={640} height={800} alt={`${l.name}${ctx.p.officeCity ? ` – ${ctx.locale === "ar" ? "محامي في" : "lawyer in"} ${ctx.p.officeCity}` : ""}`} loading={eager ? "eager" : "lazy"} decoding="async" {...(eager ? { fetchPriority: "high" as const } : {})} />
        : <span className="lc-arch-mono" aria-hidden="true">{initials(ctx.p.displayName)}</span>}
    </div>
  );
}

/** What the lawyer really provided: figures, bar number, rank, languages. Nothing else is ever shown. */
function creds(ctx: LnCtx) {
  const { t } = ctx; const l = ctx.lawyers[0];
  const out: { k: string; v: string; count?: boolean }[] = ctx.stats.slice(0, 4).map((s) => ({ k: s.label, v: s.value, count: true }));
  if (l.barLevel && out.length < 4) out.push({ k: t("lnx.rank"), v: l.barLevel });
  if (l.barNumber && out.length < 4) out.push({ k: t("lws.barNo"), v: l.barNumber });
  if (l.languages.length && out.length < 4) out.push({ k: t("lws.languages"), v: l.languages.join("، ") });
  return out;
}

function Ledger({ ctx }: { ctx: LnCtx }) {
  const c = creds(ctx);
  if (!c.length) return null;
  return (
    <div className="lc-ledger" data-n={c.length}>{c.map((x, i) => (
      <Reveal key={i} delay={i * 0.08}><div className="lc-cell"><b dir="auto">{x.count ? <CountUp text={x.v} /> : x.v}</b><span>{x.k}</span></div></Reveal>
    ))}</div>
  );
}

/** Practice areas as an index: oversized numerals, a gold rule that draws on hover, a staggered two-column rhythm. */
function AreaIndex({ ctx, areas }: { ctx: LnCtx; areas: LnArea[] }) {
  return (
    <ul className="lc-areas">
      {areas.map((a, i) => (
        <Reveal as="li" key={a.key} delay={Math.min(i, 5) * 0.06}>
          <Link href={areaHref(a)} className="lc-area">
            <span className="lc-area-n">{num(ctx, i)}</span>
            <span className="lc-area-b"><h3>{a.title}</h3><p>{a.description || ctx.t("lws.areaDefault")}</p></span>
            <span className="lc-area-go" aria-hidden="true"><Arrow /></span>
          </Link>
        </Reveal>
      ))}
    </ul>
  );
}

function Services({ ctx, limit }: { ctx: LnCtx; limit?: number }) {
  const { t, locale, currency } = ctx;
  return (
    <div className="lc-svcs">
      {ctx.p.services.slice(0, limit).map((s, i) => {
        const price = s.priceMinor == null ? null : s.priceMinor === 0 ? t("lws.free") : money(s.priceMinor, currency, locale);
        return (
          <Reveal key={s.id} delay={Math.min(i, 4) * 0.06}>
            <article className="lc-svc">
              <div className="lc-svc-t"><h3>{s.name}</h3>{s.description && <p>{s.description}</p>}</div>
              <ul className="lc-svc-m"><li>{t("lws.minutes", { n: s.durationMinutes })}</li><li>{t(`lws.mode.${s.mode}`)}</li></ul>
              <div className="lc-svc-p">{price && <b>{price}</b>}{ctx.book && <Link href={`/book?service=${s.id}`} className="lc-btn lc-btn-line-d">{t("lws.book")}<Arrow /></Link>}</div>
            </article>
          </Reveal>
        );
      })}
    </div>
  );
}

function Steps({ ctx }: { ctx: LnCtx }) {
  const { t } = ctx;
  return (
    <ol className="lc-steps">{[1, 2, 3].map((n) => (
      <Reveal as="li" key={n} delay={n * 0.1}><span className="lc-step-n">{num(ctx, n - 1)}</span><h3>{t(`lws.step${n}`)}</h3><p>{t(`lws.step${n}d`)}</p></Reveal>
    ))}</ol>
  );
}

function Quotes({ ctx, limit, grid }: { ctx: LnCtx; limit?: number; grid?: boolean }) {
  const items = ctx.p.testimonials.slice(0, limit);
  return (
    <div className={grid ? "lc-quotes lc-quotes-g" : "lc-quotes"} tabIndex={grid ? undefined : 0} role={grid ? undefined : "region"} aria-label={grid ? undefined : ctx.t("lws.reviewsTitle")}>
      {items.map((q, i) => (
        <figure key={i} className="lc-quote">
          <blockquote><p>{q.text}</p></blockquote>
          <figcaption><b>{q.name}</b>{q.rating > 0 && <span role="img" aria-label={`${q.rating}/5`}>{"★".repeat(Math.max(0, Math.min(5, q.rating)))}</span>}</figcaption>
        </figure>
      ))}
    </div>
  );
}

function Education({ ctx }: { ctx: LnCtx }) {
  const l = ctx.lawyers[0];
  if (!l.education.length) return null;
  return (
    <div className="lc-edu"><h3>{ctx.t("lnx.education")}</h3>
      <ol>{l.education.map((e, i) => <li key={i}><span dir="ltr">{e.year}</span><div><b>{e.title}</b>{e.place && <small>{e.place}</small>}</div></li>)}</ol>
    </div>
  );
}

function Facts({ ctx }: { ctx: LnCtx }) {
  const { t } = ctx; const l = ctx.lawyers[0];
  const rows: [string, string, boolean?][] = [];
  if (l.barLevel) rows.push([t("lnx.rank"), l.barLevel]);
  if (l.barNumber) rows.push([t("lws.barNo"), l.barNumber, true]);
  if (l.languages.length) rows.push([t("lws.languages"), l.languages.join("، ")]);
  if (l.years > 0) rows.push([t("lws.years"), `${l.years}+`, true]);
  if (!rows.length) return null;
  return <dl className="lc-facts">{rows.map(([k, v, ltr]) => <div key={k}><dt>{k}</dt><dd dir={ltr ? "ltr" : undefined}>{v}</dd></div>)}</dl>;
}

function Hours({ ctx }: { ctx: LnCtx }) {
  return <dl className="lc-hours">{ctx.hours.map((h) => <div key={h.w}><dt>{h.name}</dt><dd dir="ltr">{h.rows.length ? h.rows.join(" · ") : ctx.t("lws.closed")}</dd></div>)}</dl>;
}

function ContactLines({ ctx }: { ctx: LnCtx }) {
  const { t, p } = ctx;
  return (
    <div className="lc-lines">
      {p.phone && <div><b>{t("lnx.phone")}</b><a href={`tel:${p.phone}`} dir="ltr">{p.phone}</a></div>}
      {p.email && <div><b>{t("lnx.email")}</b><a href={`mailto:${p.email}`}>{p.email}</a></div>}
      {ctx.address && <div><b>{t("lnx.address")}</b><span>{ctx.address}</span></div>}
      {p.mapUrl && <div><b>{t("lnx.map")}</b><a href={p.mapUrl} target="_blank" rel="noopener noreferrer" className="lc-gold">{t("lws.directions")}</a></div>}
    </div>
  );
}

export function LcHome({ ctx }: { ctx: LnCtx }) {
  const { t, p } = ctx;
  const l = ctx.lawyers[0];
  const place = [p.officeCity].filter(Boolean).join(" · ");
  return (
    <>
      <section className="lc-hero">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {p.coverUrl && <img className="lc-hero-bg" src={p.coverUrl} alt="" width={1600} height={900} decoding="async" />}
        <i className="lc-orb" aria-hidden="true" />
        <div className="lc-wrap lc-hero-in">
          <div className="lc-hero-t">
            <p className="lc-eye lc-ent" style={{ "--d": "0ms" } as React.CSSProperties}>{[p.barLevel, place].filter(Boolean).join("  ·  ") || t("lws.nav.about")}</p>
            {p.title && <p className="lc-hero-title lc-ent" style={{ "--d": "80ms" } as React.CSSProperties}>{p.title}</p>}
            <h1 className="lc-ent" style={{ "--d": "160ms" } as React.CSSProperties}>{p.displayName}</h1>
            <p className="lc-deck lc-ent" style={{ "--d": "320ms" } as React.CSSProperties}>{p.headline || t("lws.bioDefault")}</p>
            <div className="lc-cta-row lc-ent" style={{ "--d": "460ms" } as React.CSSProperties}>
              {ctx.book && <Link href="/book" className="lc-btn lc-btn-gold">{t("lws.bookCta")}<Arrow /></Link>}
              {p.practiceAreas.length > 0 ? <Link href="/areas" className="lc-btn lc-btn-line">{t("lws.areasEyebrow")}</Link>
                : p.phone ? <a href={`tel:${p.phone}`} className="lc-btn lc-btn-line" dir="ltr">{p.phone}</a> : null}
            </div>
          </div>
          <div className="lc-hero-p lc-ent" style={{ "--d": "240ms" } as React.CSSProperties}>
            <div className="lc-frame"><Portrait ctx={ctx} eager /></div>
            {p.barNumber && <p className="lc-badge"><span>{t("lws.barNo")}</span><b dir="ltr">{p.barNumber}</b></p>}
          </div>
        </div>
        <div className="lc-wrap"><Ledger ctx={ctx} /></div>
      </section>

      {p.practiceAreas.length > 0 && (
        <section className="lc-sec"><div className="lc-wrap">
          <SecHead eyebrow={t("lws.areasEyebrow")} title={t("lws.areasTitle")}><Link href="/areas" className="lc-link">{t("lnx.all")}<Arrow /></Link></SecHead>
          <AreaIndex ctx={ctx} areas={p.practiceAreas.slice(0, 6)} />
        </div></section>
      )}

      <section className="lc-sec lc-ivory2" id="about"><div className="lc-wrap lc-about">
        <Reveal kind="clip" className="lc-about-p">{l.photoUrl ? <LcParallax range={22}><Portrait ctx={ctx} tall /></LcParallax> : <Portrait ctx={ctx} tall />}</Reveal>
        <Reveal className="lc-about-t">
          <p className="lc-eye">{t("lws.aboutEyebrow")}</p>
          <h2>{l.name}</h2>
          <p className="lc-bio">{l.bio || t("lws.bioDefault")}</p>
          <Facts ctx={ctx} />
          <Link href="/about" className="lc-btn lc-btn-line-d">{t("lnx.more")}<Arrow /></Link>
        </Reveal>
      </div></section>

      {p.services.length > 0 && (
        <section className="lc-sec"><div className="lc-wrap">
          <SecHead eyebrow={t("lws.servicesEyebrow")} title={t("lws.servicesTitle")}><Link href="/services" className="lc-link">{t("lnx.all")}<Arrow /></Link></SecHead>
          <Services ctx={ctx} limit={4} />
        </div></section>
      )}

      {ctx.book && (
        <section className="lc-sec lc-dark"><div className="lc-wrap">
          <SecHead light eyebrow={t("lws.bookEyebrow")} title={t("lws.bookSub")} />
          <Steps ctx={ctx} />
        </div></section>
      )}

      {p.testimonials.length > 0 && (
        <section className="lc-sec lc-ivory2"><div className="lc-wrap">
          <SecHead eyebrow={t("lws.reviewsEyebrow")} title={t("lws.reviewsTitle")}><Link href="/reviews" className="lc-link">{t("lnx.all")}<Arrow /></Link></SecHead>
          <Quotes ctx={ctx} limit={6} />
        </div></section>
      )}

      {p.faq.length > 0 && (
        <section className="lc-sec"><div className="lc-wrap lc-faq">
          <SecHead eyebrow={t("lws.faqEyebrow")} title={t("lws.faqTitle")} />
          <LcAccordion items={p.faq.slice(0, 6)} />
        </div></section>
      )}

      <section className="lc-sec lc-dark" id="contact"><div className="lc-wrap lc-ct">
        <Reveal><p className="lc-eye">{t("lws.contactEyebrow")}</p><h2>{t("lws.contactTitle")}</h2><p className="lc-lead">{t("lws.contactText")}</p>
          <ContactLines ctx={ctx} />
          <div className="lc-cta-row">
            {ctx.book && <Link href="/book" className="lc-btn lc-btn-gold">{t("lws.bookCta")}<Arrow /></Link>}
            {ctx.waHref && <a href={ctx.waHref} target="_blank" rel="noopener noreferrer" className="lc-btn lc-btn-line">{t("lws.chat")}</a>}
          </div>
        </Reveal>
        {ctx.hasHours && <Reveal delay={0.1}><div className="lc-panel"><h3>{t("lws.hours")}</h3><Hours ctx={ctx} /></div></Reveal>}
      </div></section>
    </>
  );
}

export function LcAbout({ ctx }: { ctx: LnCtx }) {
  const { t } = ctx; const l = ctx.lawyers[0];
  return (
    <>
      <PageHead ctx={ctx} title={t("lws.nav.about")} sub={ctx.p.headline} />
      <section className="lc-sec"><div className="lc-wrap lc-split">
        <aside className="lc-stick"><Portrait ctx={ctx} tall /><Facts ctx={ctx} /></aside>
        <div>
          <h2 className="lc-name">{l.name}</h2>
          <p className="lc-prose">{l.bio || t("lws.bioDefault")}</p>
          <Education ctx={ctx} />
          <div className="lc-cta-row">{ctx.book && <Link href="/book" className="lc-btn lc-btn-navy">{t("lws.bookCta")}<Arrow /></Link>}</div>
        </div>
      </div></section>
      {ctx.stats.length > 0 && <section className="lc-sec lc-dark lc-tight"><div className="lc-wrap"><Ledger ctx={ctx} /></div></section>}
      <Cta ctx={ctx} />
    </>
  );
}

export function LcTeam({ ctx }: { ctx: LnCtx }) {
  const { t } = ctx;
  return (
    <>
      <PageHead ctx={ctx} title={t("lnx.team.title")} sub={t("lnx.team.sub")} />
      <section className="lc-sec"><div className="lc-wrap lc-team">
        {ctx.lawyers.map((l, i) => (
          <Reveal key={l.key} className="lc-member">
            <Portrait ctx={ctx} tall />
            <div><h2>{l.name}</h2>{l.role && <p className="lc-eye">{l.role}</p>}
              {l.bio && <p className="lc-bio lc-clamp">{l.bio}</p>}
              {l.languages.length > 0 && <ul className="lc-tags">{l.languages.map((x) => <li key={x}>{x}</li>)}</ul>}
              <Link href="/about" className="lc-btn lc-btn-line-d" data-i={i}>{t("lnx.more")}<Arrow /></Link></div>
          </Reveal>
        ))}
      </div></section>
      <Cta ctx={ctx} />
    </>
  );
}

export function LcAreas({ ctx }: { ctx: LnCtx }) {
  const { t, p } = ctx;
  return (
    <>
      <PageHead ctx={ctx} title={t("lws.areasEyebrow")} sub={t("lws.areasTitle")} />
      <section className="lc-sec">{p.practiceAreas.length === 0 ? <Empty ctx={ctx} /> : <div className="lc-wrap"><AreaIndex ctx={ctx} areas={p.practiceAreas} /></div>}</section>
      <Cta ctx={ctx} />
    </>
  );
}

export function LcAreaDetail({ ctx, area, index }: { ctx: LnCtx; area: LnArea; index: number }) {
  const { t, p } = ctx;
  const others = p.practiceAreas.filter((a) => a.key !== area.key);
  return (
    <>
      <PageHead ctx={ctx} title={area.title} sub={area.description || t("lws.areaDefault")}
        crumb={<><Link href="/areas">{t("lws.areasEyebrow")}</Link><span aria-hidden="true">/</span><span aria-current="page">{num(ctx, index)}</span></>} />
      <section className="lc-sec"><div className="lc-wrap lc-split lc-split-r">
        <div>
          <p className="lc-eye">{t("lws.areaAsk")}</p>
          <p className="lc-prose">{area.description || t("lws.areaDefault")}</p>
          <div className="lc-panel lc-panel-l">
            <h2>{t("lnx.area.cta")}</h2><p>{t("lws.areaAskText")}</p>
            <div className="lc-cta-row">
              {ctx.book && <Link href="/book" className="lc-btn lc-btn-navy">{t("lws.bookCta")}<Arrow /></Link>}
              {ctx.waHref && <a href={ctx.waHref} target="_blank" rel="noopener noreferrer" className="lc-btn lc-btn-line-d">{t("lws.chat")}</a>}
            </div>
          </div>
          {p.services.length > 0 && <div className="lc-sub"><h2>{t("lws.servicesEyebrow")}</h2><Services ctx={ctx} limit={3} /></div>}
          {p.faq.length > 0 && <div className="lc-sub"><h2>{t("lws.faqTitle")}</h2><LcAccordion items={p.faq.slice(0, 4)} /></div>}
        </div>
        <aside className="lc-stick">
          <div className="lc-who"><Portrait ctx={ctx} /><p><b>{ctx.name}</b>{ctx.lawyers[0].barLevel}</p></div>
          {others.length > 0 && <><p className="lc-eye" style={{ marginBlockStart: 36 }}>{t("lnx.otherAreas")}</p>
            <nav className="lc-side" aria-label={t("lnx.otherAreas")}>{others.slice(0, 8).map((a) => <Link key={a.key} href={areaHref(a)}><span>{a.title}</span><Arrow /></Link>)}</nav></>}
        </aside>
      </div></section>
    </>
  );
}

export function LcServices({ ctx }: { ctx: LnCtx }) {
  const { t, p } = ctx;
  return (
    <>
      <PageHead ctx={ctx} title={t("lws.servicesEyebrow")} sub={t("lws.servicesTitle")} />
      <section className="lc-sec">{p.services.length === 0 ? <Empty ctx={ctx} /> : <div className="lc-wrap"><Services ctx={ctx} /></div>}</section>
      {ctx.book && <section className="lc-sec lc-dark"><div className="lc-wrap"><SecHead light eyebrow={t("lws.bookEyebrow")} title={t("lws.bookSub")} /><Steps ctx={ctx} /></div></section>}
      <Cta ctx={ctx} />
    </>
  );
}

export function LcContact({ ctx }: { ctx: LnCtx }) {
  const { t } = ctx;
  return (
    <>
      <PageHead ctx={ctx} title={t("lws.contactEyebrow")} sub={t("lws.contactTitle")} />
      <section className="lc-sec"><div className="lc-wrap lc-ct lc-ct-l">
        <div className="lc-panel lc-panel-l"><h2>{t("lnx.office")}</h2><ContactLines ctx={ctx} />
          <div className="lc-cta-row">
            {ctx.book && <Link href="/book" className="lc-btn lc-btn-navy">{t("lws.bookCta")}<Arrow /></Link>}
            {ctx.waHref && <a href={ctx.waHref} target="_blank" rel="noopener noreferrer" className="lc-btn lc-btn-line-d">{t("lws.chat")}</a>}
          </div>
        </div>
        <div className="lc-panel lc-panel-l"><h2>{t("lws.hours")}</h2>{ctx.hasHours ? <Hours ctx={ctx} /> : <p>{t("lws.closed")}</p>}</div>
      </div></section>
    </>
  );
}

export function LcFaq({ ctx }: { ctx: LnCtx }) {
  const { t, p } = ctx;
  return (
    <>
      <PageHead ctx={ctx} title={t("lws.faqEyebrow")} sub={t("lws.faqTitle")} />
      <section className="lc-sec">{p.faq.length === 0 ? <Empty ctx={ctx} /> : <div className="lc-wrap lc-narrow"><LcAccordion items={p.faq} /></div>}</section>
      <Cta ctx={ctx} />
    </>
  );
}

export function LcReviews({ ctx }: { ctx: LnCtx }) {
  const { t, p } = ctx;
  return (
    <>
      <PageHead ctx={ctx} title={t("lws.reviewsEyebrow")} sub={t("lws.reviewsTitle")} />
      <section className="lc-sec">{p.testimonials.length === 0 ? <Empty ctx={ctx} /> : <div className="lc-wrap"><Quotes ctx={ctx} grid /></div>}</section>
      <Cta ctx={ctx} />
    </>
  );
}
