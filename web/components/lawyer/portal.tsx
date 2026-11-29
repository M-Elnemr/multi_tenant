"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ApiError, api } from "@/lib/client";
import { useAction, useApi } from "@/components/hooks";
import { useI18n } from "@/components/i18n-provider";
import { Icon } from "@/components/icons";

export type PortalMessage = { id: string; sender: "CLIENT" | "OFFICE"; body: string; createdAt: string; caseId?: string | null; caseTitle?: string | null };

/** Header with the office's name, the two places (home, messages) and sign-out; the rest is the page. */
export function PortalShell({ name, logo, children }: { name: string; logo: string | null; children: ReactNode }) {
  const { t, locale } = useI18n();
  const path = usePathname();
  const router = useRouter();
  const signedOut = path === "/portal/login";
  const out = async () => { try { await api("auth/logout", { body: {} }); } catch { /* the session is cleared anyway */ } router.replace("/portal/login"); };
  const link = (href: string, label: string, icon: string) => (
    <Link href={href} className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold transition ${path === href || (href !== "/portal" && path.startsWith(href)) ? "bg-[#14213d] text-white" : "text-[#14213d]/75 hover:bg-[#14213d]/5"}`}>
      <Icon name={icon as never} className="h-4 w-4" />{label}
    </Link>
  );
  return (
    <div className="min-h-dvh bg-[#f8f5ee] text-[#14213d]">
      <header className="border-b border-[#14213d]/10 bg-white/80 backdrop-blur">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <Link href={signedOut ? "/" : "/portal"} className="flex min-w-0 items-center gap-2.5">
            {logo
              /* eslint-disable-next-line @next/next/no-img-element */
              ? <img src={logo} alt="" width={40} height={40} className="h-10 w-10 rounded-xl object-cover" />
              : <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#14213d] text-[#d9b97f]"><Icon name="scale" className="h-5 w-5" /></span>}
            <span className="min-w-0"><span className="block truncate font-bold">{name}</span><span className="block text-xs text-[#14213d]/60">{t("lwp.title")}</span></span>
          </Link>
          {!signedOut && (
            <nav className="flex items-center gap-1">
              {link("/portal", t("lwp.home"), "home")}
              {link("/portal/messages", t("lwp.messages"), "chat")}
              <button type="button" onClick={() => void out()} className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold text-[#14213d]/60 hover:bg-[#14213d]/5"><Icon name="logout" className="h-4 w-4" />{t("lwp.signOut")}</button>
            </nav>
          )}
          <a href={`/api/lang?l=${locale === "ar" ? "en" : "ar"}`} className="text-sm font-bold text-[#14213d]/60">{locale === "ar" ? "EN" : "عربي"}</a>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-4 pb-24 pt-6">{children}</main>
    </div>
  );
}

/** Sends the visitor to the sign-in page when the portal answers «not signed in» (or the office turned access off). */
export function useSignedIn(error: unknown) {
  const router = useRouter();
  useEffect(() => {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) router.replace("/portal/login");
  }, [error, router]);
}

export function Card({ title, icon, children, action }: { title?: string; icon?: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="rounded-2xl border border-[#14213d]/10 bg-white p-5 shadow-[0_1px_0_rgba(20,33,61,.04)]">
      {title && <div className="mb-3 flex items-center justify-between gap-2"><h2 className="flex items-center gap-2 font-bold">{icon && <Icon name={icon as never} className="h-4 w-4 text-[#b08d57]" />}{title}</h2>{action}</div>}
      {children}
    </section>
  );
}

/** A chat between the client and the office (all of it, or about one case), with a box to write. Refreshes every 20 seconds. */
export function MessageThread({ caseId, compact = false }: { caseId?: string; compact?: boolean }) {
  const { t, locale } = useI18n();
  const list = useApi<PortalMessage[]>("lawyer/portal/messages");
  useSignedIn(list.error);
  const [body, setBody] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const send = useAction(async () => { await api("lawyer/portal/messages", { body: { caseId: caseId ?? null, body } }); setBody(""); await list.reload(); });
  useEffect(() => { const h = setInterval(() => { void list.reload(); }, 20_000); return () => clearInterval(h); }, [list.reload]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [list.data?.length]);
  const items = (list.data ?? []).filter((m) => !caseId || m.caseId === caseId);
  const fmt = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { dateStyle: "short", timeStyle: "short" });
  return (
    <div>
      <div className={`space-y-2 overflow-y-auto rounded-xl bg-[#f8f5ee] p-3 ${compact ? "max-h-72" : "max-h-[60vh] min-h-48"}`}>
        {items.length === 0 && <p className="py-6 text-center text-sm text-[#14213d]/55">{t("lwp.noMessages")}</p>}
        {items.map((m) => (
          <div key={m.id} className={`flex ${m.sender === "CLIENT" ? "justify-start" : "justify-end"}`}>
            <div className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed shadow-sm ${m.sender === "CLIENT" ? "rounded-ss-sm bg-white" : "rounded-se-sm bg-[#14213d] text-white"}`}>
              {!caseId && m.caseTitle && <p className={`mb-0.5 text-[11px] font-semibold ${m.sender === "CLIENT" ? "text-[#8a6a3a]" : "text-[#d9b97f]"}`}>{m.caseTitle}</p>}
              <p className="whitespace-pre-line">{m.body}</p>
              <p className={`mt-1 text-[10.5px] ${m.sender === "CLIENT" ? "text-[#14213d]/45" : "text-white/55"}`}>{m.sender === "OFFICE" ? t("lwp.office") + " · " : ""}{fmt.format(new Date(m.createdAt))}</p>
            </div>
          </div>
        ))}
        <div ref={end} />
      </div>
      <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (body.trim()) void send.run(); }}>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={2} maxLength={2000} placeholder={t("lwp.writePh")} className="min-h-11 flex-1 resize-none rounded-xl border border-[#14213d]/15 bg-white px-3 py-2 text-sm outline-none focus:border-[#b08d57]" />
        <button type="submit" disabled={send.loading || !body.trim()} className="self-end rounded-xl bg-[#14213d] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{t("lwp.send")}</button>
      </form>
      {send.error ? <p className="mt-2 text-sm text-red-700">{send.error instanceof Error ? send.error.message : t("lwp.failed")}</p> : null}
    </div>
  );
}
