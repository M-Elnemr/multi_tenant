import type { Metadata, Viewport } from "next";
import { Cairo, IBM_Plex_Sans_Arabic, Inter_Tight } from "next/font/google";
import "./globals.css";
import { I18nProvider } from "@/components/i18n-provider";
import { headers } from "next/headers";
import { currentHost } from "@/lib/backend";
import { dir } from "@/lib/i18n";
import { getLocale } from "@/lib/i18n-server";
import { resolveHost } from "@/lib/tenant";
import { readableBrand } from "@/lib/color";
import { getBrandId } from "@/lib/brand";
import { brandOf } from "@/lib/brand-data";

const cairo = Cairo({ subsets: ["arabic", "latin"], variable: "--font-cairo", display: "swap" });
// Display faces for headings and numbers (see .font-display in globals.css): editorial Latin + Arabic.
const interTight = Inter_Tight({ subsets: ["latin"], variable: "--font-inter-tight", display: "swap", weight: ["500", "600", "700"] });
const plexAr = IBM_Plex_Sans_Arabic({ subsets: ["arabic"], variable: "--font-plex-ar", display: "swap", weight: ["500", "600", "700"] });

// Dark theme is for the workspace screens only (dashboards, POS, admin); public sites keep their template's look.
// Runs before paint so a dark-mode user never sees a white flash.
const THEME_BOOT = `try{var p=location.pathname;if(/^\\/(dashboard|admin|pos)(\\/|$)/.test(p)){var t=localStorage.getItem("dash-theme")||"light";if(t==="dark"||(t==="system"&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.setAttribute("data-theme","dark")}}catch(e){}`;

export async function generateViewport(): Promise<Viewport> {
  return { themeColor: brandOf(await getBrandId()).themeColor, width: "device-width", initialScale: 1, viewportFit: "cover", interactiveWidget: "resizes-content" };
}

export async function generateMetadata(): Promise<Metadata> {
  const host = await currentHost();
  const info = await resolveHost(host);
  // Absolute base for og:image etc.: the public host the visitor used (not the container's localhost:3000).
  const proto = (await headers()).get("x-forwarded-proto")?.split(",")[0].trim() || (/^(localhost|127\.)/.test(host) ? "http" : "https");
  let metadataBase: URL | undefined;
  try { metadataBase = host ? new URL(`${proto}://${host}`) : undefined; } catch { /* malformed host: leave unset */ }
  const brand = brandOf(await getBrandId());
  const lawyerBrand = brand.id === "elmustashar";
  const name = info.kind === "TENANT" ? info.name : lawyerBrand ? "المستشار | Elmustashar" : "Elmanassa | المنصة";
  const logo = info.kind === "TENANT" ? (info.branding as { logo_file_id?: string }).logo_file_id : undefined;
  // A tenant with its own logo uses it as the tab icon; everything else shows the Elmanassa icon (app/icon.png).
  // Icons are set here (not as app/icon files) so a shop never shows the Elmanassa icon: its logo, or a monogram of its name.
  const icons = info.kind === "TENANT"
    ? { icon: logo ? `/api/bff/files/${logo}/content?variant=thumb` : "/api/monogram", apple: logo ? `/api/bff/files/${logo}/content?variant=medium` : "/api/monogram" }
    : { icon: [{ url: brand.favicon, sizes: "48x48" }, { url: brand.icon512, sizes: "512x512", type: "image/png" }], apple: brand.apple };   // Elmustashar's own tab icon on elmustashar.net and every page of it
  return {
    metadataBase,
    title: { default: name, template: `%s | ${name}` },
    description: info.kind === "TENANT" ? name : lawyerBrand ? "المستشار: نظام متكامل للمحامين والمكاتب القانونية · موقع باسمك وحجز استشارات وإدارة قضايا" : "Online stores and clinic websites in minutes · متاجر ومواقع عيادات في دقائق",
    manifest: "/manifest.webmanifest",
    icons,
    // a shop shares its own logo; only the platform site uses the Elmanassa share image
    openGraph: { title: name, siteName: name, images: info.kind === "TENANT" ? (logo ? [{ url: `/api/bff/files/${logo}/content?variant=medium` }] : undefined) : [{ url: brand.og, width: 1200, height: 630 }] },
  };
}

const HEX = /^#[0-9a-fA-F]{3,8}$/;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  const info = await resolveHost(await currentHost());
  const brandId = await getBrandId();
  // Tenant branding only ever overrides design tokens (validated colours), never injects arbitrary CSS (spec 28).
  const style: Record<string, string> = {};
  if (info.kind === "TENANT") {
    if (info.branding.primary_color && HEX.test(info.branding.primary_color)) style["--brand"] = readableBrand(info.branding.primary_color);   // white text must stay readable on it
    if (info.branding.secondary_color && HEX.test(info.branding.secondary_color)) style["--brand-2"] = readableBrand(info.branding.secondary_color, 3);
  }
  return (
    <html lang={locale} dir={dir(locale)} style={style} className={`${cairo.variable} ${interTight.variable} ${plexAr.variable}`} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} /></head>
      <body className="min-h-dvh antialiased">
        <I18nProvider locale={locale} currency={info.kind === "TENANT" ? info.currency : "EGP"} timezone={info.kind === "TENANT" ? info.timezone : "Africa/Cairo"} tenantType={info.kind === "TENANT" ? info.type : null} siteName={info.kind === "TENANT" ? info.name : ""} whiteLabel={info.kind === "TENANT" && !!info.whiteLabel} brand={brandId}>
          {children}
        </I18nProvider>
      </body>
    </html>
  );
}
