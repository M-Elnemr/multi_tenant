import { readFile } from "node:fs/promises";
import path from "node:path";
import { backendFetch, currentHost } from "@/lib/backend";
import { getBrandId } from "@/lib/brand";
import { resolveHost } from "@/lib/tenant";

/**
 * The site's icon at an address search engines may fetch (robots.txt closes /api/ to them, so the BFF file link was never read and Google fell back to the
 * platform's own /favicon.ico). A business shows its own logo; a business without one shows its brand's mark (a law office: the Elmustashar scales),
 * a shop its first letter. The platform and elmustashar.net show their own marks.
 */
export async function iconResponse(): Promise<Response> {
  const host = await currentHost();
  const info = await resolveHost(host);
  const headers = { "Cache-Control": "public, max-age=3600" };
  if (info.kind === "TENANT") {
    const logo = (info.branding as { logo_file_id?: string }).logo_file_id;
    if (logo) {
      try {
        const r = await backendFetch(`/files/${logo}/content?variant=thumb`);
        if (r.ok) return new Response(await r.arrayBuffer(), { headers: { "Content-Type": r.headers.get("content-type") ?? "image/png", ...headers } });
      } catch { /* fall through to the brand mark */ }
    }
  }
  const brand = await getBrandId();
  const file = info.kind === "TENANT" && info.type !== "LAWYER"
    ? null   // a shop or clinic without a logo: the letter on its colour, drawn by /api/monogram
    : brand === "elmustashar" ? "public/brand/mustashar/mark-192.png" : "public/brand/icon-192.png";
  if (file) return new Response(await readFile(path.join(process.cwd(), file)), { headers: { "Content-Type": "image/png", ...headers } });
  const name = info.kind === "TENANT" ? info.name : "E";
  const color = info.kind === "TENANT" && /^#[0-9a-fA-F]{6}$/.test(info.branding.primary_color ?? "") ? info.branding.primary_color! : "#1f6a99";
  const letter = (Array.from(name.trim())[0] ?? "E").toUpperCase().replace(/[<>&"']/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="${color}"/><text x="32" y="44" font-family="Arial, sans-serif" font-size="36" font-weight="700" text-anchor="middle" fill="#fff">${letter}</text></svg>`;
  return new Response(svg, { headers: { "Content-Type": "image/svg+xml", ...headers } });
}

export async function GET() { return iconResponse(); }
