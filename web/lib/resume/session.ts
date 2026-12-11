import { cookies } from "next/headers";
import { API_BASE } from "@/lib/backend";

/** The httpOnly cookie that holds a Resume session token (see app/api/resume). */
export const RESUME_COOKIE = "rs";

export async function resumeToken(): Promise<string | undefined> {
  return (await cookies()).get(RESUME_COOKIE)?.value;
}

/** Server-side call to the Resume API: as the signed-in person when a token exists, or public. Never cached. */
export async function resumeFetch(path: string, opts: { token?: string; host?: string } = {}): Promise<Response> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (opts.host) headers["X-Forwarded-Host"] = opts.host;
  if (opts.token) headers["X-Resume-Token"] = opts.token;
  return fetch(`${API_BASE}/api/v1/resume/${path}`, { headers, cache: "no-store" });
}

export async function resumeJson<T>(path: string, opts: { token?: string; host?: string } = {}): Promise<T | null> {
  try {
    const r = await resumeFetch(path, opts);
    if (!r.ok) return null;
    return (await r.json()) as T;
  } catch { return null; }
}
