import { NextRequest } from "next/server";
import { API_BASE } from "@/lib/backend";

/** Portfolio pictures of published websites (served from a crawlable address: /api/ is closed to search engines). The backend only answers while the owner's site is published. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const v = req.nextUrl.searchParams.get("v");
  const up = await fetch(`${API_BASE}/api/v1/resume/public/media/${id}?v=${v === "original" || v === "thumb" ? v : "medium"}`, { cache: "no-store" });
  if (!up.ok) return new Response("Not found", { status: 404 });
  return new Response(up.body, { headers: { "Content-Type": up.headers.get("content-type") ?? "image/jpeg", "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400", "X-Content-Type-Options": "nosniff" } });
}
