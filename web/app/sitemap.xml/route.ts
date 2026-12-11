import { backendJson, currentHost } from "@/lib/backend";
import { resolveHost } from "@/lib/tenant";

import type { LawyerSite } from "@/app/t-lawyer/(site)/types";
import { ARTICLES } from "@/lib/articles/lawyer-articles";
import { SOLUTIONS } from "@/lib/seo/lawyer-solutions";
import { DIR_ALL, LAWYER_DOMAIN, dirBaseFor, isLawyerSiteHost, type DirFilters, type DirLawyer } from "@/lib/seo/directory";

/** Every listed law office (the directory's public list, 60 a page). */
async function allLawyers(): Promise<DirLawyer[]> {
  const out: DirLawyer[] = [];
  for (let page = 1; page <= 50; page++) {
    const res = await backendJson<{ data: DirLawyer[]; meta: { hasNext: boolean } }>(`/tenant/lawyers?pageSize=60&page=${page}`).catch(() => null);
    if (!res) break;
    out.push(...res.data);
    if (!res.meta.hasNext) break;
  }
  return out;
}

type Prod = { slug: string };
type Cat = { slug: string };
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Per-shop sitemap (products and categories) so search engines can index each shop on its own address. */
export async function GET(req: Request) {
  const host = await currentHost();
  const info = await resolveHost(host);
  const proto = req.headers.get("x-forwarded-proto") ?? (/^(localhost|127\.)/.test(host) ? "http" : "https");
  let base = `${proto}://${host}`;
  // a clinic or a lawyer has no product pages: the home page and the booking page only
  const professional = info.kind === "TENANT" && (info.type === "CLINIC" || info.type === "LAWYER");
  const urls: string[] = professional ? [`${base}/`, `${base}/book`] : [`${base}/`, `${base}/products`];
  const lastmod: Record<string, string> = {};
  // a law office: every page its design really serves (the original designs are one page plus /book and one page per practice area)
  if (info.kind === "TENANT" && info.type === "LAWYER") {
    const p = await backendJson<LawyerSite>("/lawyer/public/profile").catch(() => null);
    if (p) {
      // only the office's main address is listed (the same site also opens on its older address, whose pages point here as canonical)
      if (p.canonicalHost && p.canonicalHost !== host) base = `https://${p.canonicalHost}`;
      urls.length = 0;
      urls.push(`${base}/`);
      if (p.template?.startsWith("ln-")) {
        urls.push(`${base}/about`, `${base}/team`);
        if (p.practiceAreas.length) urls.push(`${base}/areas`);
        if (p.services.length) urls.push(`${base}/services`);
        if (p.testimonials.length) urls.push(`${base}/reviews`);
        if (p.faq.length) urls.push(`${base}/faq`);
        urls.push(`${base}/contact`);
      }
      for (const a of p.practiceAreas) urls.push(`${base}/areas/${encodeURIComponent(a.key)}`);
      if (p.bookingEnabled !== false) urls.push(`${base}/book`);
    }
  }
  // the platform site: the shop landing ("/"; "/shop" points its canonical there), the doctors landing, pricing and sign-up.
  // The lawyers' own site (LAWYER_DOMAIN) lists the lawyers landing, the directory and every lawyer's profile; the platform site then leaves
  // the lawyers pages out (they moved there with a 301) but keeps listing each law office's own pages (its *.root sub-domain), so one
  // Search Console domain property for the root covers every office.
  const lawyerSite = info.kind === "PLATFORM" && isLawyerSiteHost(host);
  const lawyersMoved = info.kind === "PLATFORM" && !lawyerSite && !!LAWYER_DOMAIN;
  if (info.kind === "PLATFORM") {
    if (lawyerSite) urls.splice(0, urls.length, `${base}/`, `${base}/solutions`, ...SOLUTIONS.map((s) => `${base}/solutions/${s.slug}`));
    else urls.splice(1, 1, `${base}/tabib`, ...(lawyersMoved ? [] : [`${base}/mohami`]), `${base}/pricing`, `${base}/register`);
  }
  // the public lawyer directory: only pages that list at least one office (no empty pages)
  if (info.kind === "PLATFORM" && !lawyersMoved) {
    const f = await backendJson<DirFilters>("/tenant/lawyers/filters").catch(() => null);
    if (f && f.total > 0) {
      const day = f.updatedAt ? f.updatedAt.slice(0, 10) : undefined;
      const dir = dirBaseFor(host);
      const add = (path: string) => { const u = `${base}${dir}${path}`; urls.push(u); if (day) lastmod[u] = day; };
      add(`/${DIR_ALL}`);
      add(`/articles`);
      for (const a of ARTICLES) { const u = `${base}${dir}/articles/${a.slug}`; urls.push(u); lastmod[u] = a.updated; }
      for (const pl of f.places) add(`/${pl.key}`);
      for (const c of f.combos) add(`/${c.place}/${c.area}`);
      for (const l of await allLawyers()) add(`/p/${encodeURIComponent(l.slug)}`);
    }
  }
  // every law office's own website pages, on the sitemap of the domain its address belongs to (name.elmustashar.net on the lawyers' site,
  // name.<root> on the platform site): one Search Console domain property then covers every office
  if (info.kind === "PLATFORM") {
    const parent = lawyerSite ? LAWYER_DOMAIN : info.rootDomain;
    for (const l of await allLawyers()) {
      let h: string;
      try { h = new URL(l.baseUrl).host; } catch { continue; }
      if (!h.endsWith(`.${parent}`)) continue;
      urls.push(`${l.baseUrl}/`);
      for (const a of l.areas) urls.push(`${l.baseUrl}/areas/${encodeURIComponent(a.key)}`);
      if (l.bookingEnabled) urls.push(`${l.baseUrl}/book`);
    }
  }
  // Elmanassa Resume: the landing page and every published, public profile (one address per language, with hreflang alternates). Drafts and private profiles are not listed.
  const alternates: Record<string, { lang: string; url: string }[]> = {};
  if (info.kind === "PLATFORM" && !lawyerSite) {
    urls.push(`${base}/employee`);
    const list = await backendJson<{ username: string; primaryLang: string; langs: string[]; updatedAt: string }[]>("/resume/public/sitemap").catch(() => []);
    for (const pr of list) {
      const main = `${base}/employee/${pr.username}`;
      const addr = (l: string) => (l === pr.primaryLang ? main : `${main}/${l}`);
      for (const l of pr.langs) {
        const u = addr(l);
        urls.push(u);
        lastmod[u] = pr.updatedAt.slice(0, 10);
        if (pr.langs.length > 1) alternates[u] = [...pr.langs.map((x) => ({ lang: x, url: addr(x) })), { lang: "x-default", url: main }];
      }
    }
  }
  if (info.kind === "TENANT" && (info.type === "STORE" || info.type === "SERVICE")) {
    const cats = await backendJson<Cat[]>("/shop/categories").catch(() => [] as Cat[]);
    for (const c of cats) urls.push(`${base}/c/${encodeURIComponent(c.slug)}`);
    for (let page = 1; page <= 10; page++) {
      const res = await backendJson<{ data: Prod[]; meta: { hasNext: boolean } }>(`/shop/products?pageSize=100&page=${page}`).catch(() => null);
      if (!res) break;
      for (const p of res.data) urls.push(`${base}/products/${encodeURIComponent(p.slug)}`);
      if (!res.meta.hasNext) break;
    }
    urls.push(`${base}/branches`, `${base}/contact`);
  }
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.map((u) => `  <url><loc>${esc(u)}</loc>${lastmod[u] ? `<lastmod>${lastmod[u]}</lastmod>` : ""}${(alternates[u] ?? []).map((a) => `<xhtml:link rel="alternate" hreflang="${a.lang}" href="${esc(a.url)}"/>`).join("")}</url>`).join("\n")}\n</urlset>\n`;
  return new Response(body, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
