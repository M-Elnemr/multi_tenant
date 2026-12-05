"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useI18n } from "@/components/i18n-provider";
import type { LnNav } from "../shared/ctx";

/** House-style masthead: the crest in the middle, the links split to either side, a brass rule beneath. Transparent over the hero, solid once the page moves. Full-screen sheet on mobile. */
export function ImHeader({ crest, nav, book, bookLabel, lang, langHref }: { crest: ReactNode; nav: LnNav[]; book: boolean; bookLabel: string; lang: string; langHref: string }) {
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
  const half = Math.ceil(nav.length / 2);
  const L = nav.slice(0, half), R = nav.slice(half);
  const link = (n: LnNav) => <Link key={n.key} href={n.href} aria-current={cur(n.href)}><span>{n.label}</span></Link>;
  return (
    <header className="im-head" data-solid={solid}>
      <div className="im-head-in">
        <nav className="im-nav im-nav-a" aria-label={t("lnx.menu")}>{L.map(link)}</nav>
        <div className="im-crest-w">{crest}</div>
        <div className="im-nav im-nav-b">
          {R.length > 0 && <nav aria-label={t("lnx.menu")}>{R.map(link)}</nav>}
          <a href={langHref} className="im-lang" hrefLang={lang === "EN" ? "en" : "ar"}>{lang}</a>
          {book && <Link href="/book" className="im-seal-cta"><span>{bookLabel}</span></Link>}
        </div>
        <button type="button" className="im-burger" aria-label={t("lnx.menu")} aria-expanded={open} onClick={() => setOpenAt(path)}><i /><i /><i /></button>
        <a href={langHref} className="im-lang im-lang-m" hrefLang={lang === "EN" ? "en" : "ar"}>{lang}</a>
      </div>
      {open && (
        <div className="im-sheet" role="dialog" aria-modal="true" aria-label={t("lnx.menu")} ref={sheet}>
          <div className="im-sheet-top">{crest}<button type="button" className="im-burger im-x" aria-label={t("lnx.close")} onClick={() => setOpenAt(null)}><i /><i /><i /></button></div>
          <nav>
            <Link href="/" onClick={() => setOpenAt(null)}><i>·</i>{t("lnx.home")}</Link>
            {nav.map((n) => <Link key={n.key} href={n.href} aria-current={cur(n.href)} onClick={() => setOpenAt(null)}><i>·</i>{n.label}</Link>)}
          </nav>
          {book && <Link href="/book" className="im-btn im-btn-brass" onClick={() => setOpenAt(null)}><span>{bookLabel}</span></Link>}
        </div>
      )}
    </header>
  );
}
