import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { money } from "@/lib/format";
import { IArrow } from "../shared/icons";
import { CountUp, Reveal } from "../shared/motion";
import { initials, type LnArea, type LnCtx } from "../shared/ctx";
import { MnAccordion, MnBeam, MnParallax, MnQuotes } from "./fx";
import { MnName } from "./parts";

const Arrow = () => <IArrow className="mn-arrow" />;
const nf = (ctx: LnCtx) => new Intl.NumberFormat(ctx.locale === "ar" ? "ar-EG" : "en-GB", { minimumIntegerDigits: 2, useGrouping: false });
const num = (ctx: LnCtx, i: number) => nf(ctx).format(i + 1);
const areaHref = (a: LnArea) => `/areas/${encodeURIComponent(a.key)}`;
const d = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;
const paras = (s: string) => s.split(/\n{2,}/).map((x) => x.trim()).filter(Boolean);
/** The default hero picture shipped with the design (a bronze Lady Justice, free licence, see public/theme-assets/CREDITS.md). A lawyer's own cover photo always wins. */
const HERO = "/theme-assets/monument-hero.jpg";

/** Only what the lawyer really provided. */
function creds(ctx: LnCtx) {
  const { t } = ctx; const l = ctx.lawyers[0];
  const out: { k: string; v: string; count?: boolean }[] = ctx.stats.slice(0, 4).map((s) => ({ k: s.label, v: s.value, count: true }));
  if (l.barLevel && out.length < 4) out.push({ k: t("lnx.rank"), v: l.barLevel });
  if (l.barNumber && out.length < 4) out.push({ k: t("lws.barNo"), v: l.barNumber });
  if (l.languages.length && out.length < 4) out.push({ k: t("lws.languages"), v: l.languages.join("، ") });
  return out;
}

/** Credentials as one hairline of quiet cells. */
function Dock({ ctx }: { ctx: LnCtx }) {
  const c = creds(ctx);
  if (!c.length) return null;
  return (
    <dl className="mn-dock" data-n={c.length}>
      {c.map((x, i) => <div key={i} className="mn-c"><dt className="mn-l">{x.k}</dt><dd className="mn-v" dir="auto">{x.count ? <CountUp text={x.v} /> : x.v}</dd><span className="mn-n" aria-hidden="true">{num(ctx, i)}</span></div>)}
    </dl>
  );
}

/** Opener of every inner page: breadcrumb, one headline, a bronze hairline that draws itself. */
function Head({ ctx, title, sub, crumb }: { ctx: LnCtx; title: string; sub?: string; crumb?: ReactNode }) {
  return (
    <section className="mn-ph">
      <div className="mn-wrap">
        <nav className="mn-crumb" aria-label="breadcrumb"><Link href="/">{ctx.t("lnx.home")}</Link><span aria-hidden="true">/</span>{crumb ?? <span aria-current="page">{title}</span>}</nav>
        <h1 className="mn-ph-h">{title}</h1>
        {sub && <p className="mn-ph-s mn-ent" style={d(300)}>{sub}</p>}
        <i className="mn-hair" aria-hidden="true" />
      </div>
    </section>
  );
}

function Chapter({ n, eyebrow, title, children }: { n: string; eyebrow: string; title: string; children?: ReactNode }) {
  return (
    <Reveal className="mn-ch">
      <p className="mn-ch-e"><span>{n}</span>{eyebrow}</p>
      <h2>{title}</h2>
      {children}
    </Reveal>
  );
}

function Empty({ ctx }: { ctx: LnCtx }) {
  return (
    <div className="mn-wrap"><div className="mn-empty"><i aria-hidden="true" /><h2>{ctx.t("lnx.empty.title")}</h2><p>{ctx.t("lnx.empty.text")}</p>
      {ctx.book && <Link href="/book" className="mn-cta"><span>{ctx.t("lws.bookCta")}</span><Arrow /></Link>}</div></div>
  );
}

