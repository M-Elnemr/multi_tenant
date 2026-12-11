import { NextResponse, type NextRequest } from "next/server";
import { resolveHost } from "@/lib/tenant";
import { SESSION_COOKIE } from "@/lib/session";
import { decodeThemeParam, encodeThemeParam } from "@/lib/theme-param";

/**
 * Host-based routing: one deployment serves the platform site, every store and every clinic.
 * The visitor's host decides which internal route group renders (URLs stay clean):
 *   platform host -> /t-platform/*,  store host -> /t-store/*,  clinic host -> /t-clinic/*,  lawyer host -> /t-lawyer/*,  open.<root> -> /t-open/* (the marketplace)
 * Every business signs its staff in on its own address: <its domain>/dashboard/login (no trip through the platform site).
 */
const TPL_COOKIE = "site-tpl";
const RESUME_RESERVED = new Set(["dashboard", "login", "register", "forgot", "reset", "verify", "welcome", "media", "api", "logout"]);
const INTERNAL = /^\/t-(platform|store|clinic|lawyer|open|unknown)(\/|$)/;
const PRIVATE_PREFIXES = ["/dashboard", "/account", "/portal", "/admin", "/orders"];
const LAWYER_SITE_PLATFORM_PATHS = ["/register", "/login", "/portal", "/privacy", "/pricing", "/google", "/delete-account", "/marketer"];   // /checkout is open: guests can order without an account

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (INTERNAL.test(pathname)) return new NextResponse("Not found", { status: 404 }); // internal groups are not addressable directly

  const host = (request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "").split(",")[0].trim();
  const info = await resolveHost(host);
  if (info.kind === "UNKNOWN") return NextResponse.rewrite(new URL("/t-unknown", request.url), { status: 404 });

  // A disabled business (unpaid subscription) is closed to visitors, patients and customers; only its staff can sign in to the pay screen.
  if (info.kind === "TENANT" && ["SUSPENDED", "CANCELLED", "ARCHIVED"].includes(info.status) && !(pathname === "/login" || pathname === "/dashboard" || pathname.startsWith("/dashboard/"))) {
    return NextResponse.rewrite(new URL("/t-unknown?reason=disabled", request.url), { status: 403 });
  }

  // The lawyers' own site (LAWYER_DOMAIN, e.g. elmustashar.net): "www." goes to the bare name; on the platform site the lawyers pages move there (301).
  const lawyerDomain = (process.env.LAWYER_DOMAIN ?? "").toLowerCase();
  const lawyerSite = info.kind === "PLATFORM" && !!info.lawyerSite;
  if (lawyerSite && host.toLowerCase().startsWith("www.")) return NextResponse.redirect(`https://${host.slice(4)}${pathname}${request.nextUrl.search}`, 301);
  // /mohami and /lawyer belong to the platform site; on the lawyers' own site they were 404 pages that Search Console kept reporting, so they lead to the real page (301)
  if (lawyerSite && (pathname === "/mohami" || pathname === "/lawyer" || pathname === "/lowyer" || pathname.startsWith("/mohami/"))) {
    const rest = pathname.startsWith("/mohami/") ? pathname.slice("/mohami".length) : "/";
    return NextResponse.redirect(`https://${host}${rest}${request.nextUrl.search}`, 301);
  }
  if (info.kind === "PLATFORM" && !lawyerSite && lawyerDomain) {
    const moved = pathname === "/lawyer" || pathname === "/lowyer" || pathname === "/mohami" ? "/" : pathname.startsWith("/mohami/") ? pathname.slice("/mohami".length) : null;
    if (moved !== null) return NextResponse.redirect(`https://${lawyerDomain}${moved}${request.nextUrl.search}`, 301);
  }

  const staffLogin = info.kind === "TENANT" && (pathname === "/dashboard/login" || pathname === "/admin/login");
  if (!staffLogin && PRIVATE_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + "/")) && !request.cookies.has(SESSION_COOKIE)) {
    // the dashboard has its own sign-in page on the business's address; customers and patients keep theirs
    const login = new URL(info.kind === "TENANT" && (pathname === "/dashboard" || pathname.startsWith("/dashboard/")) ? "/dashboard/login" : "/login", request.url);
    login.searchParams.set("next", pathname + request.nextUrl.search);
    return NextResponse.redirect(login);
  }

  // Design preview: "?tpl=<id>" shows the site in another template without saving it (the owner's template gallery uses it, also inside an iframe with
  // "&preview=1"). The choice rides along in a session cookie so the owner can click through the whole site; "?tpl=off" ends it. The server renders the
  // previewed template for real (layout and sections), it is read from the x-site-tpl request header (validated again where it is used).
  const reqHeaders = new Headers(request.headers);
  reqHeaders.delete("x-site-tpl"); reqHeaders.delete("x-site-preview"); reqHeaders.delete("x-site-theme"); reqHeaders.delete("x-site-lang"); reqHeaders.delete("x-page-lang");   // never trust these from the visitor
  const qTpl = request.nextUrl.searchParams.get("tpl");
  const qPreview = request.nextUrl.searchParams.get("preview") === "1";
  const cookieTpl = request.cookies.get(TPL_COOKIE)?.value;
  const valid = (v?: string | null) => !!v && /^[a-z][a-z-]{1,15}$/.test(v);
  const tpl = qTpl === "off" ? null : valid(qTpl) ? qTpl : !qPreview && valid(cookieTpl) ? cookieTpl! : null;
  // inside the gallery's iframes ("&preview=1") nothing is remembered: the frame's links carry ?tpl= themselves (see PreviewLinks)
  const preview = qPreview;
  if (info.kind === "TENANT" && tpl) reqHeaders.set("x-site-tpl", tpl);
  if (info.kind === "TENANT" && preview) reqHeaders.set("x-site-preview", "1");
  // Colour draft from the editor: only inside the preview frame, re-validated (whitelisted tokens, hex only) and re-serialised, never passed through raw.
  const qLang = request.nextUrl.searchParams.get("lang");
  if (info.kind === "TENANT" && preview && (qLang === "ar" || qLang === "en")) reqHeaders.set("x-site-lang", qLang);
  const qTheme = request.nextUrl.searchParams.get("theme");
  if (info.kind === "TENANT" && preview && qTheme) {
    if (qTheme === "off") reqHeaders.set("x-site-theme", "off");
    else { const clean = encodeThemeParam(decodeThemeParam(qTheme)); if (clean) reqHeaders.set("x-site-theme", clean); }
  }

  // A published Resume website is read in its own language whatever the visitor's UI language is: the root layout takes <html lang dir> from this header.
  if (info.kind === "PLATFORM" && !lawyerSite) {
    const m = pathname.match(/^\/employee\/([a-z0-9-]{3,30})(?:\/(ar|en))?(?:\/|$)/);
    if (m && !RESUME_RESERVED.has(m[1])) {
      let l: string | null = m[2] ?? null;
      if (!l) {
        try { const r = await fetch(`${process.env.API_BASE_URL ?? "http://localhost:8080"}/api/v1/resume/public/profiles/${m[1]}/lang`, { next: { revalidate: 60 } }); if (r.ok) l = ((await r.json()) as { lang?: string }).lang ?? null; } catch { /* the page itself answers 404/500 */ }
      }
      if (l === "ar" || l === "en") reqHeaders.set("x-page-lang", l);
    }
  }
  const prefix = info.kind === "PLATFORM" ? "/t-platform" : info.kind === "OPEN" ? "/t-open" : info.type === "STORE" || info.type === "SERVICE" ? "/t-store" : info.type === "LAWYER" ? "/t-lawyer" : "/t-clinic";
  const url = request.nextUrl.clone();
  url.pathname = staffLogin ? `${prefix}/staff-login` : pathname === "/" ? prefix : prefix + pathname;
  // on the lawyers' site everything is the lawyers landing (/) and directory (/{place}/{area}, /p/{slug}), except sign-up, sign-in and the legal pages
  if (lawyerSite && !LAWYER_SITE_PLATFORM_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"))) url.pathname = "/t-platform/mohami" + (pathname === "/" ? "" : pathname);
  const res = NextResponse.rewrite(url, { request: { headers: reqHeaders } });
  if (info.kind === "TENANT") {
    if (qTpl === "off") res.cookies.delete(TPL_COOKIE);
    // a session cookie: the preview lasts until the tab closes or "?tpl=off"
    else if (qTpl && tpl && !qPreview) res.cookies.set(TPL_COOKIE, tpl, { path: "/", sameSite: "lax", httpOnly: true });
  }
  return res;
}

export const config = {
  // everything except API routes, Next internals and files with an extension
  matcher: ["/((?!api/|_next/|.*\\..*).*)"],
};
