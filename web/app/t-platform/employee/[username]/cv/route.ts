import { NextRequest } from "next/server";
import { API_BASE } from "@/lib/backend";

/** The CV its owner chose to share on the website; nothing else is ever downloadable here. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ username: string }> }) {
  const { username } = await ctx.params;
  if (!/^[a-z0-9-]{3,30}$/.test(username)) return new Response("Not found", { status: 404 });
  const xff = req.headers.get("x-forwarded-for");
  const up = await fetch(`${API_BASE}/api/v1/resume/public/profiles/${username}/cv`, { cache: "no-store", headers: xff ? { "X-Forwarded-For": xff } : {} });
  if (!up.ok) return new Response("Not found", { status: up.status === 429 ? 429 : 404 });
  return new Response(up.body, { headers: { "Content-Type": "application/pdf", "Content-Disposition": up.headers.get("content-disposition") ?? `attachment; filename="${username}-cv.pdf"`, "Cache-Control": "public, max-age=300", "X-Robots-Tag": "noindex" } });
}
