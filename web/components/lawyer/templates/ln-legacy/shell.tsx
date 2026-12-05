import Link from "next/link";
import type { ReactNode } from "react";
import { VisitTracker } from "@/components/visit-tracker";
import { initials, type LnCtx } from "../shared/ctx";
import { lcFonts } from "./fonts";
import { LcHeader } from "./header";
import "./ln-legacy.css";

const WA = "M20.5 3.5A11.8 11.8 0 0 0 1.9 17.6L.4 23.5l6-1.6A11.8 11.8 0 0 0 20.5 3.5Zm-8.6 18.2c-1.8 0-3.5-.5-5-1.4l-.4-.2-3.6.9 1-3.5-.2-.4a9.8 9.8 0 1 1 8.2 4.6Zm5.4-7.3c-.3-.1-1.7-.9-2-1s-.5-.1-.7.1-.8 1-1 1.2-.4.2-.6.1a8 8 0 0 1-2.3-1.4 8.6 8.6 0 0 1-1.6-2c-.2-.3 0-.5.1-.6l.5-.6.3-.5a.6.6 0 0 0 0-.6c-.1-.1-.7-1.6-.9-2.2s-.5-.5-.7-.5h-.6a1.2 1.2 0 0 0-.9.4 3.7 3.7 0 0 0-1.1 2.7 6.4 6.4 0 0 0 1.4 3.4 14.7 14.7 0 0 0 5.6 4.9c2.1.9 2.9.9 3.9.8a3.3 3.3 0 0 0 2.2-1.6 2.7 2.7 0 0 0 .2-1.6c-.1-.1-.3-.2-.6-.3Z";

export function LcBrand({ ctx }: { ctx: LnCtx }) {
  return (
    <Link href="/" className="lc-brand">
      <span className="lc-mark">{/* eslint-disable-next-line @next/next/no-img-element */}{ctx.logo ? <img src={ctx.logo} alt="" width={46} height={46} /> : initials(ctx.firm)}</span>
      <span><b>{ctx.name}</b>{ctx.p.barLevel && <small>{ctx.p.barLevel}</small>}</span>
    </Link>
  );
}

/** LEGACY frame: midnight masthead that tightens on scroll, an editorial four-column footer with the firm's monogram, a WhatsApp button. */
export function LcShell({ ctx, children }: { ctx: LnCtx; children: ReactNode }) {
  const { p, t, name, nav, book } = ctx;
  const social = Object.entries(p.social ?? {}).filter(([, v]) => v);
  const open = ctx.hours.filter((h) => h.rows.length);
  return (
    <div className={`lc ${lcFonts}`}>
      <a href="#lc-main" className="lc-skip">{t("lnx.skip")}</a>
      <LcHeader brand={<LcBrand ctx={ctx} />} nav={nav} book={book} bookLabel={t("lws.bookCta")} lang={ctx.locale === "ar" ? "EN" : "عربي"} langHref={ctx.langHref} />
      {!ctx.inFrame && <VisitTracker />}
      <main id="lc-main">{children}</main>
      <footer className="lc-foot">
        <div className="lc-wrap">
          <div className="lc-foot-top">
            <p className="lc-foot-mono" aria-hidden="true">{initials(ctx.firm)}</p>
            <div><p className="lc-foot-name">{name}</p>{p.headline && <p className="lc-foot-tag">{p.headline}</p>}
              {ctx.book && <Link href="/book" className="lc-btn lc-btn-gold">{t("lws.bookCta")}</Link>}</div>
          </div>
          <div className="lc-foot-g">
            <div><h2>{t("lnx.menu")}</h2><ul><li><Link href="/">{t("lnx.home")}</Link></li>{nav.map((n) => <li key={n.key}><Link href={n.href}>{n.label}</Link></li>)}{book && <li><Link href="/booking">{t("lws.track")}</Link></li>}</ul></div>
            {p.practiceAreas.length > 0 && <div><h2>{t("lws.areasEyebrow")}</h2><ul>{p.practiceAreas.slice(0, 7).map((a) => <li key={a.key}><Link href={`/areas/${encodeURIComponent(a.key)}`}>{a.title}</Link></li>)}</ul></div>}
            <div><h2>{t("lws.nav.contact")}</h2><ul>
              {p.phone && <li><a href={`tel:${p.phone}`} dir="ltr">{p.phone}</a></li>}
              {p.email && <li><a href={`mailto:${p.email}`}>{p.email}</a></li>}
              {ctx.address && <li>{ctx.address}</li>}
              {p.mapUrl && <li><a href={p.mapUrl} target="_blank" rel="noopener noreferrer">{t("lws.directions")}</a></li>}
              {social.map(([k, v]) => <li key={k}><a href={v} target="_blank" rel="noopener noreferrer" style={{ textTransform: "capitalize" }}>{k}</a></li>)}
            </ul></div>
            <div><h2>{t("lws.hours")}</h2>{open.length ? <ul>{open.map((h) => <li key={h.w}>{h.name}: <span dir="ltr">{h.rows.join(" · ")}</span></li>)}</ul> : <ul><li>{t("lws.closed")}</li></ul>}</div>
          </div>
          <div className="lc-foot-b">
            <span>© {ctx.year} {name}</span>
            {p.barNumber && <span>{t("lws.barNo")}: <span dir="ltr">{p.barNumber}</span></span>}
            <Link href="/dashboard/login">{t("lws.staff")}</Link>
          </div>
        </div>
      </footer>
      {ctx.waHref && <a href={ctx.waHref} target="_blank" rel="noopener noreferrer" aria-label="WhatsApp" className="lc-wa"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={WA} /></svg></a>}
    </div>
  );
}
