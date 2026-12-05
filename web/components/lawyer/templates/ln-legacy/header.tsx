"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useI18n } from "@/components/i18n-provider";
import { IArrow } from "../shared/icons";
import type { LnNav } from "../shared/ctx";

/** Sticky masthead: it tightens and gains a shadow after the first scroll. Desktop links with a current-page rule, a full-screen sheet on mobile. */
export function LcHeader({ brand, nav, book, bookLabel, lang, langHref }: { brand: ReactNode; nav: LnNav[]; book: boolean; bookLabel: string; lang: string; langHref: string }) {
  const { t } = useI18n();
  const path = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === path;
  const sheet = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 24);
    on(); window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") setOpenAt(null); };
    document.body.style.overflow = "hidden"; window.addEventListener("keydown", k);
    sheet.current?.querySelector<HTMLElement>("a,button")?.focus();
    return () => { document.body.style.overflow = ""; window.removeEventListener("keydown", k); };
  }, [open]);
  const cur = (href: string) => (path === href || path.startsWith(href + "/") ? "page" : undefined);
  return (
    <header className="lc-head" data-scrolled={scrolled}>
      <div className="lc-wrap lc-head-in">
        {brand}
        <nav className="lc-nav" aria-label={t("lnx.menu")}>{nav.map((n) => <Link key={n.key} href={n.href} aria-current={cur(n.href)}>{n.label}</Link>)}</nav>
        <div className="lc-head-r">
          <a href={langHref} className="lc-lang" hrefLang={lang === "EN" ? "en" : "ar"}>{lang}</a>
          {book && <Link href="/book" className="lc-btn lc-btn-gold lc-head-cta">{bookLabel}<IArrow className="lc-arrow" /></Link>}
          <button type="button" className="lc-burger" aria-label={t("lnx.menu")} aria-expanded={open} onClick={() => setOpenAt(path)}><span /><span /></button>
        </div>
      </div>
      {open && (
        <div className="lc-sheet" role="dialog" aria-modal="true" aria-label={t("lnx.menu")} ref={sheet}>
          <div className="lc-sheet-top">{brand}
            <button type="button" className="lc-burger lc-x" aria-label={t("lnx.close")} onClick={() => setOpenAt(null)}><span /><span /></button>
          </div>
          <nav>
            <Link href="/" onClick={() => setOpenAt(null)}><i>00</i>{t("lnx.home")}</Link>
            {nav.map((n, i) => <Link key={n.key} href={n.href} aria-current={cur(n.href)} onClick={() => setOpenAt(null)}><i>{String(i + 1).padStart(2, "0")}</i>{n.label}</Link>)}
          </nav>
          <div className="lc-sheet-foot">
            {book && <Link href="/book" className="lc-btn lc-btn-gold" onClick={() => setOpenAt(null)}>{bookLabel}<IArrow className="lc-arrow" /></Link>}
            <a href={langHref} className="lc-btn lc-btn-line">{lang}</a>
          </div>
        </div>
      )}
    </header>
  );
}
