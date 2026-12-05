import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { money } from "@/lib/format";
import { IArrow } from "../shared/icons";
import { CountUp, Reveal } from "../shared/motion";
import { initials, type LnArea, type LnCtx } from "../shared/ctx";
import { NxAccordion, NxMagnet, NxPanels, NxParallax, NxQuotes, NxSpot, NxStory, NxTimeline } from "./fx";
import { NxMarquee, NxWords } from "./parts";

const Arrow = () => <IArrow className="nx-arrow" />;
const num = (ctx: LnCtx, i: number) => new Intl.NumberFormat(ctx.locale === "ar" ? "ar-EG" : "en-GB", { minimumIntegerDigits: 2, useGrouping: false }).format(i + 1);
const areaHref = (a: LnArea) => `/areas/${encodeURIComponent(a.key)}`;
const d = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;

/** Dark opener of every inner page: breadcrumb, a headline that rises word by word, one line of context, and a drawn gold rule. */
function Head({ ctx, title, sub, crumb, index }: { ctx: LnCtx; title: string; sub?: string; crumb?: ReactNode; index?: string }) {
  return (
    <section className="nx-ph">
      {index && <span className="nx-ph-n" aria-hidden="true">{index}</span>}
      <div className="nx-wrap">
        <nav className="nx-crumb" aria-label="breadcrumb"><Link href="/">{ctx.t("lnx.home")}</Link><span aria-hidden="true">/</span>{crumb ?? <span aria-current="page">{title}</span>}</nav>
        <h1><NxWords text={title} grad={1} /></h1>
        {sub && <p className="nx-ent" style={d(420)}>{sub}</p>}
        <i className="nx-rule" aria-hidden="true" />
      </div>
    </section>
  );
}

function SecHead({ eyebrow, title, children, tone }: { eyebrow: string; title: string; children?: ReactNode; tone?: "ivory" }) {
  return (
    <div className={`nx-sh${tone ? " nx-sh-iv" : ""}`}>
      <Reveal><p className="nx-eye">{eyebrow}</p><h2>{title}</h2></Reveal>
      {children}
    </div>
  );
}

function Cta({ ctx }: { ctx: LnCtx }) {
  const { t, p } = ctx;
  return (
    <NxSpot className="nx-final">
      <div className="nx-wrap">
        <Reveal><p className="nx-eye">{t("lws.contactEyebrow")}</p><h2><NxWords text={t("lws.contactTitle")} grad={2} /></h2></Reveal>
        <div className="nx-cta-row">
          {ctx.book && <NxMagnet href="/book" className="nx-btn nx-btn-gold nx-btn-lg"><span>{t("lws.bookCta")}</span><Arrow /></NxMagnet>}
          {ctx.waHref && <a href={ctx.waHref} target="_blank" rel="noopener noreferrer" className="nx-btn nx-btn-ghost nx-btn-lg"><span>{t("lws.chat")}</span></a>}
          {!ctx.book && p.phone && <a href={`tel:${p.phone}`} className="nx-btn nx-btn-gold nx-btn-lg" dir="ltr"><span>{p.phone}</span></a>}
        </div>
      </div>
    </NxSpot>
  );
}

function Empty({ ctx }: { ctx: LnCtx }) {
  return (
    <div className="nx-wrap"><div className="nx-empty"><i aria-hidden="true" /><h2>{ctx.t("lnx.empty.title")}</h2><p>{ctx.t("lnx.empty.text")}</p>
      {ctx.book && <Link href="/book" className="nx-btn nx-btn-gold"><span>{ctx.t("lws.bookCta")}</span><Arrow /></Link>}</div></div>
  );
}

