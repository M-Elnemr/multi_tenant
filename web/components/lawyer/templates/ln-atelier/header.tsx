"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useI18n } from "@/components/i18n-provider";
import type { LnNav } from "../shared/ctx";

/** Quiet masthead: brand, plain text links and one underlined call to action on a hairline. It slides away when reading down and returns when scrolling up. Full-screen numbered index on mobile. */
export function AtHeader({ brand, nav, book, bookLabel, lang, langHref }: { brand: ReactNode; nav: LnNav[]; book: boolean; bookLabel: string; lang: string; langHref: string }) {
  const { t } = useI18n();
  const path = usePathname();
  const [hide, setHide] = useState(false);
  const [top, setTop] = useState(true);
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === path;
  const sheet = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let last = window.scrollY;
    const on = () => { const y = window.scrollY; setTop(y < 20); const d = y - last; if (Math.abs(d) > 6) { setHide(y > 240 && d > 0); last = y; } };
    window.addEventListener("scroll", on, { passive: true });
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
    <header className="at-head" data-hide={hide && !open} data-top={top}>
      <div className="at-head-in">
        {brand}
        <nav className="at-nav" aria-label={t("lnx.menu")}>{nav.map((n) => <Link key={n.key} href={n.href} aria-current={cur(n.href)}><span>{n.label}</span></Link>)}</nav>
        <div className="at-head-r">
          <a href={langHref} className="at-lang" hrefLang={lang === "EN" ? "en" : "ar"}>{lang}</a>
          {book && <Link href="/book" className="at-cta at-head-cta"><span>{bookLabel}</span><i aria-hidden="true" /></Link>}
          <button type="button" className="at-burger" aria-label={t("lnx.menu")} aria-expanded={open} onClick={() => setOpenAt(path)}><span>{t("lnx.menu")}</span><i /></button>
        </div>
      </div>
      {open && (
        <div className="at-sheet" role="dialog" aria-modal="true" aria-label={t("lnx.menu")} ref={sheet}>
          <div className="at-sheet-top">{brand}<button type="button" className="at-burger" aria-label={t("lnx.close")} onClick={() => setOpenAt(null)}><span>{t("lnx.close")}</span><i /></button></div>
          <nav>
            <Link href="/" onClick={() => setOpenAt(null)}><i>00</i>{t("lnx.home")}</Link>
            {nav.map((n, i) => <Link key={n.key} href={n.href} aria-current={cur(n.href)} onClick={() => setOpenAt(null)}><i>{String(i + 1).padStart(2, "0")}</i>{n.label}</Link>)}
          </nav>
          <div className="at-sheet-foot">{book && <Link href="/book" className="at-cta at-cta-l" onClick={() => setOpenAt(null)}><span>{bookLabel}</span><i aria-hidden="true" /></Link>}<a href={langHref} className="at-lang">{lang}</a></div>
        </div>
      )}
    </header>
  );
}
