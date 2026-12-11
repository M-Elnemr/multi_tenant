import { NextRequest, NextResponse } from "next/server";
import { API_BASE } from "@/lib/backend";
import { RESUME_COOKIE } from "@/lib/resume/session";

/**
 * Backend-for-frontend of Elmanassa Resume. The browser talks to its own origin; this forwards to /api/v1/resume with the person's session token taken from an
 * httpOnly cookie (page scripts never see it) and keeps the token the API returns on sign-up and sign-in out of JavaScript's reach. JSON, pictures, PDFs and uploads pass through.
 */
const FORWARD = ["content-type"];
const MONTH = 60 * 60 * 24 * 30;

async function handle(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  if (path.some((p) => p === ".." || p === "." || p === "")) return NextResponse.json({ code: "NOT_FOUND" }, { status: 404 });
  const host = (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "").split(",")[0].trim();
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const origin = req.headers.get("origin");
    if (!origin || new URL(origin).host !== host) return NextResponse.json({ code: "FORBIDDEN", message: "Cross-site request blocked" }, { status: 403 });
  }
  const token = req.cookies.get(RESUME_COOKIE)?.value;
  const headers = new Headers({ "X-Forwarded-Host": host });
  const xff = req.headers.get("x-forwarded-for");
  if (xff) headers.set("X-Forwarded-For", xff);
  for (const h of FORWARD) { const v = req.headers.get(h); if (v) headers.set(h, v); }
  if (token) headers.set("X-Resume-Token", token);
  const upstreamPath = path.map(encodeURIComponent).join("/");
  const upstream = await fetch(`${API_BASE}/api/v1/resume/${upstreamPath}${req.nextUrl.search}`, {
    method: req.method, headers, body: ["GET", "HEAD"].includes(req.method) ? undefined : await req.arrayBuffer(), cache: "no-store", redirect: "manual",
  });
  const secure = process.env.NODE_ENV === "production" && process.env.SESSION_SECURE !== "false";
  const setCookie = (res: NextResponse, value: string, maxAge: number) => res.cookies.set(RESUME_COOKIE, value, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge });
  const ctype = upstream.headers.get("content-type") ?? "";
  if (!ctype.includes("json")) {
    const out = new NextResponse(await upstream.arrayBuffer(), { status: upstream.status });
    for (const h of ["content-type", "content-disposition", "cache-control", "x-pages", "x-content-type-options"]) { const v = upstream.headers.get(h); if (v) out.headers.set(h, v); }
    return out;
  }
  const text = await upstream.text();
  let data: Record<string, unknown> | null = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  const joined = path.join("/");
  if (upstream.ok && data && typeof data.token === "string") {
    const res = NextResponse.json({ account: data.account }, { status: upstream.status });
    setCookie(res, data.token, MONTH);
    return res;
  }
  const res = NextResponse.json(data ?? {}, { status: upstream.status });
  if (joined === "auth/logout" || (upstream.status === 401 && token && joined.startsWith("me")) || (joined === "me/delete" && upstream.ok) || (joined === "auth/reset" && upstream.ok)) setCookie(res, "", 0);
  return res;
}

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
