import { notFound, permanentRedirect } from "next/navigation";
import { API_BASE } from "@/lib/backend";
import type { Lang, PublicProfile, Row } from "./types";

/** Accent per profession family (a person may override it). Chosen to look good as a headline colour on paper and ink. */
export const FIELD_ACCENT: Record<string, string> = { general: "#d9481f", tech: "#2563eb", design: "#d6286f", business: "#0f6a63", marketing: "#e8590c", creative: "#7c3aed", engineering: "#0369a1", health: "#0d9488", education: "#a07a2c" };

export function accentOf(p: { field: string; accent: string | null }): string { return p.accent && /^#[0-9a-f]{6}$/i.test(p.accent) ? p.accent : FIELD_ACCENT[p.field] ?? FIELD_ACCENT.general; }

/** The published profile, or notFound() (an unpublished, private, deleted or unknown address is a plain 404), or a permanent redirect when the person changed their address. */
export async function loadProfile(username: string, lang?: string): Promise<PublicProfile> {
  const q = lang ? `?lang=${encodeURIComponent(lang)}` : "";
  let res: Response;
  try { res = await fetch(`${API_BASE}/api/v1/resume/public/profiles/${encodeURIComponent(username)}${q}`, { headers: { Accept: "application/json" }, next: { revalidate: 60 } }); } catch { throw new Error("Resume API unreachable"); }
  if (res.status === 404) notFound();
  if (!res.ok) throw new Error(`Resume API ${res.status}`);
  const p = (await res.json()) as PublicProfile;
  if (p.redirectTo) permanentRedirect(`/employee/${p.redirectTo}${lang ? `/${lang}` : ""}`);
  return p;
}

export const base = (p: PublicProfile, lang: Lang = p.lang) => `/employee/${p.username}${lang === p.primaryLang ? "" : `/${lang}`}`;
export const mediaUrl = (id: string, v: "original" | "medium" | "thumb" = "medium") => `/employee/media/${id}?v=${v}`;

export function slugify(s: string): string { return s.normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40); }
export function projectPath(p: PublicProfile, r: Row): string { const slug = slugify(String(r.name)); return `${base(p)}/p/${r.id}${slug ? `-${slug}` : ""}`; }
export const projectId = (param: string) => (/^[0-9a-f-]{36}/i.test(param) ? param.slice(0, 36) : "");

const MONTHS = { en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], ar: ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"] };
export function monthYear(v: unknown, lang: Lang): string { if (typeof v !== "string" || v.length < 7) return ""; const [y, m] = v.split("-"); return `${MONTHS[lang][Number(m) - 1] ?? ""} ${y}`.trim(); }
export function range(r: Record<string, unknown>, lang: Lang, present: string): string {
  const a = monthYear(r.startDate, lang), b = r.current ? present : monthYear(r.endDate, lang);
  return a && b ? `${a} – ${b}` : a || b;
}
export function ldJson(o: unknown): string { return JSON.stringify(o).replace(/</g, "\\u003c").replace(new RegExp("[\\u2028\\u2029]", "g"), ""); }

/** Absolute origin of the address the visitor used (for structured data). */
export async function originOf(): Promise<string> {
  const { headers } = await import("next/headers");
  const h = await headers();
  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "").split(",")[0].trim();
  const proto = h.get("x-forwarded-proto")?.split(",")[0].trim() || (/^(localhost|127\.)/.test(host) ? "http" : "https");
  return `${proto}://${host}`;
}
