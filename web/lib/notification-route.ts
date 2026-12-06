/** Where a notification leads. Law-office notifications carry the ids they are about; anything else has no page of its own. */
export function notificationHref(type: string, payload?: string | null): string | null {
  if (!type.startsWith("LEGAL_")) return null;
  let p: { caseId?: string; clientId?: string; bookingId?: string } = {};
  try { p = payload ? JSON.parse(payload) : {}; } catch { /* no payload */ }
  if (p.caseId) return `/dashboard/cases/${p.caseId}`;
  if (type === "LEGAL_CLIENT_MESSAGE") return p.clientId ? `/dashboard/clients/${p.clientId}` : "/dashboard/messages";
  if (type === "LEGAL_INQUIRY" || type === "LEGAL_BOT_HANDOFF") return "/dashboard/inquiries";
  if (type === "LEGAL_CHAT") return "/dashboard/inbox";
  if (type.startsWith("LEGAL_BOOKING") || type === "LEGAL_SESSION_SOON") return "/dashboard/bookings";
  if (type.startsWith("LEGAL_STEP") || type === "LEGAL_NOTE_SOON" || type === "LEGAL_DAILY_DIGEST") return "/dashboard/schedule";
  return null;
}
