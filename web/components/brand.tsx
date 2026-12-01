"use client";

import Link from "next/link";
import { useI18n } from "./i18n-provider";
import { brandOf } from "@/lib/brand-data";

/** The brand of the page (Elmanassa, or Elmustashar on the lawyers' domain and for law offices), read from the page context the root layout fills per host. */
export function useBrand() { return brandOf(useI18n().brand); }

/** The brand's name in the page language («المستشار» / Elmustashar; Elmanassa keeps its own translated name). */
export function BrandName({ fallback }: { fallback: string }) {
  const { locale, brand } = useI18n();
  const b = brandOf(brand);
  return <>{b.id === "elmustashar" ? (locale === "ar" ? b.nameAr : b.nameEn) : fallback}</>;
}

/* eslint-disable @next/next/no-img-element */
export function LogoMark({ className = "h-9 w-9" }: { className?: string }) {
  const b = useBrand();
  return <img src={b.logo} alt="" className={`${className} shrink-0 ${b.id === "elmustashar" ? "rounded-[22%] object-cover" : "object-contain"}`} />;
}

/** The platform logo with its name (the Elmustashar mark on lawyer pages, Elmanassa's elsewhere). */
export function Logo({ name, className = "h-9 w-9", href = "/", textClass = "text-lg font-bold" }: { name: string; className?: string; href?: string | null; textClass?: string }) {
  const body = (
    <>
      <LogoMark className={className} />
      <span className={`${textClass} text-gradient`}><BrandName fallback={name} /></span>
    </>
  );
  return href ? <Link href={href} className="inline-flex items-center gap-2.5">{body}</Link> : <span className="inline-flex items-center gap-2.5">{body}</span>;
}

/** Small "Powered by" mark shown on tenant sites; a law office shows Elmustashar, never Elmanassa. */
export function PoweredBy({ label, name }: { label: string; name: string }) {
  const b = useBrand();
  return (
    <a href={b.url} target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 text-xs text-slate-400 transition hover:text-slate-600">
      <LogoMark className="h-4 w-4" />
      <span>{label} <b className="font-semibold"><BrandName fallback={name} /></b></span>
    </a>
  );
}