/** The lawyer's portrait in a slab with softly rounded corners. Without a photo: a monogram on a lit slab (nothing invented). */
function Slab({ ctx, eager, tall }: { ctx: LnCtx; eager?: boolean; tall?: boolean }) {
  const l = ctx.lawyers[0];
  return (
    <div className={`nx-slab${tall ? " nx-slab-t" : ""}`}>
      {l.photoUrl
        /* eslint-disable-next-line @next/next/no-img-element */
        ? <img src={l.photoUrl} width={640} height={800} alt={`${l.name}${ctx.p.officeCity ? ` – ${ctx.locale === "ar" ? "محامي في" : "lawyer in"} ${ctx.p.officeCity}` : ""}`} loading={eager ? "eager" : "lazy"} decoding="async" {...(eager ? { fetchPriority: "high" as const } : {})} />
        : <span className="nx-slab-mono" aria-hidden="true">{initials(ctx.p.displayName)}</span>}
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

function Ledger({ ctx }: { ctx: LnCtx }) {
  const c = creds(ctx);
  if (!c.length) return null;
  return (
    <div className="nx-ledger" data-n={c.length}>
      {c.map((x, i) => <Reveal key={i} delay={i * 0.08}><div className={`nx-cell${x.count ? "" : " nx-cell-t"}`}><b dir="auto">{x.count ? <CountUp text={x.v} /> : x.v}</b><span>{x.k}</span></div></Reveal>)}
    </div>
  );
}

function Tickets({ ctx, limit }: { ctx: LnCtx; limit?: number }) {
  const { t, locale, currency } = ctx;
  return (
    <div className="nx-tix">
      {ctx.p.services.slice(0, limit).map((s, i) => {
        const price = s.priceMinor == null ? null : s.priceMinor === 0 ? t("lws.free") : money(s.priceMinor, currency, locale);
        return (
          <Reveal key={s.id} delay={Math.min(i, 4) * 0.06}>
            <article className="nx-tk">
              <span className="nx-tk-n" aria-hidden="true">{num(ctx, i)}</span>
              <div className="nx-tk-t"><h3>{s.name}</h3>{s.description && <p>{s.description}</p>}
                <ul><li>{t("lws.minutes", { n: s.durationMinutes })}</li><li>{t(`lws.mode.${s.mode}`)}</li></ul></div>
              <div className="nx-tk-p">{price && <b>{price}</b>}{ctx.book && <Link href={`/book?service=${s.id}`} className="nx-btn nx-btn-gold nx-btn-sm"><span>{t("lws.book")}</span><Arrow /></Link>}</div>
            </article>
          </Reveal>
        );
      })}
    </div>
  );
}

function Story({ ctx }: { ctx: LnCtx }) {
  const steps = [1, 2, 3].map((n) => ({ n: num(ctx, n - 1), title: ctx.t(`lws.step${n}`), text: ctx.t(`lws.step${n}d`) }));
  return <NxStory steps={steps} />;
}

function Facts({ ctx }: { ctx: LnCtx }) {
  const { t } = ctx; const l = ctx.lawyers[0];
  const rows: [string, string, boolean?][] = [];
  if (l.barLevel) rows.push([t("lnx.rank"), l.barLevel]);
  if (l.barNumber) rows.push([t("lws.barNo"), l.barNumber, true]);
  if (l.languages.length) rows.push([t("lws.languages"), l.languages.join("، ")]);
  if (l.years > 0) rows.push([t("lws.years"), `${l.years}+`, true]);
  if (!rows.length) return null;
  return <dl className="nx-facts">{rows.map(([k, v, ltr]) => <div key={k}><dt>{k}</dt><dd dir={ltr ? "ltr" : undefined}>{v}</dd></div>)}</dl>;
}

function Hours({ ctx }: { ctx: LnCtx }) {
  return <dl className="nx-hours">{ctx.hours.map((h) => <div key={h.w}><dt>{h.name}</dt><dd dir="ltr">{h.rows.length ? h.rows.join(" · ") : ctx.t("lws.closed")}</dd></div>)}</dl>;
}

function Lines({ ctx }: { ctx: LnCtx }) {
  const { t, p } = ctx;
  return (
    <div className="nx-lines">
      {p.phone && <div><b>{t("lnx.phone")}</b><a href={`tel:${p.phone}`} dir="ltr">{p.phone}</a></div>}
      {p.email && <div><b>{t("lnx.email")}</b><a href={`mailto:${p.email}`}>{p.email}</a></div>}
      {ctx.address && <div><b>{t("lnx.address")}</b><span>{ctx.address}</span></div>}
      {p.mapUrl && <div><b>{t("lnx.map")}</b><a href={p.mapUrl} target="_blank" rel="noopener noreferrer" className="nx-gold">{t("lws.directions")}</a></div>}
    </div>
  );
}

const paras = (s: string) => s.split(/\n{2,}/).map((x) => x.trim()).filter(Boolean);

/** The lawyer's story as an editorial spread on ivory: pinned portrait, a pull-quote, the biography, the qualifications as a drawn timeline. */
function Story2({ ctx, full }: { ctx: LnCtx; full?: boolean }) {
  const { t, p } = ctx; const l = ctx.lawyers[0];
  const ps = paras(l.bio || t("lws.bioDefault"));
  return (
    <section className="nx-sec nx-ivory" id="about"><div className="nx-wrap nx-edit">
      <div className="nx-edit-p"><NxParallax range={24}><Slab ctx={ctx} tall /></NxParallax></div>
      <div className="nx-edit-t">
        <Reveal><p className="nx-eye">{t("lws.aboutEyebrow")}</p><h2>{l.name}</h2></Reveal>
        {p.headline && <Reveal delay={0.05}><blockquote className="nx-pull">{p.headline}</blockquote></Reveal>}
        <Reveal delay={0.1}><div className={`nx-bio${full ? "" : " nx-bio-c"}`}>{ps.map((x, i) => <p key={i}>{x}</p>)}</div></Reveal>
        <Facts ctx={ctx} />
        {l.education.length > 0 && <div className="nx-edu"><h3>{t("lnx.education")}</h3><NxTimeline items={l.education} /></div>}
        {!full && <Link href="/about" className="nx-btn nx-btn-dark"><span>{t("lnx.more")}</span><Arrow /></Link>}
      </div>
    </div></section>
  );
}

export function NxHome({ ctx }: { ctx: LnCtx }) {
  const { t, p } = ctx;
  const l = ctx.lawyers[0];
  const chips = creds(ctx).slice(0, 3);
  const place = p.officeCity;
  const ticker = p.practiceAreas.length ? p.practiceAreas.map((a) => a.title) : p.services.map((s) => s.name);
  return (
    <>
      <NxSpot className="nx-hero">
        {p.coverUrl && /* eslint-disable-next-line @next/next/no-img-element */ <img className="nx-hero-bg" src={p.coverUrl} alt="" width={1600} height={900} decoding="async" />}
        <i className="nx-grid" aria-hidden="true" /><i className="nx-glow" aria-hidden="true" /><i className="nx-spot" aria-hidden="true" />
        <div className="nx-wrap nx-hero-in">
          <div className="nx-hero-t">
            <p className="nx-chip nx-ent" style={d(0)}><i aria-hidden="true" />{[p.barLevel, place].filter(Boolean).join("  ·  ") || t("lws.nav.about")}</p>
            {p.title && <p className="nx-hero-title nx-ent" style={d(120)}>{p.title}</p>}
            <h1><NxWords text={p.displayName} grad={1} delay={2} /></h1>
            <p className="nx-deck nx-ent" style={d(620)}>{p.headline || t("lws.bioDefault")}</p>
            <div className="nx-cta-row nx-ent" style={d(780)}>
              {ctx.book && <NxMagnet href="/book" className="nx-btn nx-btn-gold nx-btn-lg"><span>{t("lws.bookCta")}</span><Arrow /></NxMagnet>}
              {p.practiceAreas.length > 0 ? <Link href="/areas" className="nx-btn nx-btn-ghost nx-btn-lg"><span>{t("lws.areasEyebrow")}</span></Link>
                : p.phone ? <a href={`tel:${p.phone}`} className="nx-btn nx-btn-ghost nx-btn-lg" dir="ltr"><span>{p.phone}</span></a> : null}
            </div>
          </div>
          <div className="nx-hero-p nx-ent" style={d(300)}>
            <span className="nx-hero-ghost" aria-hidden="true">{initials(p.displayName)}</span>
            <Slab ctx={ctx} eager />
            {chips.map((c, i) => <p key={i} className="nx-fl" data-i={i}><b dir="auto">{c.count ? <CountUp text={c.v} /> : c.v}</b><span>{c.k}</span></p>)}
          </div>
        </div>
        <a href="#nx-next" className="nx-scroll" aria-label={t("lnx.more")}><i aria-hidden="true" /></a>
      </NxSpot>

      {ticker.length > 0 && <div id="nx-next"><NxMarquee label={t("lws.areasEyebrow")} items={ticker.map((x) => <span key={x}>{x}</span>)} /></div>}

      {creds(ctx).length > 0 && <section className="nx-sec nx-tight"><div className="nx-wrap"><Ledger ctx={ctx} /></div></section>}

      {p.practiceAreas.length > 0 && (
        <section className="nx-sec"><div className="nx-wrap">
          <SecHead eyebrow={t("lws.areasEyebrow")} title={t("lws.areasTitle")}><Link href="/areas" className="nx-link">{t("lnx.all")}<Arrow /></Link></SecHead>
          <NxPanels more={t("lnx.more")} items={p.practiceAreas.slice(0, 6).map((a, i) => ({ key: a.key, n: num(ctx, i), title: a.title, text: a.description || t("lws.areaDefault") }))} />
        </div></section>
      )}

      <Story2 ctx={ctx} />

      {ctx.book && (
        <section className="nx-sec nx-journey"><div className="nx-wrap">
          <SecHead eyebrow={t("lws.bookEyebrow")} title={t("lws.bookSub")} />
          <Story ctx={ctx} />
        </div></section>
      )}

      {p.services.length > 0 && (
        <section className="nx-sec"><div className="nx-wrap">
          <SecHead eyebrow={t("lws.servicesEyebrow")} title={t("lws.servicesTitle")}><Link href="/services" className="nx-link">{t("lnx.all")}<Arrow /></Link></SecHead>
          <Tickets ctx={ctx} limit={4} />
        </div></section>
      )}

      {p.testimonials.length > 0 && (
        <section className="nx-sec nx-voices"><div className="nx-wrap">
          <SecHead eyebrow={t("lws.reviewsEyebrow")} title={t("lws.reviewsTitle")} />
          <NxQuotes items={p.testimonials.slice(0, 8)} prev="‹" next="›" />
        </div></section>
      )}

      {p.faq.length > 0 && (
        <section className="nx-sec"><div className="nx-wrap nx-faq">
          <div className="nx-faq-h"><SecHead eyebrow={t("lws.faqEyebrow")} title={t("lws.faqTitle")} /></div>
          <NxAccordion items={p.faq.slice(0, 6)} />
        </div></section>
      )}

      <NxSpot className="nx-final nx-contact"><div className="nx-wrap nx-ct" id="contact">
        <Reveal><p className="nx-eye">{t("lws.contactEyebrow")}</p><h2><NxWords text={t("lws.contactTitle")} grad={2} /></h2><p className="nx-lead">{t("lws.contactText")}</p>
          <Lines ctx={ctx} />
          <div className="nx-cta-row">
            {ctx.book && <NxMagnet href="/book" className="nx-btn nx-btn-gold nx-btn-lg"><span>{t("lws.bookCta")}</span><Arrow /></NxMagnet>}
            {ctx.waHref && <a href={ctx.waHref} target="_blank" rel="noopener noreferrer" className="nx-btn nx-btn-ghost nx-btn-lg"><span>{t("lws.chat")}</span></a>}
          </div>
        </Reveal>
        {ctx.hasHours && <Reveal delay={0.1}><div className="nx-glass"><h2>{t("lws.hours")}</h2><Hours ctx={ctx} /></div></Reveal>}
      </div></NxSpot>
      <span hidden>{l.name}</span>
    </>
  );
}

export function NxAbout({ ctx }: { ctx: LnCtx }) {
  const { t } = ctx;
  return (
    <>
      <Head ctx={ctx} title={t("lws.nav.about")} sub={ctx.p.headline} />
      <Story2 ctx={ctx} full />
      {creds(ctx).length > 0 && <section className="nx-sec nx-tight"><div className="nx-wrap"><Ledger ctx={ctx} /></div></section>}
      <Cta ctx={ctx} />
    </>
  );
}

export function NxTeam({ ctx }: { ctx: LnCtx }) {
  const { t } = ctx;
  return (
    <>
      <Head ctx={ctx} title={t("lnx.team.title")} sub={t("lnx.team.sub")} />
      <section className="nx-sec"><div className="nx-wrap nx-team">
        {ctx.lawyers.map((l) => (
          <Reveal key={l.key} className="nx-member">
            <Slab ctx={ctx} tall />
            <div><h2>{l.name}</h2>{l.role && <p className="nx-eye">{l.role}</p>}
              {l.bio && <p className="nx-bio-c nx-lead">{l.bio}</p>}
              {l.languages.length > 0 && <ul className="nx-tags">{l.languages.map((x) => <li key={x}>{x}</li>)}</ul>}
              <Link href="/about" className="nx-btn nx-btn-ghost"><span>{t("lnx.more")}</span><Arrow /></Link></div>
          </Reveal>
        ))}
      </div></section>
      <Cta ctx={ctx} />
    </>
  );
}

export function NxAreas({ ctx }: { ctx: LnCtx }) {
  const { t, p } = ctx;
  return (
    <>
      <Head ctx={ctx} title={t("lws.areasEyebrow")} sub={t("lws.areasTitle")} />
      <section className="nx-sec nx-tight">{p.practiceAreas.length === 0 ? <Empty ctx={ctx} /> : (
        <div className="nx-wrap"><ul className="nx-index">{p.practiceAreas.map((a, i) => (
          <Reveal as="li" key={a.key} delay={Math.min(i, 5) * 0.05}>
            <Link href={areaHref(a)}><span className="nx-ix-n">{num(ctx, i)}</span><span className="nx-ix-t">{a.title}</span><span className="nx-ix-d">{a.description || t("lws.areaDefault")}</span><span className="nx-ix-a" aria-hidden="true"><Arrow /></span></Link>
          </Reveal>))}</ul></div>)}
      </section>
      <Cta ctx={ctx} />
    </>
  );
}

export function NxAreaDetail({ ctx, area, index }: { ctx: LnCtx; area: LnArea; index: number }) {
  const { t, p } = ctx;
  const others = p.practiceAreas.filter((a) => a.key !== area.key);
  return (
    <>
      <Head ctx={ctx} title={area.title} sub={area.description || t("lws.areaDefault")} index={num(ctx, index)}
        crumb={<><Link href="/areas">{t("lws.areasEyebrow")}</Link><span aria-hidden="true">/</span><span aria-current="page">{num(ctx, index)}</span></>} />
      <section className="nx-sec"><div className="nx-wrap nx-split">
        <div>
          <Reveal><p className="nx-eye">{t("lws.areaAsk")}</p><p className="nx-prose">{area.description || t("lws.areaDefault")}</p></Reveal>
          <Reveal><div className="nx-glass nx-glass-g">
            <h2>{t("lnx.area.cta")}</h2><p>{t("lws.areaAskText")}</p>
            <div className="nx-cta-row">
              {ctx.book && <Link href="/book" className="nx-btn nx-btn-gold"><span>{t("lws.bookCta")}</span><Arrow /></Link>}
              {ctx.waHref && <a href={ctx.waHref} target="_blank" rel="noopener noreferrer" className="nx-btn nx-btn-ghost"><span>{t("lws.chat")}</span></a>}
            </div>
          </div></Reveal>
          {p.services.length > 0 && <div className="nx-sub"><h2>{t("lws.servicesEyebrow")}</h2><Tickets ctx={ctx} limit={3} /></div>}
          {p.faq.length > 0 && <div className="nx-sub"><h2>{t("lws.faqTitle")}</h2><NxAccordion items={p.faq.slice(0, 4)} /></div>}
        </div>
        <aside className="nx-stick">
          <div className="nx-who"><Slab ctx={ctx} /><p><b>{ctx.name}</b>{ctx.lawyers[0].barLevel}</p></div>
          {others.length > 0 && <><p className="nx-eye" style={{ marginBlockStart: 36 }}>{t("lnx.otherAreas")}</p>
            <nav className="nx-side" aria-label={t("lnx.otherAreas")}>{others.slice(0, 8).map((a) => <Link key={a.key} href={areaHref(a)}><span>{a.title}</span><Arrow /></Link>)}</nav></>}
        </aside>
      </div></section>
    </>
  );
}

export function NxServices({ ctx }: { ctx: LnCtx }) {
  const { t, p } = ctx;
  return (
    <>
      <Head ctx={ctx} title={t("lws.servicesEyebrow")} sub={t("lws.servicesTitle")} />
      <section className="nx-sec nx-tight">{p.services.length === 0 ? <Empty ctx={ctx} /> : <div className="nx-wrap"><Tickets ctx={ctx} /></div>}</section>
      {ctx.book && <section className="nx-sec nx-journey"><div className="nx-wrap"><SecHead eyebrow={t("lws.bookEyebrow")} title={t("lws.bookSub")} /><Story ctx={ctx} /></div></section>}
      <Cta ctx={ctx} />
    </>
  );
}

export function NxContact({ ctx }: { ctx: LnCtx }) {
  const { t } = ctx;
  return (
    <>
      <Head ctx={ctx} title={t("lws.contactEyebrow")} sub={t("lws.contactTitle")} />
      <section className="nx-sec"><div className="nx-wrap nx-ct nx-ct-p">
        <Reveal><p className="nx-eye">{t("lnx.office")}</p><Lines ctx={ctx} />
          <div className="nx-cta-row">
            {ctx.book && <NxMagnet href="/book" className="nx-btn nx-btn-gold nx-btn-lg"><span>{t("lws.bookCta")}</span><Arrow /></NxMagnet>}
            {ctx.waHref && <a href={ctx.waHref} target="_blank" rel="noopener noreferrer" className="nx-btn nx-btn-ghost nx-btn-lg"><span>{t("lws.chat")}</span></a>}
          </div>
        </Reveal>
        <Reveal delay={0.1}><div className="nx-glass"><h2>{t("lws.hours")}</h2>{ctx.hasHours ? <Hours ctx={ctx} /> : <p>{t("lws.closed")}</p>}</div></Reveal>
      </div></section>
    </>
  );
}

export function NxFaq({ ctx }: { ctx: LnCtx }) {
  const { t, p } = ctx;
  return (
    <>
      <Head ctx={ctx} title={t("lws.faqEyebrow")} sub={t("lws.faqTitle")} />
      <section className="nx-sec nx-tight">{p.faq.length === 0 ? <Empty ctx={ctx} /> : <div className="nx-wrap nx-narrow"><NxAccordion items={p.faq} /></div>}</section>
      <Cta ctx={ctx} />
    </>
  );
}

export function NxReviews({ ctx }: { ctx: LnCtx }) {
  const { t, p } = ctx;
  return (
    <>
      <Head ctx={ctx} title={t("lws.reviewsEyebrow")} sub={t("lws.reviewsTitle")} />
      <section className="nx-sec nx-tight">{p.testimonials.length === 0 ? <Empty ctx={ctx} /> : (
        <div className="nx-wrap nx-wall">{p.testimonials.map((q, i) => (
          <Reveal key={i} delay={Math.min(i, 4) * 0.05}>
            <figure className="nx-wq"><blockquote><p>{q.text}</p></blockquote><figcaption><b>{q.name}</b>{q.rating > 0 && <span role="img" aria-label={`${q.rating}/5`}>{"★".repeat(Math.max(0, Math.min(5, q.rating)))}</span>}</figcaption></figure>
          </Reveal>))}</div>)}
      </section>
      <Cta ctx={ctx} />
    </>
  );
}
