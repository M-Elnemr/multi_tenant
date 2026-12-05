import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { money } from "@/lib/format";
import { IArrow } from "../shared/icons";
import { CountUp, Reveal } from "../shared/motion";
import { initials, type LnArea, type LnCtx } from "../shared/ctx";
import { AtAccordion, AtDirectory, AtMask, AtParallax, AtQuotes } from "./fx";
import { AtWords } from "./parts";

const Arrow = () => <IArrow className="at-arrow" />;
const nf = (ctx: LnCtx) => new Intl.NumberFormat(ctx.locale === "ar" ? "ar-EG" : "en-GB", { minimumIntegerDigits: 2, useGrouping: false });
const num = (ctx: LnCtx, i: number) => nf(ctx).format(i + 1);
const areaHref = (a: LnArea) => `/areas/${encodeURIComponent(a.key)}`;
const d = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;
const paras = (s: string) => s.split(/\n{2,}/).map((x) => x.trim()).filter(Boolean);

/** Opener of every inner page: breadcrumb, one very large headline drawn in from a mask, a line of context, a thin rule that draws itself. */
function Head({ ctx, title, sub, crumb, index }: { ctx: LnCtx; title: string; sub?: string; crumb?: ReactNode; index?: string }) {
  return (
    <section className="at-ph">
      {index && <span className="at-ph-n" aria-hidden="true">{index}</span>}
      <div className="at-wrap">
        <nav className="at-crumb" aria-label="breadcrumb"><Link href="/">{ctx.t("lnx.home")}</Link><span aria-hidden="true">/</span>{crumb ?? <span aria-current="page">{title}</span>}</nav>
        <h1><AtWords text={title} /></h1>
        {sub && <p className="at-ent" style={d(500)}>{sub}</p>}
        <i className="at-rule" aria-hidden="true" />
      </div>
    </section>
  );
}

/** A numbered chapter heading: the number and a thin rule on one side, the title on the other. */
function Chapter({ n, eyebrow, title, light, children }: { n: string; eyebrow: string; title: string; light?: boolean; children?: ReactNode }) {
  return (
    <div className={`at-ch${light ? " at-ch-l" : ""}`}>
      <Reveal className="at-ch-i"><span className="at-ch-n">{n}</span><span className="at-ch-e">{eyebrow}</span></Reveal>
      <Reveal delay={0.08} className="at-ch-t"><h2>{title}</h2>{children}</Reveal>
    </div>
  );
}

function Empty({ ctx }: { ctx: LnCtx }) {
  return (
    <div className="at-wrap"><div className="at-empty"><i aria-hidden="true" /><h2>{ctx.t("lnx.empty.title")}</h2><p>{ctx.t("lnx.empty.text")}</p>
      {ctx.book && <Link href="/book" className="at-btn"><span>{ctx.t("lws.bookCta")}</span><Arrow /></Link>}</div></div>
  );
}

/** The lawyer's portrait as a tall plate with square corners. Without a photo: a forest-green plate with the monogram and fine drawing lines (nothing invented). */
function Plate({ ctx, eager, wide }: { ctx: LnCtx; eager?: boolean; wide?: boolean }) {
  const l = ctx.lawyers[0];
  return (
    <div className={`at-plate${wide ? " at-plate-w" : ""}`}>
      {l.photoUrl
        /* eslint-disable-next-line @next/next/no-img-element */
        ? <img src={l.photoUrl} width={720} height={960} alt={`${l.name}${ctx.p.officeCity ? ` – ${ctx.locale === "ar" ? "محامي في" : "lawyer in"} ${ctx.p.officeCity}` : ""}`} loading={eager ? "eager" : "lazy"} decoding="async" {...(eager ? { fetchPriority: "high" as const } : {})} />
        : <span className="at-plate-m" aria-hidden="true"><b>{initials(ctx.p.displayName)}</b></span>}
    </div>
  );
}

