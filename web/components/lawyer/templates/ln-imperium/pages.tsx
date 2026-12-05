import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { money } from "@/lib/format";
import { IArrow } from "../shared/icons";
import { CountUp, Reveal } from "../shared/motion";
import { initials, type LnArea, type LnCtx } from "../shared/ctx";
import { ImAccordion, ImColumns, ImParallax, ImQuotes } from "./fx";
import { ImWords, roman } from "./parts";

const Arrow = () => <IArrow className="im-arrow" />;
const rn = (i: number) => roman(i + 1);
const areaHref = (a: LnArea) => `/areas/${encodeURIComponent(a.key)}`;
const d = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;
const paras = (s: string) => s.split(/\n{2,}/).map((x) => x.trim()).filter(Boolean);

/** Opener of every inner page: the colonnade in the background, breadcrumb, one carved headline, a stepped cornice rule. */
function Head({ ctx, title, sub, crumb, numeral }: { ctx: LnCtx; title: string; sub?: string; crumb?: ReactNode; numeral?: string }) {
  return (
    <section className="im-ph">
      <ImColumns count={5} />
      {numeral && <span className="im-ph-n" aria-hidden="true">{numeral}</span>}
      <div className="im-wrap">
        <nav className="im-crumb" aria-label="breadcrumb"><Link href="/">{ctx.t("lnx.home")}</Link><span aria-hidden="true">/</span>{crumb ?? <span aria-current="page">{title}</span>}</nav>
        <h1><ImWords text={title} /></h1>
        {sub && <p className="im-ent" style={d(600)}>{sub}</p>}
        <i className="im-cornice" aria-hidden="true" />
      </div>
    </section>
  );
}

/** A chapter heading set on the centre line: Roman numeral between two rules, the label, then the title. */
function Chapter({ n, eyebrow, title, children }: { n: string; eyebrow: string; title: string; children?: ReactNode }) {
  return (
    <Reveal className="im-ch">
      <p className="im-ch-n"><span>{n}</span></p>
      <p className="im-ch-e">{eyebrow}</p>
      <h2>{title}</h2>
      {children}
    </Reveal>
  );
}

function Empty({ ctx }: { ctx: LnCtx }) {
  return (
    <div className="im-wrap"><div className="im-empty"><i aria-hidden="true" /><h2>{ctx.t("lnx.empty.title")}</h2><p>{ctx.t("lnx.empty.text")}</p>
      {ctx.book && <Link href="/book" className="im-btn im-btn-brass"><span>{ctx.t("lws.bookCta")}</span><Arrow /></Link>}</div></div>
  );
}

