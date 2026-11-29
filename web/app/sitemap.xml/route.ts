import { backendJson, currentHost } from "@/lib/backend";
import { resolveHost } from "@/lib/tenant";

import type { LawyerSite } from "@/app/t-lawyer/(site)/types";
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
  const base = `${proto}://${host}`;
  // a clinic or a lawyer has no product pages: the home page and the booking page only
  const professional = info.kind === "TENANT" && (info.type === "CLINIC" || info.type === "LAWYER");
  const urls: string[] = professional ? [`${base}/`, `${base}/book`] : [`${base}/`, `${base}/products`];
  const lastmod: Record<string, string> = {};
  // a law office: every page its design really serves (the original designs are one page plus /book and one page per practice area)
  if (info.kind === "TENANT" && info.type === "LAWYER") {
    const p = await backendJson<LawyerSite>("/lawyer/public/profile").catch(() => null);
    if (p) {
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
    if (lawyerSite) urls.splice(0, urls.length, `${base}/`);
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
      for (const pl of f.places) add(`/${pl.key}`);
      for (const c of f.combos) add(`/${c.place}/${c.area}`);
      for (const l of await allLawyers()) add(`/p/${encodeURIComponent(l.slug)}`);
    }
  }
  // every law office's own website pages, on the platform site's sitemap (sub-domains of the root only: the same verified property)
  if (info.kind === "PLATFORM" && !lawyerSite) {
    for (const l of await allLawyers()) {
      let h: string;
      try { h = new URL(l.baseUrl).host; } catch { continue; }
      if (!h.endsWith(`.${info.rootDomain}`)) continue;
      urls.push(`${l.baseUrl}/`);
      for (const a of l.areas) urls.push(`${l.baseUrl}/areas/${encodeURIComponent(a.key)}`);
      if (l.bookingEnabled) urls.push(`${l.baseUrl}/book`);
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
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${esc(u)}</loc>${lastmod[u] ? `<lastmod>${lastmod[u]}</lastmod>` : ""}</url>`).join("\n")}\n</urlset>\n`;
  return new Response(body, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
