import Link from "next/link";
import { BrandName, Logo, LogoMark } from "@/components/brand";
import { PlatformAccountLinks, PlatformFooterLinks } from "@/components/platform-bits";
import { currentHost } from "@/lib/backend";
import { getT } from "@/lib/i18n-server";
import { resolveHost } from "@/lib/tenant";

export default async function PlatformLayout({ children }: { children: React.ReactNode }) {
  const { t, locale } = await getT();
  const info = await resolveHost(await currentHost());
  if (info.kind === "PLATFORM" && info.lawyerSite) return <LawyerSiteShell locale={locale} brand={t("brand.name")}>{children}</LawyerSiteShell>;
  const lang = <a href={`/api/lang?l=${locale === "ar" ? "en" : "ar"}`} className="rounded-lg px-2 py-1 text-sm font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-900">{locale === "ar" ? "EN" : "عربي"}</a>;
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="glass sticky top-0 z-40 border-b border-slate-200/70">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-2.5">
          <Logo name={t("brand.name")} className="h-10 w-10" textClass="text-xl font-extrabold" />
          <nav className="flex items-center gap-1 text-sm sm:gap-3">
            <Link href="/pricing" className="hidden rounded-lg px-3 py-2 font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 sm:block">{t("nav.pricing")}</Link>
            <PlatformAccountLinks />
            {lang}
          </nav>
        </div>
      </header>
      <main className="flex-1 pb-16 sm:pb-0">{children}</main>
      <footer className="border-t border-slate-200/70 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-8 sm:flex-row">
          <div className="flex items-center gap-3"><LogoMark className="h-9 w-9" /><span className="font-bold text-ink"><BrandName fallback={t("brand.name")} /></span></div>
          <nav className="flex items-center gap-5 text-sm text-slate-500">
            <Link href="/pricing" className="hover:text-slate-900">{t("nav.pricing")}</Link>
            <PlatformFooterLinks className="hover:text-slate-900" />
            <Link href="/marketer" className="hover:text-slate-900">{locale === "ar" ? "المسوّقون" : "Marketers"}</Link>
            <Link href="/privacy" className="hover:text-slate-900">{t("nav.privacy")}</Link>
            <Link href="/delete-account" className="hover:text-slate-900">{t("nav.deleteAccount")}</Link>
          </nav>
          <p className="text-sm text-slate-400">© {new Date().getFullYear()} {t("brand.name")}</p>
        </div>
        <div className="border-t border-slate-100 px-4 py-3 text-center text-xs leading-5 text-slate-500">
          <p dir="ltr">Lazy shop ai solutions (LLC) · Commercial register no. 28141 · Building 5, Governorate Street, Masaken Ta&apos;awuniya, Second floor, Zagazig, Sharqia, 44511, Egypt</p>
          <p dir="rtl">حلول الذكاء الاصطناعي للمتاجر الكسولة (Lazy shop ai solutions) · سجل تجاري رقم ٢٨١٤١ · الزقازيق، الشرقية، مصر</p>
        </div>
      </footer>
    </div>
  );
}

/** The lawyers' own domain (elmustashar.net): the same sign-in / sign-up / legal pages in the law office look (navy, brass, ivory, classical serif) instead of Elmanassa's. */
async function LawyerSiteShell({ children, locale, brand }: { children: React.ReactNode; locale: string; brand: string }) {
  const { t } = await getT();
  const theme = { "--brand": "#14213d", "--brand-2": "#b08d57", background: "#f8f5ee", color: "#14213d" } as React.CSSProperties;
  return (
    <div className="lw-auth flex min-h-dvh flex-col" style={theme}>
      <header className="sticky top-0 z-40 bg-[#14213d] text-[#f5efe0] shadow-[0_1px_0_rgba(217,185,127,.35)]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5">
          <Link href="/" className="flex min-w-0 items-center gap-2.5"><LogoMark className="h-9 w-9" /><span className="lw-serif truncate text-xl font-bold"><BrandName fallback={brand} /></span></Link>
          <nav className="flex shrink-0 items-center gap-1 text-sm sm:gap-2">
            <a href={`/api/lang?l=${locale === "ar" ? "en" : "ar"}`} className="rounded-lg px-2 py-1.5 font-medium text-[#f5efe0]/75 transition hover:text-white">{locale === "ar" ? "EN" : "عربي"}</a>
            <PlatformAccountLinks lawyer />
          </nav>
        </div>
      </header>
      <main className="flex-1 pb-8">{children}</main>
      <footer className="bg-[#14213d] text-[#f5efe0]">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-4 py-6 text-sm sm:flex-row">
          <span className="lw-serif flex items-center gap-2 font-bold"><LogoMark className="h-7 w-7" /><BrandName fallback={brand} /></span>
          <nav className="flex flex-wrap items-center justify-center gap-5 text-[#f5efe0]/70">
            <Link href="/privacy" className="hover:text-white">{t("nav.privacy")}</Link>
            <Link href="/delete-account" className="hover:text-white">{t("nav.deleteAccount")}</Link>
          </nav>
          <p className="text-[#f5efe0]/50">© {new Date().getFullYear()} <BrandName fallback={brand} /></p>
        </div>
      </footer>
    </div>
  );
}
