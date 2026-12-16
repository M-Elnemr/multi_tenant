"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState } from "react";
import { rapi } from "@/lib/resume/client";
import { useTr } from "@/lib/resume/use-tr";
import { Icon } from "@/components/resume/ui";
import type { Account } from "@/lib/resume/types";

const AccountCtx = createContext<Account | null>(null);
export const useAccount = () => useContext(AccountCtx) as Account;

const NAV = [
  { href: "/employee/dashboard", key: "nav.overview", icon: Icon.home, exact: true },
  { href: "/employee/dashboard/profile", key: "nav.profile", icon: Icon.user },
  { href: "/employee/dashboard/career", key: "nav.career", icon: Icon.brief },
  { href: "/employee/dashboard/projects", key: "nav.projects", icon: Icon.grid },
  { href: "/employee/dashboard/website", key: "nav.website", icon: Icon.globe },
  { href: "/employee/dashboard/cvs", key: "nav.cvs", icon: Icon.doc },
  { href: "/employee/dashboard/letters", key: "nav.letters", icon: Icon.mail },
  { href: "/employee/dashboard/documents", key: "nav.documents", icon: Icon.folder },
  { href: "/employee/dashboard/billing", key: "nav.billing", icon: Icon.doc },
  { href: "/employee/dashboard/settings", key: "nav.settings", icon: Icon.gear },
];
const TABS = ["/employee/dashboard", "/employee/dashboard/profile", "/employee/dashboard/career", "/employee/dashboard/cvs"];

export function Shell({ account, children }: { account: Account; children: React.ReactNode }) {
  const { tr, locale } = useTr();
  const path = usePathname();
  const router = useRouter();
  const [more, setMore] = useState(false);
  const [bill, setBill] = useState<{ state: string; daysLeft: number } | null>(null);
  useEffect(() => { rapi<{ state: string; daysLeft: number }>("me/billing").then(setBill).catch(() => {}); }, [path]);
  const active = (n: (typeof NAV)[number]) => (n.exact ? path === n.href : path === n.href || path.startsWith(n.href + "/"));
  const logout = async () => { try { await rapi("auth/logout", { method: "POST" }); } finally { router.push("/employee/login"); router.refresh(); } };
  return (
    <AccountCtx.Provider value={account}>
      <div className="rs-shell">
        <aside className="rs-side">
          <Link href="/employee" className="rs-logo"><span className="rs-logo-mark">R</span>{tr("lp.brand")}</Link>
          <nav className="rs-nav" aria-label={tr("nav.menu")}>
            {NAV.map((n) => <Link key={n.href} href={n.href} aria-current={active(n) ? "page" : undefined}>{n.icon}{tr(n.key)}</Link>)}
          </nav>
          <div className="rs-side-foot">
            <div style={{ padding: ".4rem .8rem", opacity: .6, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{account.fullName}</div>
            <a href={`/api/lang?l=${locale === "ar" ? "en" : "ar"}`}>{tr("lp.langSwitch")}</a>
            <button onClick={logout}>{tr("c.signOut")}</button>
          </div>
        </aside>
        <div>
          <div className="rs-top">
            <Link href="/employee" className="rs-logo" style={{ fontSize: "1.1rem" }}><span className="rs-logo-mark" style={{ width: "1.6rem", height: "1.6rem" }}>R</span>{tr("lp.brand")}</Link>
            <a href={`/api/lang?l=${locale === "ar" ? "en" : "ar"}`} className="rs-btn rs-btn-sm" style={{ color: "#fff", borderColor: "rgb(255 255 255 / .3)" }}>{tr("lp.langSwitch")}</a>
          </div>
          <div className="rs-main">
            {bill && (bill.state === "EXPIRED" || (bill.state === "TRIAL" && bill.daysLeft <= 7)) && !path.endsWith("/billing") && (
              <div role="status" className="rs-card" style={{ marginBottom: "1rem", display: "flex", gap: ".75rem", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", borderColor: bill.state === "EXPIRED" ? "var(--rs-bad)" : "var(--rs-warn)" }}>
                <span style={{ fontWeight: 600 }}>{bill.state === "EXPIRED" ? tr("bill.bannerEnded") : tr("bill.bannerTrial", { n: bill.daysLeft })}</span>
                <Link className="rs-btn rs-btn-primary rs-btn-sm" href="/employee/dashboard/billing">{tr("bill.bannerCta")}</Link>
              </div>
            )}
            {children}
          </div>
        </div>
        <nav className="rs-tabbar" aria-label={tr("nav.menu")}>
          {NAV.filter((n) => TABS.includes(n.href)).map((n) => <Link key={n.href} href={n.href} aria-current={active(n) ? "page" : undefined}>{n.icon}{tr(n.key)}</Link>)}
          <a href="#" onClick={(e) => { e.preventDefault(); setMore(true); }} aria-current={more ? "page" : undefined}>{Icon.menu}{tr("nav.menu")}</a>
        </nav>
        {more && (
          <div className="rs-sheet-nav" onClick={() => setMore(false)}>
            <div onClick={(e) => e.stopPropagation()}>
              {NAV.map((n) => <Link key={n.href} href={n.href} onClick={() => setMore(false)} aria-current={active(n) ? "page" : undefined}>{n.icon}{tr(n.key)}</Link>)}
              <button className="rs-btn rs-btn-ghost" onClick={logout} style={{ marginTop: ".5rem" }}>{tr("c.signOut")}</button>
            </div>
          </div>
        )}
      </div>
    </AccountCtx.Provider>
  );
}
