"use client";

import { ApiError } from "@/lib/client";

export { ApiError };

/** Calls the Resume API through this site's own /api/resume proxy (the session lives in an httpOnly cookie). */
export async function rapi<T = unknown>(path: string, init: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (init.body !== undefined) headers["Content-Type"] = "application/json";
  let res: Response;
  try {
    res = await fetch(`/api/resume/${path.replace(/^\//, "")}`, { method: init.method ?? (init.body !== undefined || init.form ? "POST" : "GET"), headers, body: init.form ?? (init.body === undefined ? undefined : JSON.stringify(init.body)) });
  } catch { throw new ApiError(0, "NETWORK", "No connection to the server"); }
  const text = await res.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (!res.ok) {
    const d = (data ?? {}) as { code?: string; message?: string; fields?: Record<string, string>; params?: Record<string, unknown> };
    if (res.status === 401 && typeof window !== "undefined" && path.startsWith("me")) window.location.assign(`/employee/login?next=${encodeURIComponent(window.location.pathname)}`);
    throw new ApiError(res.status, d.code ?? `HTTP_${res.status}`, d.message ?? res.statusText, d.fields, d.params);
  }
  return data as T;
}