/** Only what the lawyer really provided. */
function creds(ctx: LnCtx) {
  const { t } = ctx; const l = ctx.lawyers[0];
  const out: { k: string; v: string; count?: boolean }[] = ctx.stats.slice(0, 4).map((s) => ({ k: s.label, v: s.value, count: true }));
  if (l.barLevel && out.length < 4) out.push({ k: t("lnx.rank"), v: l.barLevel });
  if (l.barNumber && out.length < 4) out.push({ k: t("lws.barNo"), v: l.barNumber });
  if (l.languages.length && out.length < 4) out.push({ k: t("lws.languages"), v: l.languages.join("، ") });
  return out;
}

function Sheet({ ctx, dark }: { ctx: LnCtx; dark?: boolean }) {
  const c = creds(ctx);
  if (!c.length) return null;
  return (
    <dl className={`at-led${dark ? " at-led-d" : ""}`} data-n={c.length}>
      {c.map((x, i) => <div key={i}><dt>{x.k}</dt><dd dir="auto" className={x.count ? "at-big" : undefined}>{x.count ? <CountUp text={x.v} /> : x.v}</dd></div>)}
    </dl>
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
  return <dl className="at-facts">{rows.map(([k, v, ltr]) => <div key={k}><dt>{k}</dt><dd dir={ltr ? "ltr" : undefined}>{v}</dd></div>)}</dl>;
}

function Education({ ctx }: { ctx: LnCtx }) {
  const l = ctx.lawyers[0];
  if (!l.education.length) return null;
  return (
    <div className="at-edu"><h3>{ctx.t("lnx.education")}</h3>
      <ol>{l.education.map((e, i) => <Reveal as="li" key={i} delay={i * 0.06}><span dir="ltr">{e.year}</span><div><b>{e.title}</b>{e.place && <small>{e.place}</small>}</div></Reveal>)}</ol>
    </div>
  );
}

/** Services as an editorial price list: index, name, session facts, fee, one underlined action. */
function PriceList({ ctx, limit }: { ctx: LnCtx; limit?: number }) {
  const { t, locale, currency } = ctx;
  return (
    <div className="at-pl">
      {ctx.p.services.slice(0, limit).map((s, i) => {
        const price = s.priceMinor == null ? null : s.priceMinor === 0 ? t("lws.free") : money(s.priceMinor, currency, locale);
        return (
          <Reveal key={s.id} delay={Math.min(i, 4) * 0.05}>
            <article className="at-pl-r">
              <span className="at-pl-n">{num(ctx, i)}</span>
              <div className="at-pl-t"><h3>{s.name}</h3>{s.description && <p>{s.description}</p>}</div>
              <p className="at-pl-m"><span>{t("lws.minutes", { n: s.durationMinutes })}</span><span>{t(`lws.mode.${s.mode}`)}</span></p>
              <div className="at-pl-p">{price && <b>{price}</b>}{ctx.book && <Link href={`/book?service=${s.id}`} className="at-cta"><span>{t("lws.book")}</span><i aria-hidden="true" /></Link>}</div>
            </article>
          </Reveal>
        );
      })}
    </div>
  );
}

function Steps({ ctx }: { ctx: LnCtx }) {
  return (
    <ol className="at-steps">{[1, 2, 3].map((n) => (
      <Reveal as="li" key={n} delay={n * 0.1}><span className="at-steps-n">{num(ctx, n - 1)}</span><i aria-hidden="true" /><h3>{ctx.t(`lws.step${n}`)}</h3><p>{ctx.t(`lws.step${n}d`)}</p></Reveal>
    ))}</ol>
  );
}

function Hours({ ctx }: { ctx: LnCtx }) {
  return <dl className="at-hours">{ctx.hours.map((h) => <div key={h.w}><dt>{h.name}</dt><dd dir="ltr">{h.rows.length ? h.rows.join(" · ") : ctx.t("lws.closed")}</dd></div>)}</dl>;
}

function Lines({ ctx }: { ctx: LnCtx }) {
  const { t, p } = ctx;
  return (
    <dl className="at-lines">
      {p.phone && <div><dt>{t("lnx.phone")}</dt><dd><a href={`tel:${p.phone}`} dir="ltr">{p.phone}</a></dd></div>}
      {p.email && <div><dt>{t("lnx.email")}</dt><dd><a href={`mailto:${p.email}`}>{p.email}</a></dd></div>}
      {ctx.address && <div><dt>{t("lnx.address")}</dt><dd>{ctx.address}</dd></div>}
      {p.mapUrl && <div><dt>{t("lnx.map")}</dt><dd><a href={p.mapUrl} target="_blank" rel="noopener noreferrer">{t("lws.directions")}</a></dd></div>}
    </dl>
  );
}

/** Closing statement: one very large sentence, the ways to reach the lawyer in a ruled table, an understated action. */
function Final({ ctx, n, withHours }: { ctx: LnCtx; n: string; withHours?: boolean }) {
  const { t, p } = ctx;
  return (
    <section className="at-sec at-final" id="contact"><div className="at-wrap">
      <Chapter n={n} eyebrow={t("lws.contactEyebrow")} title={t("lws.contactTitle")} />
      <div className="at-final-g">
        <Reveal><p className="at-lead">{t("lws.contactText")}</p>
          <div className="at-cta-row">
            {ctx.book && <Link href="/book" className="at-btn"><span>{t("lws.bookCta")}</span><Arrow /></Link>}
            {ctx.waHref && <a href={ctx.waHref} target="_blank" rel="noopener noreferrer" className="at-btn at-btn-line"><span>{t("lws.chat")}</span></a>}
            {!ctx.book && p.phone && <a href={`tel:${p.phone}`} className="at-btn" dir="ltr"><span>{p.phone}</span></a>}
          </div></Reveal>
        <Reveal delay={0.1}><Lines ctx={ctx} />{withHours && ctx.hasHours && <><h3 className="at-sm">{t("lws.hours")}</h3><Hours ctx={ctx} /></>}</Reveal>
      </div>
    </div></section>
  );
}

function AboutSpread({ ctx, n, full }: { ctx: LnCtx; n: string; full?: boolean }) {
  const { t, p } = ctx; const l = ctx.lawyers[0];
  const ps = paras(l.bio || t("lws.bioDefault"));
  return (
    <section className="at-sec at-about" id="about"><div className="at-wrap">
      <Chapter n={n} eyebrow={t("lws.aboutEyebrow")} title={l.name} />
      <div className="at-about-g">
        <figure className="at-about-f">
          <AtParallax range={20}><AtMask className="at-mask"><Plate ctx={ctx} /></AtMask></AtParallax>
          <figcaption><b>{l.name}</b>{l.barLevel && <span>{l.barLevel}</span>}</figcaption>
        </figure>
        <div className="at-about-t">
          {p.headline && <Reveal><blockquote className="at-pull">{p.headline}</blockquote></Reveal>}
          <Reveal delay={0.06}><div className={`at-cols${full ? "" : " at-cols-c"}`}>{ps.map((x, i) => <p key={i} className={i === 0 ? "at-drop" : undefined}>{x}</p>)}</div></Reveal>
          <Facts ctx={ctx} />
          <Education ctx={ctx} />
          {!full && <Link href="/about" className="at-cta"><span>{t("lnx.more")}</span><i aria-hidden="true" /></Link>}
        </div>
      </div>
    </div></section>
  );
}

export function AtHome({ ctx }: { ctx: LnCtx }) {
  const { t, p } = ctx;
  const l = ctx.lawyers[0];
  const place = p.officeCity;
  let k = 0; const N = () => num(ctx, k++);
  return (
    <>
      <section className="at-hero">
        <svg className="at-lines-svg" viewBox="0 0 600 600" fill="none" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
          <path pathLength="1" d="M60 0V600" /><path pathLength="1" d="M180 0V600" /><path pathLength="1" d="M0 420H600" /><path pathLength="1" d="M60 420A360 360 0 0 1 420 60" /><path pathLength="1" d="M180 420A240 240 0 0 1 420 180" />
        </svg>
        <div className="at-wrap at-hero-g">
          <p className="at-hero-meta at-ent" style={d(0)}><b>{num(ctx, 0)}</b><span>{[p.barLevel, place].filter(Boolean).join(" — ") || t("lws.nav.about")}</span></p>
          <h1 className="at-hero-h">
            {p.title && <small className="at-ent" style={d(150)}>{p.title}</small>}
            <AtWords text={p.displayName} delay={2} />
          </h1>
          <p className="at-hero-deck at-ent" style={d(750)}>{p.headline || t("lws.bioDefault")}</p>
          <div className="at-hero-act at-ent" style={d(900)}>
            {ctx.book && <Link href="/book" className="at-cta at-cta-lg"><span>{t("lws.bookCta")}</span><i aria-hidden="true" /></Link>}
            {p.practiceAreas.length > 0 ? <Link href="/areas" className="at-quiet"><span>{t("lws.areasEyebrow")}</span></Link>
              : p.phone ? <a href={`tel:${p.phone}`} className="at-quiet" dir="ltr"><span>{p.phone}</span></a> : null}
          </div>
          <figure className="at-hero-fig at-ent" style={d(350)}>
            <Plate ctx={ctx} eager />
            <figcaption><b>{l.name}</b>{l.barLevel && <span>{l.barLevel}</span>}</figcaption>
          </figure>
        </div>
        <div className="at-wrap at-hero-foot">
          <Sheet ctx={ctx} />
          <a href="#at-next" className="at-scroll" aria-label={t("lnx.more")}><span>{t("lws.nav.about")}</span><i aria-hidden="true" /></a>
        </div>
      </section>

      {p.coverUrl && (
        <div className="at-band" id="at-next"><AtParallax range={50}>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={p.coverUrl} alt="" width={1920} height={800} loading="lazy" decoding="async" /></AtParallax></div>
      )}

      {p.practiceAreas.length > 0 && (
        <section className="at-sec" id={p.coverUrl ? undefined : "at-next"}><div className="at-wrap">
          <Chapter n={N()} eyebrow={t("lws.areasEyebrow")} title={t("lws.areasTitle")}><Link href="/areas" className="at-cta"><span>{t("lnx.all")}</span><i aria-hidden="true" /></Link></Chapter>
          <AtDirectory more={t("lnx.more")} items={p.practiceAreas.slice(0, 7).map((a, i) => ({ key: a.key, n: num(ctx, i), title: a.title, text: a.description || t("lws.areaDefault") }))} />
        </div></section>
      )}

      <AboutSpread ctx={ctx} n={N()} />

      {p.services.length > 0 && (
        <section className="at-sec at-stone"><div className="at-wrap">
          <Chapter n={N()} eyebrow={t("lws.servicesEyebrow")} title={t("lws.servicesTitle")}><Link href="/services" className="at-cta"><span>{t("lnx.all")}</span><i aria-hidden="true" /></Link></Chapter>
          <PriceList ctx={ctx} limit={4} />
        </div></section>
      )}

      {ctx.book && (
        <section className="at-sec"><div className="at-wrap">
          <Chapter n={N()} eyebrow={t("lws.bookEyebrow")} title={t("lws.bookSub")} />
          <Steps ctx={ctx} />
        </div></section>
      )}

      {p.testimonials.length > 0 && (
        <section className="at-sec at-forest"><div className="at-wrap">
          <Chapter n={N()} eyebrow={t("lws.reviewsEyebrow")} title={t("lws.reviewsTitle")} light />
          <AtQuotes items={p.testimonials.slice(0, 8)} />
        </div></section>
      )}

      {p.faq.length > 0 && (
        <section className="at-sec"><div className="at-wrap at-faq">
          <Chapter n={N()} eyebrow={t("lws.faqEyebrow")} title={t("lws.faqTitle")} />
          <AtAccordion items={p.faq.slice(0, 6)} />
        </div></section>
      )}

      <Final ctx={ctx} n={N()} withHours />
      <span hidden>{l.name}</span>
    </>
  );
}

export function AtAbout({ ctx }: { ctx: LnCtx }) {
  const { t } = ctx;
  return (
    <>
      <Head ctx={ctx} title={t("lws.nav.about")} sub={ctx.p.headline} />
      <AboutSpread ctx={ctx} n={num(ctx, 0)} full />
      {creds(ctx).length > 0 && <section className="at-sec at-tight at-forest"><div className="at-wrap"><Sheet ctx={ctx} dark /></div></section>}
      <Final ctx={ctx} n={num(ctx, 1)} />
    </>
  );
}

export function AtTeam({ ctx }: { ctx: LnCtx }) {
  const { t } = ctx;
  return (
    <>
      <Head ctx={ctx} title={t("lnx.team.title")} sub={t("lnx.team.sub")} />
      <section className="at-sec"><div className="at-wrap at-team">
        {ctx.lawyers.map((l, i) => (
          <Reveal key={l.key} className="at-member">
            <AtMask className="at-mask"><Plate ctx={ctx} /></AtMask>
            <div><span className="at-ch-n">{num(ctx, i)}</span><h2>{l.name}</h2>{l.role && <p className="at-eye">{l.role}</p>}
              {l.bio && <p className="at-lead at-clamp">{l.bio}</p>}
              {l.languages.length > 0 && <ul className="at-tags">{l.languages.map((x) => <li key={x}>{x}</li>)}</ul>}
              <Link href="/about" className="at-cta"><span>{t("lnx.more")}</span><i aria-hidden="true" /></Link></div>
          </Reveal>
        ))}
      </div></section>
      <Final ctx={ctx} n={num(ctx, 1)} />
    </>
  );
}

export function AtAreas({ ctx }: { ctx: LnCtx }) {
  const { t, p } = ctx;
  return (
    <>
      <Head ctx={ctx} title={t("lws.areasEyebrow")} sub={t("lws.areasTitle")} />
      <section className="at-sec at-tight">{p.practiceAreas.length === 0 ? <Empty ctx={ctx} /> : (
        <div className="at-wrap"><AtDirectory more={t("lnx.more")} items={p.practiceAreas.map((a, i) => ({ key: a.key, n: num(ctx, i), title: a.title, text: a.description || t("lws.areaDefault") }))} /></div>)}
      </section>
      <Final ctx={ctx} n={num(ctx, 1)} />
    </>
  );
}

export function AtAreaDetail({ ctx, area, index }: { ctx: LnCtx; area: LnArea; index: number }) {
  const { t, p } = ctx;
  const others = p.practiceAreas.filter((a) => a.key !== area.key);
  return (
    <>
      <Head ctx={ctx} title={area.title} sub={area.description || t("lws.areaDefault")} index={num(ctx, index)}
        crumb={<><Link href="/areas">{t("lws.areasEyebrow")}</Link><span aria-hidden="true">/</span><span aria-current="page">{num(ctx, index)}</span></>} />
      <section className="at-sec"><div className="at-wrap at-split">
        <div>
          <Reveal><p className="at-eye">{t("lws.areaAsk")}</p><p className="at-prose">{area.description || t("lws.areaDefault")}</p></Reveal>
          <Reveal><div className="at-note-b">
            <h2>{t("lnx.area.cta")}</h2><p>{t("lws.areaAskText")}</p>
            <div className="at-cta-row">
              {ctx.book && <Link href="/book" className="at-btn"><span>{t("lws.bookCta")}</span><Arrow /></Link>}
              {ctx.waHref && <a href={ctx.waHref} target="_blank" rel="noopener noreferrer" className="at-btn at-btn-line"><span>{t("lws.chat")}</span></a>}
            </div>
          </div></Reveal>
          {p.services.length > 0 && <div className="at-sub"><h2>{t("lws.servicesEyebrow")}</h2><PriceList ctx={ctx} limit={3} /></div>}
          {p.faq.length > 0 && <div className="at-sub"><h2>{t("lws.faqTitle")}</h2><AtAccordion items={p.faq.slice(0, 4)} /></div>}
        </div>
        <aside className="at-stick">
          <div className="at-who"><Plate ctx={ctx} wide /><p><b>{ctx.name}</b>{ctx.lawyers[0].barLevel}</p></div>
          {others.length > 0 && <><p className="at-eye" style={{ marginBlockStart: 36 }}>{t("lnx.otherAreas")}</p>
            <nav className="at-side" aria-label={t("lnx.otherAreas")}>{others.slice(0, 8).map((a) => <Link key={a.key} href={areaHref(a)}><span>{a.title}</span><Arrow /></Link>)}</nav></>}
        </aside>
      </div></section>
    </>
  );
}

export function AtServices({ ctx }: { ctx: LnCtx }) {
  const { t, p } = ctx;
  return (
    <>
      <Head ctx={ctx} title={t("lws.servicesEyebrow")} sub={t("lws.servicesTitle")} />
      <section className="at-sec at-tight">{p.services.length === 0 ? <Empty ctx={ctx} /> : <div className="at-wrap"><PriceList ctx={ctx} /></div>}</section>
      {ctx.book && <section className="at-sec at-stone"><div className="at-wrap"><Chapter n={num(ctx, 0)} eyebrow={t("lws.bookEyebrow")} title={t("lws.bookSub")} /><Steps ctx={ctx} /></div></section>}
      <Final ctx={ctx} n={num(ctx, 1)} />
    </>
  );
}

export function AtContact({ ctx }: { ctx: LnCtx }) {
  const { t } = ctx;
  return (
    <>
      <Head ctx={ctx} title={t("lws.contactEyebrow")} sub={t("lws.contactTitle")} />
      <section className="at-sec"><div className="at-wrap at-final-g">
        <Reveal><p className="at-eye">{t("lnx.office")}</p><Lines ctx={ctx} />
          <div className="at-cta-row">
            {ctx.book && <Link href="/book" className="at-btn"><span>{t("lws.bookCta")}</span><Arrow /></Link>}
            {ctx.waHref && <a href={ctx.waHref} target="_blank" rel="noopener noreferrer" className="at-btn at-btn-line"><span>{t("lws.chat")}</span></a>}
          </div></Reveal>
        <Reveal delay={0.1}><p className="at-eye">{t("lws.hours")}</p>{ctx.hasHours ? <Hours ctx={ctx} /> : <p className="at-lead">{t("lws.closed")}</p>}</Reveal>
      </div></section>
    </>
  );
}

export function AtFaq({ ctx }: { ctx: LnCtx }) {
  const { t, p } = ctx;
  return (
    <>
      <Head ctx={ctx} title={t("lws.faqEyebrow")} sub={t("lws.faqTitle")} />
      <section className="at-sec at-tight">{p.faq.length === 0 ? <Empty ctx={ctx} /> : <div className="at-wrap at-narrow"><AtAccordion items={p.faq} /></div>}</section>
      <Final ctx={ctx} n={num(ctx, 0)} />
    </>
  );
}

export function AtReviews({ ctx }: { ctx: LnCtx }) {
  const { t, p } = ctx;
  return (
    <>
      <Head ctx={ctx} title={t("lws.reviewsEyebrow")} sub={t("lws.reviewsTitle")} />
      <section className="at-sec at-tight">{p.testimonials.length === 0 ? <Empty ctx={ctx} /> : (
        <div className="at-wrap at-wall">{p.testimonials.map((q, i) => (
          <Reveal key={i} delay={Math.min(i, 4) * 0.05}>
            <figure className="at-wq"><span className="at-wq-n">{num(ctx, i)}</span><blockquote><p>{q.text}</p></blockquote><figcaption><b>{q.name}</b>{q.rating > 0 && <span role="img" aria-label={`${q.rating}/5`}>{"★".repeat(Math.max(0, Math.min(5, q.rating)))}</span>}</figcaption></figure>
          </Reveal>))}</div>)}
      </section>
      <Final ctx={ctx} n={num(ctx, 0)} />
    </>
  );
}
