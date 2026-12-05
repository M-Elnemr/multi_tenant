"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useI18n } from "@/components/i18n-provider";
import type { LnNav } from "../shared/ctx";

/** Floating glass masthead: wide and airy at the top, compact and blurred once the page moves. Full-screen sheet on mobile. */
export function NxHeader({ brand, nav, book, bookLabel, lang, langHref }: { brand: ReactNode; nav: LnNav[]; book: boolean; bookLabel: string; lang: string; langHref: string }) {
  const { t } = useI18n();
  const path = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === path;
  const sheet = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 30);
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
    <header className="nx-head" data-scrolled={scrolled}>
      <div className="nx-head-in">
        {brand}
        <nav className="nx-nav" aria-label={t("lnx.menu")}>{nav.map((n) => <Link key={n.key} href={n.href} aria-current={cur(n.href)}>{n.label}</Link>)}</nav>
        <div className="nx-head-r">
          <a href={langHref} className="nx-lang" hrefLang={lang === "EN" ? "en" : "ar"}>{lang}</a>
          {book && <Link href="/book" className="nx-btn nx-btn-gold nx-head-cta"><span>{bookLabel}</span></Link>}
          <button type="button" className="nx-burger" aria-label={t("lnx.menu")} aria-expanded={open} onClick={() => setOpenAt(path)}><span /><span /></button>
        </div>
      </div>
      {open && (
        <div className="nx-sheet" role="dialog" aria-modal="true" aria-label={t("lnx.menu")} ref={sheet}>
          <div className="nx-sheet-top">{brand}<button type="button" className="nx-burger nx-x" aria-label={t("lnx.close")} onClick={() => setOpenAt(null)}><span /><span /></button></div>
          <nav>
            <Link href="/" onClick={() => setOpenAt(null)}><i>00</i>{t("lnx.home")}</Link>
            {nav.map((n, i) => <Link key={n.key} href={n.href} aria-current={cur(n.href)} onClick={() => setOpenAt(null)}><i>{String(i + 1).padStart(2, "0")}</i>{n.label}</Link>)}
          </nav>
          <div className="nx-sheet-foot">
            {book && <Link href="/book" className="nx-btn nx-btn-gold" onClick={() => setOpenAt(null)}><span>{bookLabel}</span></Link>}
            <a href={langHref} className="nx-btn nx-btn-ghost">{lang}</a>
          </div>
        </div>
      )}
    </header>
  );
}