/** The lawyer's portrait in a niche. Without a photo: the monogram carved into a brass-lined panel (nothing invented). */
function Niche({ ctx, eager, wide }: { ctx: LnCtx; eager?: boolean; wide?: boolean }) {
  const l = ctx.lawyers[0];
  return (
    <div className={`im-niche${wide ? " im-niche-w" : ""}`}>
      <i className="im-niche-cap" aria-hidden="true" />
      <div className="im-niche-in">
        {l.photoUrl
          /* eslint-disable-next-line @next/next/no-img-element */
          ? <img src={l.photoUrl} width={720} height={960} alt={`${l.name}${ctx.p.officeCity ? ` – ${ctx.locale === "ar" ? "محامي في" : "lawyer in"} ${ctx.p.officeCity}` : ""}`} loading={eager ? "eager" : "lazy"} decoding="async" {...(eager ? { fetchPriority: "high" as const } : {})} />
          : <span className="im-niche-m" aria-hidden="true">{initials(ctx.p.displayName)}</span>}
      </div>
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

/** The plinth: credentials as blocks under a brass cap. */
function Plinth({ ctx }: { ctx: LnCtx }) {
  const c = creds(ctx);
  if (!c.length) return null;
  return (
    <dl className="im-plinth" data-n={c.length}>
      {c.map((x, i) => <div key={i}><dt>{x.k}</dt><dd dir="auto" className={x.count ? "im-big" : undefined}>{x.count ? <CountUp text={x.v} /> : x.v}</dd></div>)}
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
  return <dl className="im-facts">{rows.map(([k, v, ltr]) => <div key={k}><dt>{k}</dt><dd dir={ltr ? "ltr" : undefined}>{v}</dd></div>)}</dl>;
}

/** Education as a staircase: each step sits a little further in than the one before. */
function Steps({ ctx }: { ctx: LnCtx }) {
  const l = ctx.lawyers[0];
  if (!l.education.length) return null;
  return (
    <div className="im-edu"><h3>{ctx.t("lnx.education")}</h3>
      <ol>{l.education.map((e, i) => <Reveal as="li" key={i} delay={i * 0.08}><span className="im-edu-s" style={{ "--s": Math.min(i, 5) } as CSSProperties}><em dir="ltr">{e.year}</em><b>{e.title}</b>{e.place && <small>{e.place}</small>}</span></Reveal>)}</ol>
    </div>
  );
}

/** Services as decrees: the name and what it covers on one side, the fee struck into a brass seal on the other. */
function Decrees({ ctx, limit }: { ctx: LnCtx; limit?: number }) {
  const { t, locale, currency } = ctx;
  return (
    <div className="im-dec">
      {ctx.p.services.slice(0, limit).map((s, i) => {
        const price = s.priceMinor == null ? null : s.priceMinor === 0 ? t("lws.free") : money(s.priceMinor, currency, locale);
        return (
          <Reveal key={s.id} delay={Math.min(i, 4) * 0.06}>
            <article className="im-dec-r">
              <span className="im-dec-n">{rn(i)}</span>
              <div className="im-dec-t"><h3>{s.name}</h3>{s.description && <p>{s.description}</p>}<p className="im-dec-m"><span>{t("lws.minutes", { n: s.durationMinutes })}</span><span>{t(`lws.mode.${s.mode}`)}</span></p></div>
              <div className="im-dec-p">
                <span className="im-seal"><b>{price ?? t("lws.minutes", { n: s.durationMinutes })}</b></span>
                {ctx.book && <Link href={`/book?service=${s.id}`} className="im-link"><span>{t("lws.book")}</span><Arrow /></Link>}
              </div>
            </article>
          </Reveal>
        );
      })}
    </div>
  );
}

/** The three steps of the office as three pillars. */
function Pillars({ ctx }: { ctx: LnCtx }) {
  return (
    <ol className="im-pil">{[1, 2, 3].map((n) => (
      <Reveal as="li" key={n} delay={n * 0.12}>
        <span className="im-pil-cap" aria-hidden="true" />
        <span className="im-pil-s"><b>{rn(n - 1)}</b></span>
        <h3>{ctx.t(`lws.step${n}`)}</h3><p>{ctx.t(`lws.step${n}d`)}</p>
      </Reveal>
    ))}</ol>
  );
}

function Hours({ ctx }: { ctx: LnCtx }) {
  return <dl className="im-hours">{ctx.hours.map((h) => <div key={h.w}><dt>{h.name}</dt><dd dir="ltr">{h.rows.length ? h.rows.join(" · ") : ctx.t("lws.closed")}</dd></div>)}</dl>;
}

function Lines({ ctx }: { ctx: LnCtx }) {
  const { t, p } = ctx;
  return (
    <dl className="im-lines">
      {p.phone && <div><dt>{t("lnx.phone")}</dt><dd><a href={`tel:${p.phone}`} dir="ltr">{p.phone}</a></dd></div>}
      {p.email && <div><dt>{t("lnx.email")}</dt><dd><a href={`mailto:${p.email}`}>{p.email}</a></dd></div>}
      {ctx.address && <div><dt>{t("lnx.address")}</dt><dd>{ctx.address}</dd></div>}
      {p.mapUrl && <div><dt>{t("lnx.map")}</dt><dd><a href={p.mapUrl} target="_blank" rel="noopener noreferrer">{t("lws.directions")}</a></dd></div>}
    </dl>
  );
}

/** Closing: a tall brass-framed gateway holds the invitation; the ways to reach the lawyer stand beneath it. */
function Gate({ ctx, withHours }: { ctx: LnCtx; withHours?: boolean }) {
  const { t, p } = ctx;
  return (
    <section className="im-sec im-dark im-gate-s" id="contact"><div className="im-wrap">
      <Reveal className="im-gate">
        <p className="im-ch-e">{t("lws.contactEyebrow")}</p>
        <h2><ImWords text={t("lws.contactTitle")} /></h2>
        <p className="im-lead">{t("lws.contactText")}</p>
        <div className="im-cta-row">
          {ctx.book && <Link href="/book" className="im-btn im-btn-brass im-btn-lg"><span>{t("lws.bookCta")}</span><Arrow /></Link>}
          {ctx.waHref && <a href={ctx.waHref} target="_blank" rel="noopener noreferrer" className="im-btn im-btn-line im-btn-lg"><span>{t("lws.chat")}</span></a>}
          {!ctx.book && p.phone && <a href={`tel:${p.phone}`} className="im-btn im-btn-brass im-btn-lg" dir="ltr"><span>{p.phone}</span></a>}
        </div>
      </Reveal>
      <Reveal delay={0.1} className="im-gate-d"><Lines ctx={ctx} />{withHours && ctx.hasHours && <><h3 className="im-sm">{t("lws.hours")}</h3><Hours ctx={ctx} /></>}</Reveal>
    </div></section>
  );
}

function AboutSpread({ ctx, full }: { ctx: LnCtx; full?: boolean }) {
  const { t, p } = ctx; const l = ctx.lawyers[0];
  const ps = paras(l.bio || t("lws.bioDefault"));
  return (
    <section className="im-sec im-parch" id="about"><div className="im-wrap im-about">
      <div className="im-about-f"><ImParallax range={18}><Niche ctx={ctx} /></ImParallax><p className="im-cap"><b>{l.name}</b>{l.barLevel && <span>{l.barLevel}</span>}</p></div>
      <div className="im-about-t">
        <Reveal><p className="im-ch-e im-left">{t("lws.aboutEyebrow")}</p><h2>{l.name}</h2></Reveal>
        {p.headline && <Reveal delay={0.05}><blockquote className="im-pull">{p.headline}</blockquote></Reveal>}
        <Reveal delay={0.1}><div className={`im-bio${full ? "" : " im-bio-c"}`}>{ps.map((x, i) => <p key={i}>{x}</p>)}</div></Reveal>
        <Facts ctx={ctx} />
        <Steps ctx={ctx} />
        {!full && <Link href="/about" className="im-link"><span>{t("lnx.more")}</span><Arrow /></Link>}
      </div>
    </div></section>
  );
}

export function ImHome({ ctx }: { ctx: LnCtx }) {
  const { t, p } = ctx;
  const l = ctx.lawyers[0];
  const tail = [p.barLevel, p.officeCity].filter(Boolean).join("  ·  ");
  let k = 0; const R = () => roman(++k);
  return (
    <>
      <section className="im-hero">
        <ImColumns />
        <div className="im-wrap im-hero-in">
          <p className="im-hero-eye im-ent" style={d(0)}><span>{tail || t("lws.nav.about")}</span></p>
          <h1 className="im-hero-h">
            {p.title && <small className="im-ent" style={d(200)}>{p.title}</small>}
            <ImWords text={p.displayName} delay={2} />
          </h1>
          <div className="im-hero-g">
            <div className="im-hero-l im-ent" style={d(900)}>
              <p className="im-hero-deck">{p.headline || t("lws.bioDefault")}</p>
              <div className="im-cta-row">
                {ctx.book && <Link href="/book" className="im-btn im-btn-brass"><span>{t("lws.bookCta")}</span><Arrow /></Link>}
                {p.practiceAreas.length > 0 ? <Link href="/areas" className="im-quiet"><span>{t("lws.areasEyebrow")}</span></Link>
                  : p.phone ? <a href={`tel:${p.phone}`} className="im-quiet" dir="ltr"><span>{p.phone}</span></a> : null}
              </div>
            </div>
            <figure className="im-hero-fig im-ent" style={d(500)}><Niche ctx={ctx} eager /></figure>
            <div className="im-hero-r im-ent" style={d(1100)}><Plinth ctx={ctx} /></div>
          </div>
        </div>
        <a href="#im-next" className="im-scroll" aria-label={t("lnx.more")}><i aria-hidden="true" /></a>
      </section>

      {p.headline && l.bio && (
        <section className="im-sec im-parch im-mani" id="im-next"><div className="im-wrap">
          <Reveal><p className="im-mani-t">{p.headline}</p></Reveal>
          <Reveal delay={0.1}><Link href="/about" className="im-link"><span>{t("lws.aboutEyebrow")}</span><Arrow /></Link></Reveal>
        </div></section>
      )}

      {p.practiceAreas.length > 0 && (
        <section className="im-sec im-dark" id={p.headline && l.bio ? undefined : "im-next"}><div className="im-wrap">
          <Chapter n={R()} eyebrow={t("lws.areasEyebrow")} title={t("lws.areasTitle")} />
          <ol className="im-ins">{p.practiceAreas.slice(0, 8).map((a, i) => (
            <Reveal as="li" key={a.key} delay={Math.min(i, 5) * 0.05}>
              <Link href={areaHref(a)}><span className="im-ins-n">{rn(i)}</span><span className="im-ins-b"><h3>{a.title}</h3><p>{a.description || t("lws.areaDefault")}</p></span><span className="im-ins-a" aria-hidden="true"><Arrow /></span></Link>
            </Reveal>))}</ol>
          <div className="im-center"><Link href="/areas" className="im-link im-link-l"><span>{t("lnx.all")}</span><Arrow /></Link></div>
        </div></section>
      )}

      <AboutSpread ctx={ctx} />

      {p.services.length > 0 && (
        <section className="im-sec im-deep"><div className="im-wrap">
          <Chapter n={R()} eyebrow={t("lws.servicesEyebrow")} title={t("lws.servicesTitle")} />
          <Decrees ctx={ctx} limit={4} />
          <div className="im-center"><Link href="/services" className="im-link im-link-l"><span>{t("lnx.all")}</span><Arrow /></Link></div>
        </div></section>
      )}

      {ctx.book && (
        <section className="im-sec im-smoke"><div className="im-wrap">
          <Chapter n={R()} eyebrow={t("lws.bookEyebrow")} title={t("lws.bookSub")} />
          <Pillars ctx={ctx} />
        </div></section>
      )}

      {p.testimonials.length > 0 && (
        <section className="im-sec im-dark"><div className="im-wrap">
          <Chapter n={R()} eyebrow={t("lws.reviewsEyebrow")} title={t("lws.reviewsTitle")} />
          <ImQuotes items={p.testimonials.slice(0, 8)} labels={p.testimonials.slice(0, 8).map((_, i) => rn(i))} />
        </div></section>
      )}

      {p.faq.length > 0 && (
        <section className="im-sec im-parch"><div className="im-wrap im-narrow">
          <Chapter n={R()} eyebrow={t("lws.faqEyebrow")} title={t("lws.faqTitle")} />
          <ImAccordion items={p.faq.slice(0, 6)} labels={p.faq.slice(0, 6).map((_, i) => rn(i))} />
        </div></section>
      )}

      <Gate ctx={ctx} withHours />
      <span hidden>{l.name}</span>
    </>
  );
}

export function ImAbout({ ctx }: { ctx: LnCtx }) {
  const { t } = ctx;
  return (
    <>
      <Head ctx={ctx} title={t("lws.nav.about")} sub={ctx.p.headline} />
      <AboutSpread ctx={ctx} full />
      {creds(ctx).length > 0 && <section className="im-sec im-dark im-tight"><div className="im-wrap"><Plinth ctx={ctx} /></div></section>}
      <Gate ctx={ctx} />
    </>
  );
}

export function ImTeam({ ctx }: { ctx: LnCtx }) {
  const { t } = ctx;
  return (
    <>
      <Head ctx={ctx} title={t("lnx.team.title")} sub={t("lnx.team.sub")} />
      <section className="im-sec im-parch"><div className="im-wrap im-team">
        {ctx.lawyers.map((l, i) => (
          <Reveal key={l.key} className="im-member">
            <Niche ctx={ctx} />
            <div><span className="im-ins-n">{rn(i)}</span><h2>{l.name}</h2>{l.role && <p className="im-ch-e im-left">{l.role}</p>}
              {l.bio && <p className="im-lead im-clamp">{l.bio}</p>}
              {l.languages.length > 0 && <ul className="im-tags">{l.languages.map((x) => <li key={x}>{x}</li>)}</ul>}
              <Link href="/about" className="im-link"><span>{t("lnx.more")}</span><Arrow /></Link></div>
          </Reveal>
        ))}
      </div></section>
      <Gate ctx={ctx} />
    </>
  );
}

export function ImAreas({ ctx }: { ctx: LnCtx }) {
  const { t, p } = ctx;
  return (
    <>
      <Head ctx={ctx} title={t("lws.areasEyebrow")} sub={t("lws.areasTitle")} />
      <section className="im-sec im-dark im-tight">{p.practiceAreas.length === 0 ? <Empty ctx={ctx} /> : (
        <div className="im-wrap"><ol className="im-ins">{p.practiceAreas.map((a, i) => (
          <Reveal as="li" key={a.key} delay={Math.min(i, 5) * 0.05}>
            <Link href={areaHref(a)}><span className="im-ins-n">{rn(i)}</span><span className="im-ins-b"><h3>{a.title}</h3><p>{a.description || t("lws.areaDefault")}</p></span><span className="im-ins-a" aria-hidden="true"><Arrow /></span></Link>
          </Reveal>))}</ol></div>)}
      </section>
      <Gate ctx={ctx} />
    </>
  );
}

export function ImAreaDetail({ ctx, area, index }: { ctx: LnCtx; area: LnArea; index: number }) {
  const { t, p } = ctx;
  const others = p.practiceAreas.filter((a) => a.key !== area.key);
  return (
    <>
      <Head ctx={ctx} title={area.title} sub={area.description || t("lws.areaDefault")} numeral={rn(index)}
        crumb={<><Link href="/areas">{t("lws.areasEyebrow")}</Link><span aria-hidden="true">/</span><span aria-current="page">{rn(index)}</span></>} />
      <section className="im-sec im-parch"><div className="im-wrap im-split">
        <div>
          <Reveal><p className="im-ch-e im-left">{t("lws.areaAsk")}</p><p className="im-prose">{area.description || t("lws.areaDefault")}</p></Reveal>
          <Reveal><div className="im-note-b">
            <h2>{t("lnx.area.cta")}</h2><p>{t("lws.areaAskText")}</p>
            <div className="im-cta-row">
              {ctx.book && <Link href="/book" className="im-btn"><span>{t("lws.bookCta")}</span><Arrow /></Link>}
              {ctx.waHref && <a href={ctx.waHref} target="_blank" rel="noopener noreferrer" className="im-btn im-btn-line-d"><span>{t("lws.chat")}</span></a>}
            </div>
          </div></Reveal>
          {p.services.length > 0 && <div className="im-sub"><h2>{t("lws.servicesEyebrow")}</h2><Decrees ctx={ctx} limit={3} /></div>}
          {p.faq.length > 0 && <div className="im-sub"><h2>{t("lws.faqTitle")}</h2><ImAccordion items={p.faq.slice(0, 4)} labels={p.faq.slice(0, 4).map((_, i) => rn(i))} /></div>}
        </div>
        <aside className="im-stick">
          <div className="im-who"><Niche ctx={ctx} wide /><p><b>{ctx.name}</b>{ctx.lawyers[0].barLevel}</p></div>
          {others.length > 0 && <><p className="im-ch-e im-left" style={{ marginBlockStart: 36 }}>{t("lnx.otherAreas")}</p>
            <nav className="im-side" aria-label={t("lnx.otherAreas")}>{others.slice(0, 8).map((a) => <Link key={a.key} href={areaHref(a)}><span>{a.title}</span><Arrow /></Link>)}</nav></>}
        </aside>
      </div></section>
    </>
  );
}

export function ImServices({ ctx }: { ctx: LnCtx }) {
  const { t, p } = ctx;
  return (
    <>
      <Head ctx={ctx} title={t("lws.servicesEyebrow")} sub={t("lws.servicesTitle")} />
      <section className="im-sec im-deep im-tight">{p.services.length === 0 ? <Empty ctx={ctx} /> : <div className="im-wrap"><Decrees ctx={ctx} /></div>}</section>
      {ctx.book && <section className="im-sec im-smoke"><div className="im-wrap"><Chapter n={roman(1)} eyebrow={t("lws.bookEyebrow")} title={t("lws.bookSub")} /><Pillars ctx={ctx} /></div></section>}
      <Gate ctx={ctx} />
    </>
  );
}

export function ImContact({ ctx }: { ctx: LnCtx }) {
  const { t } = ctx;
  return (
    <>
      <Head ctx={ctx} title={t("lws.contactEyebrow")} sub={t("lws.contactTitle")} />
      <section className="im-sec im-parch"><div className="im-wrap im-two">
        <Reveal><p className="im-ch-e im-left">{t("lnx.office")}</p><Lines ctx={ctx} />
          <div className="im-cta-row">
            {ctx.book && <Link href="/book" className="im-btn"><span>{t("lws.bookCta")}</span><Arrow /></Link>}
            {ctx.waHref && <a href={ctx.waHref} target="_blank" rel="noopener noreferrer" className="im-btn im-btn-line-d"><span>{t("lws.chat")}</span></a>}
          </div></Reveal>
        <Reveal delay={0.1}><p className="im-ch-e im-left">{t("lws.hours")}</p>{ctx.hasHours ? <Hours ctx={ctx} /> : <p className="im-lead">{t("lws.closed")}</p>}</Reveal>
      </div></section>
    </>
  );
}

export function ImFaq({ ctx }: { ctx: LnCtx }) {
  const { t, p } = ctx;
  return (
    <>
      <Head ctx={ctx} title={t("lws.faqEyebrow")} sub={t("lws.faqTitle")} />
      <section className="im-sec im-parch im-tight">{p.faq.length === 0 ? <Empty ctx={ctx} /> : <div className="im-wrap im-narrow"><ImAccordion items={p.faq} labels={p.faq.map((_, i) => rn(i))} /></div>}</section>
      <Gate ctx={ctx} />
    </>
  );
}

export function ImReviews({ ctx }: { ctx: LnCtx }) {
  const { t, p } = ctx;
  return (
    <>
      <Head ctx={ctx} title={t("lws.reviewsEyebrow")} sub={t("lws.reviewsTitle")} />
      <section className="im-sec im-parch im-tight">{p.testimonials.length === 0 ? <Empty ctx={ctx} /> : (
        <div className="im-wrap im-wall">{p.testimonials.map((q, i) => (
          <Reveal key={i} delay={Math.min(i, 4) * 0.05}>
            <figure className="im-wq"><span className="im-wq-n">{rn(i)}</span><blockquote><p>{q.text}</p></blockquote><figcaption><b>{q.name}</b>{q.rating > 0 && <span role="img" aria-label={`${q.rating}/5`}>{"★".repeat(Math.max(0, Math.min(5, q.rating)))}</span>}</figcaption></figure>
          </Reveal>))}</div>)}
      </section>
      <Gate ctx={ctx} />
    </>
  );
}