/** The lawyer's portrait in a frame with bronze corners. Without a photo: the monogram on a lit plate (nothing invented). */
function Plate({ ctx, eager, who }: { ctx: LnCtx; eager?: boolean; who?: LnCtx["lawyers"][number] }) {
  const l = who ?? ctx.lawyers[0];
  return (
    <div className="mn-plate">
      {l.photoUrl
        /* eslint-disable-next-line @next/next/no-img-element */
        ? <img src={l.photoUrl} width={720} height={900} alt={`${l.name}${ctx.p.officeCity ? ` – ${ctx.locale === "ar" ? "محامي في" : "lawyer in"} ${ctx.p.officeCity}` : ""}`} loading={eager ? "eager" : "lazy"} decoding="async" />
        : <span className="mn-plate-m" aria-hidden="true">{initials(l.name)}</span>}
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
  return <dl className="mn-facts">{rows.map(([k, v, ltr]) => <div key={k}><dt>{k}</dt><dd dir={ltr ? "ltr" : undefined}>{v}</dd></div>)}</dl>;
}

function Education({ ctx }: { ctx: LnCtx }) {
  const l = ctx.lawyers[0];
  if (!l.education.length) return null;
  return (
    <div className="mn-edu"><h3>{ctx.t("lnx.education")}</h3>
      <ol>{l.education.map((e, i) => <Reveal as="li" key={i} delay={i * 0.06}><span dir="ltr">{e.year}</span><div><b>{e.title}</b>{e.place && <small>{e.place}</small>}</div></Reveal>)}</ol>
    </div>
  );
}

/** Practice areas hang from a central beam, one on each side in turn, like the pans of a balance. */
function Balance({ ctx, areas }: { ctx: LnCtx; areas: LnArea[] }) {
  return (
    <MnBeam className="mn-beam">
      <ol>
        {areas.map((a, i) => (
          <Reveal as="li" key={a.key} delay={Math.min(i, 4) * 0.05}>
            <i className="mn-node" aria-hidden="true">{num(ctx, i)}</i>
            <Link href={areaHref(a)} className="mn-pan">
              <h3>{a.title}</h3><p>{a.description || ctx.t("lws.areaDefault")}</p>
              <span className="mn-pan-go">{ctx.t("lnx.more")}<Arrow /></span>
            </Link>
          </Reveal>
        ))}
      </ol>
    </MnBeam>
  );
}

function Fees({ ctx, limit }: { ctx: LnCtx; limit?: number }) {
  const { t, locale, currency } = ctx;
  return (
    <div className="mn-fees">
      {ctx.p.services.slice(0, limit).map((s, i) => {
        const price = s.priceMinor == null ? null : s.priceMinor === 0 ? t("lws.free") : money(s.priceMinor, currency, locale);
        return (
          <Reveal key={s.id} delay={Math.min(i, 4) * 0.05}>
            <article className="mn-fee">
              <span className="mn-fee-n" aria-hidden="true">{num(ctx, i)}</span>
              <div className="mn-fee-t"><h3>{s.name}</h3>{s.description && <p>{s.description}</p>}
                <ul><li>{t("lws.minutes", { n: s.durationMinutes })}</li><li>{t(`lws.mode.${s.mode}`)}</li></ul></div>
              <div className="mn-fee-p">{price && <b>{price}</b>}{ctx.book && <Link href={`/book?service=${s.id}`} className="mn-cta mn-cta-s"><span>{t("lws.book")}</span><Arrow /></Link>}</div>
            </article>
          </Reveal>
        );
      })}
    </div>
  );
}

/** The office's three steps as three weights on one beam. */
function Steps({ ctx }: { ctx: LnCtx }) {
  return (
    <ol className="mn-steps">{[1, 2, 3].map((n) => (
      <Reveal as="li" key={n} delay={n * 0.1}><i className="mn-dot" aria-hidden="true">{num(ctx, n - 1)}</i><h3>{ctx.t(`lws.step${n}`)}</h3><p>{ctx.t(`lws.step${n}d`)}</p></Reveal>
    ))}</ol>
  );
}

function Hours({ ctx }: { ctx: LnCtx }) {
  return <dl className="mn-hours">{ctx.hours.map((h) => <div key={h.w}><dt>{h.name}</dt><dd dir="ltr">{h.rows.length ? h.rows.join(" · ") : ctx.t("lws.closed")}</dd></div>)}</dl>;
}

function Lines({ ctx }: { ctx: LnCtx }) {
  const { t, p } = ctx;
  return (
    <dl className="mn-lines">
      {p.phone && <div><dt>{t("lnx.phone")}</dt><dd><a href={`tel:${p.phone}`} dir="ltr">{p.phone}</a></dd></div>}
      {p.email && <div><dt>{t("lnx.email")}</dt><dd><a href={`mailto:${p.email}`}>{p.email}</a></dd></div>}
      {ctx.address && <div><dt>{t("lnx.address")}</dt><dd>{ctx.address}</dd></div>}
      {p.mapUrl && <div><dt>{t("lnx.map")}</dt><dd><a href={p.mapUrl} target="_blank" rel="noopener noreferrer">{t("lws.directions")}</a></dd></div>}
    </dl>
  );
}

/** Closing: the monument again, quietly, behind one sentence and the ways to reach the lawyer. */
function Final({ ctx, withHours }: { ctx: LnCtx; withHours?: boolean }) {
  const { t, p } = ctx;
  const img = p.coverUrl || HERO;
  return (
    <section className="mn-sec mn-final" id="contact">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="mn-final-bg" src={img} alt="" width={1600} height={1067} loading="lazy" decoding="async" />
      <div className="mn-wrap mn-final-g">
        <Reveal>
          <p className="mn-eye">{t("lws.contactEyebrow")}</p>
          <h2>{t("lws.contactTitle")}</h2><p className="mn-lead">{t("lws.contactText")}</p>
          <div className="mn-cta-row">
            {ctx.book && <Link href="/book" className="mn-cta"><span>{t("lws.bookCta")}</span><Arrow /></Link>}
            {ctx.waHref && <a href={ctx.waHref} target="_blank" rel="noopener noreferrer" className="mn-ghost"><span>{t("lws.chat")}</span></a>}
            {!ctx.book && p.phone && <a href={`tel:${p.phone}`} className="mn-cta" dir="ltr"><span>{p.phone}</span></a>}
          </div>
        </Reveal>
        <Reveal delay={0.1}><Lines ctx={ctx} />{withHours && ctx.hasHours && <><h3 className="mn-sm">{t("lws.hours")}</h3><Hours ctx={ctx} /></>}</Reveal>
      </div>
    </section>
  );
}

function AboutSpread({ ctx, full }: { ctx: LnCtx; full?: boolean }) {
  const { t, p } = ctx; const l = ctx.lawyers[0];
  const ps = paras(l.bio || t("lws.bioDefault"));
  return (
    <section className="mn-sec mn-about" id="about"><div className="mn-wrap mn-about-g">
      <div className="mn-about-f"><MnParallax range={16}><Plate ctx={ctx} /></MnParallax><p className="mn-cap"><b>{l.name}</b>{l.barLevel && <span>{l.barLevel}</span>}</p></div>
      <div className="mn-about-t">
        <Reveal><p className="mn-eye">{t("lws.aboutEyebrow")}</p><h2>{l.name}</h2></Reveal>
        {p.headline && <Reveal delay={0.05}><blockquote className="mn-pull">{p.headline}</blockquote></Reveal>}
        <Reveal delay={0.1}><div className={`mn-bio${full ? "" : " mn-bio-c"}`}>{ps.map((x, i) => <p key={i}>{x}</p>)}</div></Reveal>
        <Facts ctx={ctx} />
        <Education ctx={ctx} />
        {!full && <Link href="/about" className="mn-link"><span>{t("lnx.more")}</span><Arrow /></Link>}
      </div>
    </div></section>
  );
}

export function MnHome({ ctx }: { ctx: LnCtx }) {
  const { t, p } = ctx;
  const l = ctx.lawyers[0];
  const own = !!p.coverUrl;
  let k = 0; const N = () => num(ctx, k++);
  return (
    <>
      <section className="mn-hero" data-mode={own ? "cover" : "monument"}>
        <div className="mn-bg">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={p.coverUrl || HERO} width={2400} height={1600} alt={own ? "" : ctx.locale === "ar" ? "تمثال برونزي لميزان العدالة" : "A bronze statue of Lady Justice holding the scales"} fetchPriority="high" decoding="async" />
        </div>
        <i className="mn-layer mn-tone" aria-hidden="true" /><i className="mn-layer mn-sweep" aria-hidden="true" /><i className="mn-layer mn-fog" aria-hidden="true" /><i className="mn-layer mn-scrim" aria-hidden="true" /><i className="mn-layer mn-grain" aria-hidden="true" />
        <div className="mn-hero-main mn-wrap">
          <div className="mn-hero-t">
            <div className="mn-title mn-ent" style={d(0)}>{p.title || (p.barLevel ? "" : t("lws.nav.about"))}</div>
            <h1><MnName text={p.displayName} delay={1} /></h1>
            <p className="mn-sub mn-ent" style={d(900)}>{p.headline || t("lws.bioDefault")}</p>
            <div className="mn-act mn-ent" style={d(1100)}>
              {ctx.book && <Link href="/book" className="mn-cta"><span>{t("lws.bookCta")}</span><Arrow /></Link>}
              {p.practiceAreas.length > 0 ? <Link href="/areas" className="mn-ghost"><span>{t("lws.areasEyebrow")}</span></Link> : p.phone ? <a href={`tel:${p.phone}`} className="mn-ghost" dir="ltr"><span>{p.phone}</span></a> : null}
            </div>
          </div>
        </div>
        <div className="mn-dockw mn-ent" style={d(1300)}><Dock ctx={ctx} /></div>
      </section>

      {p.practiceAreas.length > 0 && (
        <section className="mn-sec"><div className="mn-wrap">
          <Chapter n={N()} eyebrow={t("lws.areasEyebrow")} title={t("lws.areasTitle")} />
          <Balance ctx={ctx} areas={p.practiceAreas.slice(0, 8)} />
          <div className="mn-center"><Link href="/areas" className="mn-link"><span>{t("lnx.all")}</span><Arrow /></Link></div>
        </div></section>
      )}

      <AboutSpread ctx={ctx} />

      {p.services.length > 0 && (
        <section className="mn-sec mn-deep"><div className="mn-wrap">
          <Chapter n={N()} eyebrow={t("lws.servicesEyebrow")} title={t("lws.servicesTitle")} />
          <Fees ctx={ctx} limit={4} />
          <div className="mn-center"><Link href="/services" className="mn-link"><span>{t("lnx.all")}</span><Arrow /></Link></div>
        </div></section>
      )}

      {ctx.book && (
        <section className="mn-sec"><div className="mn-wrap">
          <Chapter n={N()} eyebrow={t("lws.bookEyebrow")} title={t("lws.bookSub")} />
          <Steps ctx={ctx} />
        </div></section>
      )}

      {p.testimonials.length > 0 && (
        <section className="mn-sec mn-voices"><div className="mn-wrap">
          <Chapter n={N()} eyebrow={t("lws.reviewsEyebrow")} title={t("lws.reviewsTitle")} />
          <MnQuotes items={p.testimonials.slice(0, 8)} labels={p.testimonials.slice(0, 8).map((_, i) => num(ctx, i))} />
        </div></section>
      )}

      {p.faq.length > 0 && (
        <section className="mn-sec"><div className="mn-wrap mn-faq">
          <Chapter n={N()} eyebrow={t("lws.faqEyebrow")} title={t("lws.faqTitle")} />
          <MnAccordion items={p.faq.slice(0, 6)} labels={p.faq.slice(0, 6).map((_, i) => num(ctx, i))} />
        </div></section>
      )}

      <Final ctx={ctx} withHours />
      <span hidden>{l.name}</span>
    </>
  );
}

export function MnAbout({ ctx }: { ctx: LnCtx }) {
  const { t } = ctx;
  return (
    <>
      <Head ctx={ctx} title={t("lws.nav.about")} sub={ctx.p.headline} />
      <AboutSpread ctx={ctx} full />
      {creds(ctx).length > 0 && <section className="mn-sec mn-tight mn-deep"><div className="mn-wrap"><Dock ctx={ctx} /></div></section>}
      <Final ctx={ctx} />
    </>
  );
}

export function MnTeam({ ctx }: { ctx: LnCtx }) {
  const { t } = ctx;
  return (
    <>
      <Head ctx={ctx} title={t("lnx.team.title")} sub={t("lnx.team.sub")} />
      <section className="mn-sec"><div className="mn-wrap mn-team">
        {ctx.lawyers.map((l, i) => (
          <Reveal key={l.key} className="mn-member">
            <Plate ctx={ctx} who={l} />
            <div><span className="mn-eye">{num(ctx, i)}</span><h2>{l.name}</h2>{l.role && <p className="mn-role">{l.role}</p>}
              {l.bio && <p className="mn-lead mn-clamp">{l.bio}</p>}
              {l.languages.length > 0 && <ul className="mn-tags">{l.languages.map((x) => <li key={x}>{x}</li>)}</ul>}
              <Link href="/about" className="mn-link"><span>{t("lnx.more")}</span><Arrow /></Link></div>
          </Reveal>
        ))}
      </div></section>
      <Final ctx={ctx} />
    </>
  );
}

export function MnAreas({ ctx }: { ctx: LnCtx }) {
  const { t, p } = ctx;
  return (
    <>
      <Head ctx={ctx} title={t("lws.areasEyebrow")} sub={t("lws.areasTitle")} />
      <section className="mn-sec mn-tight">{p.practiceAreas.length === 0 ? <Empty ctx={ctx} /> : <div className="mn-wrap"><Balance ctx={ctx} areas={p.practiceAreas} /></div>}</section>
      <Final ctx={ctx} />
    </>
  );
}

export function MnAreaDetail({ ctx, area, index }: { ctx: LnCtx; area: LnArea; index: number }) {
  const { t, p } = ctx;
  const others = p.practiceAreas.filter((a) => a.key !== area.key);
  return (
    <>
      <Head ctx={ctx} title={area.title} sub={area.description || t("lws.areaDefault")}
        crumb={<><Link href="/areas">{t("lws.areasEyebrow")}</Link><span aria-hidden="true">/</span><span aria-current="page">{num(ctx, index)}</span></>} />
      <section className="mn-sec"><div className="mn-wrap mn-split">
        <div>
          <Reveal><p className="mn-eye">{t("lws.areaAsk")}</p><p className="mn-prose">{area.description || t("lws.areaDefault")}</p></Reveal>
          <Reveal><div className="mn-note-b">
            <h2>{t("lnx.area.cta")}</h2><p>{t("lws.areaAskText")}</p>
            <div className="mn-cta-row">
              {ctx.book && <Link href="/book" className="mn-cta"><span>{t("lws.bookCta")}</span><Arrow /></Link>}
              {ctx.waHref && <a href={ctx.waHref} target="_blank" rel="noopener noreferrer" className="mn-ghost"><span>{t("lws.chat")}</span></a>}
            </div>
          </div></Reveal>
          {p.services.length > 0 && <div className="mn-sub"><h2>{t("lws.servicesEyebrow")}</h2><Fees ctx={ctx} limit={3} /></div>}
          {p.faq.length > 0 && <div className="mn-sub"><h2>{t("lws.faqTitle")}</h2><MnAccordion items={p.faq.slice(0, 4)} labels={p.faq.slice(0, 4).map((_, i) => num(ctx, i))} /></div>}
        </div>
        <aside className="mn-stick">
          <div className="mn-who"><Plate ctx={ctx} /><p><b>{ctx.name}</b>{ctx.lawyers[0].barLevel}</p></div>
          {others.length > 0 && <><p className="mn-eye" style={{ marginBlockStart: 36 }}>{t("lnx.otherAreas")}</p>
            <nav className="mn-side" aria-label={t("lnx.otherAreas")}>{others.slice(0, 8).map((a) => <Link key={a.key} href={areaHref(a)}><span>{a.title}</span><Arrow /></Link>)}</nav></>}
        </aside>
      </div></section>
    </>
  );
}

export function MnServices({ ctx }: { ctx: LnCtx }) {
  const { t, p } = ctx;
  return (
    <>
      <Head ctx={ctx} title={t("lws.servicesEyebrow")} sub={t("lws.servicesTitle")} />
      <section className="mn-sec mn-tight">{p.services.length === 0 ? <Empty ctx={ctx} /> : <div className="mn-wrap"><Fees ctx={ctx} /></div>}</section>
      {ctx.book && <section className="mn-sec mn-deep"><div className="mn-wrap"><Chapter n={num(ctx, 0)} eyebrow={t("lws.bookEyebrow")} title={t("lws.bookSub")} /><Steps ctx={ctx} /></div></section>}
      <Final ctx={ctx} />
    </>
  );
}

export function MnContact({ ctx }: { ctx: LnCtx }) {
  const { t } = ctx;
  return (
    <>
      <Head ctx={ctx} title={t("lws.contactEyebrow")} sub={t("lws.contactTitle")} />
      <section className="mn-sec"><div className="mn-wrap mn-two">
        <Reveal><p className="mn-eye">{t("lnx.office")}</p><Lines ctx={ctx} />
          <div className="mn-cta-row">
            {ctx.book && <Link href="/book" className="mn-cta"><span>{t("lws.bookCta")}</span><Arrow /></Link>}
            {ctx.waHref && <a href={ctx.waHref} target="_blank" rel="noopener noreferrer" className="mn-ghost"><span>{t("lws.chat")}</span></a>}
          </div></Reveal>
        <Reveal delay={0.1}><p className="mn-eye">{t("lws.hours")}</p>{ctx.hasHours ? <Hours ctx={ctx} /> : <p className="mn-lead">{t("lws.closed")}</p>}</Reveal>
      </div></section>
    </>
  );
}

export function MnFaq({ ctx }: { ctx: LnCtx }) {
  const { t, p } = ctx;
  return (
    <>
      <Head ctx={ctx} title={t("lws.faqEyebrow")} sub={t("lws.faqTitle")} />
      <section className="mn-sec mn-tight">{p.faq.length === 0 ? <Empty ctx={ctx} /> : <div className="mn-wrap mn-narrow"><MnAccordion items={p.faq} labels={p.faq.map((_, i) => num(ctx, i))} /></div>}</section>
      <Final ctx={ctx} />
    </>
  );
}

export function MnReviews({ ctx }: { ctx: LnCtx }) {
  const { t, p } = ctx;
  return (
    <>
      <Head ctx={ctx} title={t("lws.reviewsEyebrow")} sub={t("lws.reviewsTitle")} />
      <section className="mn-sec mn-tight">{p.testimonials.length === 0 ? <Empty ctx={ctx} /> : (
        <div className="mn-wrap mn-wall">{p.testimonials.map((q, i) => (
          <Reveal key={i} delay={Math.min(i, 4) * 0.05}>
            <figure className="mn-wq"><span className="mn-wq-n" aria-hidden="true">{num(ctx, i)}</span><blockquote><p>{q.text}</p></blockquote><figcaption><b>{q.name}</b>{q.rating > 0 && <span role="img" aria-label={`${q.rating}/5`}>{"★".repeat(Math.max(0, Math.min(5, q.rating)))}</span>}</figcaption></figure>
          </Reveal>))}</div>)}
      </section>
      <Final ctx={ctx} />
    </>
  );
}
