"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useI18n } from "@/components/i18n-provider";
import type { LnNav } from "../shared/ctx";

/** Masthead over the picture: clear at the top of the page, a dark bronze-lined bar once it moves. Full-screen menu on phones. */
export function MnHeader({ brand, nav, book, bookLabel, lang, langHref }: { brand: ReactNode; nav: LnNav[]; book: boolean; bookLabel: string; lang: string; langHref: string }) {
  const { t } = useI18n();
  const path = usePathname();
  const [solid, setSolid] = useState(false);
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === path;
  const sheet = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const on = () => setSolid(window.scrollY > 40);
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
    <header className="mn-head" data-solid={solid}>
      <div className="mn-head-in">
        {brand}
        <nav className="mn-nav" aria-label={t("lnx.menu")}>{nav.map((n) => <Link key={n.key} href={n.href} aria-current={cur(n.href)}>{n.label}</Link>)}</nav>
        <div className="mn-head-r">
          <a href={langHref} className="mn-lang" hrefLang={lang === "EN" ? "en" : "ar"}>{lang}</a>
          {book && <Link href="/book" className="mn-pill">{bookLabel}</Link>}
          <button type="button" className="mn-burger" aria-label={t("lnx.menu")} aria-expanded={open} onClick={() => setOpenAt(path)}><i /><i /></button>
        </div>
      </div>
      {open && (
        <div className="mn-sheet" role="dialog" aria-modal="true" aria-label={t("lnx.menu")} ref={sheet}>
          <div className="mn-sheet-top">{brand}<button type="button" className="mn-burger mn-x" aria-label={t("lnx.close")} onClick={() => setOpenAt(null)}><i /><i /></button></div>
          <nav>
            <Link href="/" onClick={() => setOpenAt(null)}>{t("lnx.home")}</Link>
            {nav.map((n) => <Link key={n.key} href={n.href} aria-current={cur(n.href)} onClick={() => setOpenAt(null)}>{n.label}</Link>)}
          </nav>
          {book && <Link href="/book" className="mn-cta" onClick={() => setOpenAt(null)}>{bookLabel}</Link>}
        </div>
      )}
    </header>
  );
}
