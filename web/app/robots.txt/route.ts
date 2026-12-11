import { currentHost } from "@/lib/backend";

export async function GET(req: Request) {
  const host = await currentHost();
  const proto = req.headers.get("x-forwarded-proto") ?? (/^(localhost|127\.)/.test(host) ? "http" : "https");
  const body = `User-agent: *\nDisallow: /dashboard\nDisallow: /account\nDisallow: /checkout\nDisallow: /cart\nDisallow: /orders\nDisallow: /api/\nDisallow: /portal\nDisallow: /login\nDisallow: /admin\nDisallow: /booking\nDisallow: /staff-login\nDisallow: /employee/dashboard\nDisallow: /employee/login\nDisallow: /employee/forgot\nDisallow: /employee/reset\nDisallow: /employee/verify\nDisallow: /employee/welcome\nDisallow: /*?*tpl=\nDisallow: /*?*preview=\nDisallow: /*?*edit\nSitemap: ${proto}://${host}/sitemap.xml\n`;
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
