"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { notificationHref } from "@/lib/notification-route";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { api } from "@/lib/client";
import { useApi, useMe } from "../hooks";
import { useI18n } from "../i18n-provider";
import { PoweredBy } from "../brand";
import { Icon, hasIcon } from "../icons";
import { stepProgress } from "@/lib/get-started/step-keys";
import { Loading } from "../ui";
import { SwRegister, forgetPrivateCopies, useOnline } from "../sw";
import { fileUrl } from "@/lib/media";
import { SubscriptionBar, useBillingStatus } from "./subscription-bar";
import { NavTitleContext } from "./section";
import { CommandPalette } from "./command";
import { ThemeToggle, setTheme, useTheme, useWorkspaceTheme } from "../theme-toggle";
import { Menu, Popover, Sheet, Tooltip } from "../overlay";
import { ToastProvider } from "../toast";
import { dateTime } from "@/lib/format";

/**
 * The menu items. `screen` is the access screen (hidden / read / write per employee); `perm` is for items outside that list; `write` also needs write access to `screen`.
 * `rail` is the icon-rail section the item lives in (one icon per section, its items in the panel next to it); `group` is a sub-heading inside that panel. `?tab=` opens
 * one part of a screen directly (the menu stays flat). `advanced` items are folded under «Advanced» in their section. `quick` items fill the phone's bottom bar.
 * `badge` polls a count to show next to the item (and on its rail icon): `{path, field}` of a JSON endpoint.
 */
export type NavItem = {
  href: string; label: string; short?: string; perm?: string | string[]; screen?: string | string[]; write?: boolean; icon?: string; group?: string; advanced?: boolean; quick?: boolean;
  rail?: string; badge?: { path: string; field: string; tone?: "red" | "brand" };
  /** Highlighted (warm gradient) while the owner has neither finished nor dismissed «ابدأ موقعك»; used by that one item. */
  accent?: boolean;
  /** Hidden for anyone who can already open this screen (the item is a shortcut for those who cannot). */
  hideWhenScreen?: string;
};

/** One icon of the rail: a section of the menu. */
export type RailSection = { key: string; label: string; icon: string };

const pathOf = (n: NavItem) => n.href.split("?")[0];
const tabOf = (n: NavItem) => new URLSearchParams(n.href.split("?")[1] ?? "").get("tab");

function NavIcon({ icon, className }: { icon?: string; className?: string }) {
  return hasIcon(icon) ? <Icon name={icon} className={className ?? "h-[19px] w-[19px]"} /> : <span aria-hidden>{icon ?? "•"}</span>;
}

/** The business's own logo (or a monogram of its name) as a rounded tile. */
function TenantMark({ className = "h-10 w-10" }: { className?: string }) {
  const b = useApi<{ logoFileId?: string }>("tenant/branding");
  /* eslint-disable-next-line @next/next/no-img-element */
  return <img src={b.data?.logoFileId ? fileUrl(b.data.logoFileId, "thumb") : "/api/monogram"} alt="" className={`${className} shrink-0 rounded-[10px] object-cover`} />;
}

const PANEL_KEY = "dashPanelPinned";
const ADVANCED_KEY = "dashNavAdvanced";
const listeners = new Set<() => void>();
const readFlag = (key: string, dflt: boolean) => { try { const v = localStorage.getItem(key); return v == null ? dflt : v === "1"; } catch { return dflt; } };
const setFlag = (key: string, on: boolean) => { try { localStorage.setItem(key, on ? "1" : "0"); } catch { /* storage blocked: keeps the default */ } listeners.forEach((l) => l()); };
const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };
const noopSub = () => () => {};

/** Counts polled for menu badges (each endpoint once, every 30 s, paused while the tab is hidden). */
function useBadges(items: NavItem[]) {
  // a string key, so the polling starts once and does not restart on every render (the item list is rebuilt each time)
  const key = Array.from(new Set(items.map((n) => n.badge?.path).filter(Boolean) as string[])).sort().join("|");
  const [data, setData] = useState<Record<string, Record<string, number>>>({});
  useEffect(() => {
    const paths = key ? key.split("|") : [];
    if (paths.length === 0) return;
    let stop = false;
    const load = () => {
      if (document.hidden) return;
      paths.forEach((p) => api<Record<string, number>>(p).then((d) => { if (!stop) setData((x) => ({ ...x, [p]: d })); }).catch(() => undefined));
    };
    load();
    const id = setInterval(load, 30_000);
    const vis = () => !document.hidden && load();
    document.addEventListener("visibilitychange", vis);
    return () => { stop = true; clearInterval(id); document.removeEventListener("visibilitychange", vis); };
  }, [key]);
  return (n: NavItem) => (n.badge ? Number(data[n.badge.path]?.[n.badge.field] ?? 0) : 0);
}

/** The dashboard of shop owners, doctors and lawyers: an icon rail with one icon per section, the section's items next to it, a header, and a phone tab bar. */
export function DashboardShell({ serviceNav, serviceRails, ...props }: { nav: NavItem[]; rails: RailSection[]; serviceNav?: NavItem[]; serviceRails?: RailSection[]; fullBleed?: string[]; children: React.ReactNode }) {
  const { tenantType } = useI18n();
  const svc = tenantType === "SERVICE" && serviceNav && serviceRails;
  // the menu reads `?tab=` to light the right item, which needs a suspense boundary in the app router
  return <Suspense fallback={<div className="p-6"><Loading /></div>}><ToastProvider><Shell {...props} nav={svc ? serviceNav : props.nav} rails={svc ? serviceRails : props.rails} /></ToastProvider></Suspense>;
}

function Shell({ nav, rails, fullBleed = [], children }: { nav: NavItem[]; rails: RailSection[]; fullBleed?: string[]; children: React.ReactNode }) {
  const { t, siteName, locale, whiteLabel, tenantType } = useI18n();
  const path = usePathname();
  const tabNow = useSearchParams().get("tab");
  const router = useRouter();
  const { me, ready, can, canSee, canWrite } = useMe();
  const billing = useBillingStatus(ready && !!me);
  const reduce = useReducedMotion();
  const online = useOnline();
  const pinned = useSyncExternalStore(subscribe, () => readFlag(PANEL_KEY, true), () => true);
  const advancedOpen = useSyncExternalStore(subscribe, () => readFlag(ADVANCED_KEY, false), () => false);
  const [cmd, setCmd] = useState(false);
  const [groupOpen, setGroupOpen] = useState<Record<string, boolean>>({});   // the sub-menu groups the person opened or closed by hand
  const [more, setMore] = useState(false);
  const [openSec, setOpenSec] = useState<Record<string, boolean>>({});   // sidebar sections the person opened or closed by hand
  const isMac = useSyncExternalStore(noopSub, () => /Mac|iPhone|iPad/.test(navigator.platform), () => false);
  useWorkspaceTheme();
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setCmd((v) => !v); } };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);
  useEffect(() => { if (ready && !me) router.replace(`/dashboard/login?next=${encodeURIComponent(path)}`); }, [ready, me, path, router]);
  // Patients and shop customers have no control panel: send them to their own area instead of an almost empty dashboard.
  const customerOnly = !!me && me.roles.length > 0 && me.roles.every((r) => r === "PATIENT" || r === "CUSTOMER");
  useEffect(() => { if (customerOnly) router.replace(me!.roles.includes("PATIENT") ? "/portal" : "/account"); }, [customerOnly, me, router]);
  // A disabled business (unpaid subscription) only has its pay screen: everything else sends the owner there.
  const disabled = billing.data?.state === "DISABLED";
  const onPay = path.startsWith("/dashboard/billing/pay");
  const canPay = ready && !!me && can("billing.manage");
  useEffect(() => { if (disabled && canPay && !onPay) router.replace("/dashboard/billing/pay"); }, [disabled, canPay, onPay, router]);

  const open_ = useCallback((n: NavItem) => (!n.hideWhenScreen || !canSee(n.hideWhenScreen)) && (!n.screen || canSee(n.screen)) && (!n.write || !n.screen || canWrite(n.screen)) && (!n.perm || (Array.isArray(n.perm) ? n.perm.some(can) : can(n.perm))), [can, canSee, canWrite]);
  const allowed = useMemo(() => (me ? nav.filter((n) => (!disabled || n.href.startsWith("/dashboard/billing")) && open_(n)) : []), [nav, disabled, open_, me]);
  const baseBadge = useBadges(allowed);
  // «ابدأ موقعك»: highlighted while it is open, and the owner lands on it once per browser session until it is finished or dismissed
  const ob = useApi<{ active: boolean; steps?: Record<string, { state?: string }> }>(ready && me && (can("settings.manage") || can("legal.start.read") || can("legal.start.manage")) ? "tenant/onboarding" : null);
  const progress = stepProgress(tenantType, ob.data?.steps);
  // law offices: the item is always highlighted (yellow with the steps left, green once everything is done) and the owner lands on it at every sign-in until it is complete.
  // Other businesses keep the older rule: highlighted while open (not finished or dismissed).
  const lawyerSetup = tenantType === "LAWYER";
  const onboardingOpen = lawyerSetup ? !!ob.data : ob.data?.active === true;
  const setupDone = lawyerSetup && !!ob.data && progress.left === 0;
  const mustFinish = lawyerSetup && !!ob.data && progress.left > 0;
  // the highlighted item shows how many steps are left, so the owner sees how much remains
  const badge = (n: NavItem) => (n.accent ? (onboardingOpen && !setupDone ? progress.left : 0) : baseBadge(n));
  useEffect(() => {
    if (!(lawyerSetup ? mustFinish : onboardingOpen) || path !== "/dashboard") return;
    try { if (sessionStorage.getItem("gs-opened")) return; sessionStorage.setItem("gs-opened", "1"); } catch { /* storage blocked: it just opens each time */ }
    router.replace("/dashboard/start");
  }, [lawyerSetup, mustFinish, onboardingOpen, path, router]);
  const accentOn = (n?: NavItem) => !!n?.accent && onboardingOpen;
  // law offices keep the setup highlight in brass (their identity colour); other workspaces keep the warm amber
  const hotBg = setupDone ? "bg-[linear-gradient(135deg,#10b981,#059669)] text-white" : lawyerSetup ? "bg-[linear-gradient(135deg,#ecd29e,#c9a566)] text-[#0b1730]" : "bg-[linear-gradient(135deg,#facc15,#f59e0b)] text-slate-900";
  const hotShadow = setupDone ? "shadow-[0_6px_18px_-6px_rgba(5,150,105,.8)]" : lawyerSetup ? "shadow-[0_6px_18px_-8px_rgba(201,165,102,.9)]" : "shadow-[0_6px_18px_-6px_rgba(245,158,11,.85)]";

  if (!ready || !me || customerOnly) return <div className="mx-auto max-w-6xl p-6 lg:p-10"><Loading /></div>;
  // The first-run setup (/dashboard/welcome) is a focused full-screen journey: signed in, but without the menu around it.
  if (path === "/dashboard/welcome" && !disabled) return <>{children}</>;

  // The item of the screen that is open: the longest matching path (so /products/labels is not /products), then the one whose ?tab= is the open part.
  const hitsIn = (list: NavItem[]) => {
    const hits = list.filter((n) => { const p = pathOf(n); return p === "/dashboard" ? path === p : path === p || path.startsWith(p + "/"); });
    const longest = Math.max(0, ...hits.map((n) => pathOf(n).length));
    return hits.filter((n) => pathOf(n).length === longest);
  };
  const pick = (same: NavItem[]) => same.find((n) => tabOf(n) === tabNow) ?? same.find((n) => !tabOf(n)) ?? same[0];
  const sameAll = hitsIn(nav);
  const exact = tabNow ? sameAll.find((n) => tabOf(n) === tabNow) : undefined;
  const blocked = sameAll.length > 0 && (exact ? !open_(exact) : !sameAll.some(open_));
  const current = pick(hitsIn(allowed));
  const railOf = (n?: NavItem) => n?.rail ?? rails[0]?.key;
  const activeRail = railOf(current);
  const sections = rails.filter((r) => allowed.some((n) => railOf(n) === r.key));
  const itemsOf = (key: string) => allowed.filter((n) => railOf(n) === key);
  const sectionBadge = (key: string) => itemsOf(key).reduce((s, n) => s + badge(n), 0);
  const bleed = fullBleed.some((p) => path === p || (path.startsWith(p + "/") && !path.startsWith(p + "/followups")));
  const fullName = `${me.firstName} ${me.lastName}`.trim();
  const role = tenantType === "CLINIC" ? "clinic" : tenantType === "LAWYER" ? "lawyer" : "store";
  const commandItems = allowed.map((n) => ({ href: n.href, label: t(n.label), group: rails.find((r) => r.key === railOf(n)) ? t(rails.find((r) => r.key === railOf(n))!.label) : undefined, icon: n.icon }));
  const quickOnes = allowed.filter((n) => n.quick && (!n.accent || accentOn(n)));   // the highlighted item takes a bottom-bar slot only while it is open
  const quick = (quickOnes.length > 0 ? quickOnes : allowed).slice(0, 4);
  const goSection = (key: string) => {
    const first = itemsOf(key).find((n) => !n.advanced) ?? itemsOf(key)[0];
    if (first) router.push(first.href);
  };
  const logout = async () => { await api("auth/logout", { body: {} }).catch(() => undefined); forgetPrivateCopies(); router.replace("/"); router.refresh(); };

  // ---- the sidebar (desktop): one wide column; every section is a chapter that folds open ----
  const collapsed = !pinned || bleed;
  const sbBadge = (count: number, hot = false) => count > 0 && <span className={`relative min-w-[1.3rem] rounded-full px-1.5 py-px text-center text-[10.5px] font-bold tnum ${hot ? "bg-slate-900 text-amber-300" : "bg-[var(--sb-accent)] text-[#0b0d12]"}`}>{count > 99 ? "99+" : count}</span>;
  const sbLink = (n: NavItem, sub = false) => {
    const active = n === current, count = badge(n), hot = accentOn(n);
    return (
      <Link key={n.href} href={n.href} aria-current={active ? "page" : undefined}
        className={`group relative flex items-center gap-3 rounded-[10px] font-medium transition-colors duration-150 ${sub ? "min-h-9 px-3 text-[13.5px]" : "min-h-11 px-3 text-[14.5px]"} ${hot ? `${hotBg} ${hotShadow} font-bold` : active ? "bg-[var(--sb-active)] text-[var(--sb-fg-strong)]" : "text-[var(--sb-fg)] hover:bg-[var(--sb-hover)] hover:text-[var(--sb-fg-strong)]"}`}>
        {active && !hot && <span className="absolute inset-y-2 -start-3 w-[3px] rounded-full bg-[var(--sb-accent)]" />}
        {!sub && <NavIcon icon={n.icon} className="h-[19px] w-[19px] shrink-0" />}
        <span className={`min-w-0 flex-1 truncate ${active ? "font-semibold" : ""}`}>{t(n.label)}</span>
        {sbBadge(count, hot)}
      </Link>
    );
  };
  const sbItems = (key: string) => {
    const rows = itemsOf(key);
    const main = rows.filter((n) => !n.advanced), expert = rows.filter((n) => n.advanced);
    const showExpert = advancedOpen || !!(current?.advanced && railOf(current) === key);
    const sectionsOf = (items: NavItem[]) => {
      const out: { group?: string; rows: NavItem[] }[] = [];
      items.forEach((n) => { const l = out[out.length - 1]; if (l && l.group === n.group) l.rows.push(n); else out.push({ group: n.group, rows: [n] }); });
      return out;
    };
    const list = (items: NavItem[]) => {
      const secs = sectionsOf(items);
      const foldable = secs.filter((x) => x.group).length >= 2;   // two or more sub-headings fold; only the one holding the open page starts open
      return secs.map((sec, i) => {
        if (!sec.group) return <div key={`s${i}`} className="space-y-0.5">{sec.rows.map((n) => sbLink(n, true))}</div>;
        const id = `${key}:${sec.group}`;
        const open = !foldable || (groupOpen[id] ?? (sec.rows.includes(current as NavItem) || secs.every((x) => !x.rows.includes(current as NavItem)) && i === 0));
        return (
          <div key={`s${i}`} className="space-y-0.5">
            {foldable
              ? <button type="button" aria-expanded={open} onClick={() => setGroupOpen((g) => ({ ...g, [id]: !open }))} className="flex w-full items-center gap-1.5 px-3 pb-1 pt-3 text-start text-[11px] font-semibold uppercase tracking-wider text-[var(--sb-fg)] opacity-70 transition hover:opacity-100 rtl:tracking-normal"><span className="flex-1">{t(sec.group)}</span><Icon name="chevron" className={`h-3 w-3 transition-transform duration-200 ${open ? "rotate-90" : "flip-rtl"}`} /></button>
              : <p className="px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wider text-[var(--sb-fg)] opacity-70 rtl:tracking-normal">{t(sec.group)}</p>}
            {open && sec.rows.map((n) => sbLink(n, true))}
          </div>
        );
      });
    };
    return (
      <div className="space-y-0.5 pb-1 pt-0.5">
        {list(main)}
        {expert.length > 0 && (
          <>
            <button type="button" onClick={() => setFlag(ADVANCED_KEY, !advancedOpen)} aria-expanded={showExpert} className="mt-2 flex min-h-9 w-full items-center gap-2 rounded-[10px] px-3 text-start text-[12.5px] font-semibold text-[var(--sb-fg)] opacity-70 transition hover:opacity-100">
              <NavIcon icon="sliders" className="h-4 w-4" /><span className="flex-1">{t("navgrp.advanced")}</span><Icon name="chevron" className={`h-3.5 w-3.5 transition-transform duration-200 ${showExpert ? "rotate-90" : "flip-rtl"}`} />
            </button>
            {showExpert && list(expert)}
          </>
        )}
      </div>
    );
  };
  const sbSection = (r: RailSection) => {
    const items = itemsOf(r.key), count = sectionBadge(r.key), on = r.key === activeRail, hot = items.some((n) => accentOn(n));
    if (collapsed) {
      return (
        <Tooltip key={r.key} label={t(r.label)}>
          <button type="button" onClick={() => goSection(r.key)} aria-label={t(r.label)} aria-current={on ? "true" : undefined}
            className={`relative mx-auto grid h-11 w-11 place-items-center rounded-[12px] transition-colors ${hot ? `${hotBg} ${hotShadow}` : on ? "bg-[var(--sb-active)] text-[var(--sb-fg-strong)]" : "text-[var(--sb-fg)] hover:bg-[var(--sb-hover)] hover:text-[var(--sb-fg-strong)]"}`}>
            <NavIcon icon={r.icon} className="h-[20px] w-[20px]" />
            {count > 0 && <span className="absolute -end-0.5 -top-0.5 flex h-[16px] min-w-[16px] items-center justify-center rounded-full bg-red-500 px-1 text-[9.5px] font-bold text-white ring-2 ring-[var(--sb-bg)]">{count > 99 ? "99+" : count}</span>}
          </button>
        </Tooltip>
      );
    }
    if (items.length === 1) return <div key={r.key}>{sbLink(items[0])}</div>;
    const isOpen = openSec[r.key] ?? on;
    return (
      <div key={r.key}>
        <button type="button" aria-expanded={isOpen} onClick={() => setOpenSec((o) => ({ ...o, [r.key]: !isOpen }))}
          className={`relative flex min-h-11 w-full items-center gap-3 rounded-[10px] px-3 text-start text-[14.5px] font-medium transition-colors ${on ? "text-[var(--sb-fg-strong)]" : "text-[var(--sb-fg)] hover:bg-[var(--sb-hover)] hover:text-[var(--sb-fg-strong)]"}`}>
          <NavIcon icon={r.icon} className="h-[19px] w-[19px] shrink-0" />
          <span className="min-w-0 flex-1 truncate">{t(r.label)}</span>
          {!isOpen && sbBadge(count)}
          <Icon name="chevron" className={`h-3.5 w-3.5 shrink-0 opacity-60 transition-transform duration-200 ${isOpen ? "rotate-90" : "flip-rtl"}`} />
        </button>
        <AnimatePresence initial={false}>
          {isOpen && (
            <motion.div initial={reduce ? false : { height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: reduce ? 0 : 0.22, ease: [0.2, 0.8, 0.2, 1] }} className="overflow-hidden">
              <div className="ms-[1.15rem] border-s border-[var(--sb-line)] ps-2">{sbItems(r.key)}</div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  };

  return (
    <div data-role={role} className={`bg-canvas print:block ${bleed ? "flex h-dvh flex-col overflow-hidden lg:flex-row" : "min-h-dvh lg:flex"}`}>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:start-3 focus:top-3 focus:z-[100] focus:rounded-[10px] focus:bg-surface focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-ink focus:shadow-card focus:ring-2 focus:ring-[var(--brand)]">{t("a11y.skip")}</a>
      <CommandPalette open={cmd} onClose={() => setCmd(false)} items={commandItems} />

      {/* ---------- desktop: the sidebar ---------- */}
      <aside data-collapsed={collapsed} className="sticky top-0 z-30 hidden h-screen shrink-0 flex-col print:hidden lg:flex" style={{ width: collapsed ? 76 : 284, background: "var(--sb-bg)", transition: reduce ? undefined : "width .24s cubic-bezier(.2,.8,.2,1)" }}>
        <div className={`flex items-center gap-3 pb-3 pt-5 ${collapsed ? "justify-center px-0" : "px-5"}`}>
          <Tooltip label={siteName}><Link href="/dashboard" aria-label={siteName} className="grid shrink-0 place-items-center rounded-[12px] ring-1 ring-white/15 transition hover:ring-white/35"><TenantMark className="h-10 w-10" /></Link></Tooltip>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="truncate font-display text-[16px] font-semibold leading-tight text-[var(--sb-fg-strong)]">{siteName}</p>
              <a href="/" target="_blank" rel="noreferrer" className="mt-0.5 inline-flex items-center gap-1 text-[12px] text-[var(--sb-fg)] transition hover:text-[var(--sb-fg-strong)]">{t("dash.viewSite")}<Icon name="external" className="h-3 w-3" /></a>
            </div>
          )}
        </div>
        {collapsed
          ? <Tooltip label={<span>{t("nav.search")} <span className="opacity-60">{isMac ? "⌘" : "Ctrl"} K</span></span>}><button type="button" onClick={() => setCmd(true)} aria-label={t("nav.search")} className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-[12px] bg-[var(--sb-field)] text-[var(--sb-fg)] transition hover:text-[var(--sb-fg-strong)]"><Icon name="search" className="h-[18px] w-[18px]" /></button></Tooltip>
          : <button type="button" onClick={() => setCmd(true)} className="mx-4 mb-3 flex h-10 items-center gap-2.5 rounded-[11px] bg-[var(--sb-field)] px-3 text-[13px] text-[var(--sb-fg)] transition hover:text-[var(--sb-fg-strong)]"><Icon name="search" className="h-4 w-4" /><span className="min-w-0 flex-1 truncate text-start">{t("nav.search")}</span><span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[10.5px] font-semibold">{isMac ? "⌘" : "Ctrl"} K</span></button>}
        <nav aria-label={siteName} className={`min-h-0 flex-1 space-y-1 overflow-y-auto pb-4 [scrollbar-width:thin] ${collapsed ? "px-2" : "px-4"}`}>{sections.map(sbSection)}</nav>
        <div className={`border-t border-[var(--sb-line)] ${collapsed ? "px-2 py-3" : "px-4 py-3"}`}>
          <div className={`flex items-center ${collapsed ? "flex-col gap-2" : "gap-2.5"}`}>
            <AccountMenu name={fullName} roles={me.roles.map((r) => t(`role.${r}`)).join(", ")} onLogout={logout} />
            {!collapsed && <div className="min-w-0 flex-1"><p className="truncate text-[13px] font-semibold text-[var(--sb-fg-strong)]">{fullName}</p><p className="truncate text-[11.5px] text-[var(--sb-fg)]">{me.roles.map((r) => t(`role.${r}`)).join(", ")}</p></div>}
            <Bell dark />
            {!bleed && (
              <Tooltip label={pinned ? t("nav.collapse") : t("nav.expand")}>
                <button type="button" onClick={() => setFlag(PANEL_KEY, !pinned)} aria-label={pinned ? t("nav.collapse") : t("nav.expand")} className="grid h-11 w-11 place-items-center rounded-[12px] text-[var(--sb-fg)] transition hover:bg-[var(--sb-hover)] hover:text-[var(--sb-fg-strong)]">
                  <Icon name="layout" className={`h-[18px] w-[18px] ${(pinned ? locale === "ar" : locale !== "ar") ? "-scale-x-100" : ""}`} />
                </button>
              </Tooltip>
            )}
          </div>
          {!collapsed && !whiteLabel && <div className="mt-2.5"><PoweredBy label={t("brand.powered")} name={t("brand.name")} /></div>}
        </div>
      </aside>

      {/* ---------- phone top bar ---------- */}
      <header className="glass sticky top-0 z-30 flex items-center justify-between gap-2 px-2.5 py-2 hairline-b print:hidden lg:hidden">
        <Link href="/dashboard" className="flex min-w-0 items-center gap-2 ps-1"><TenantMark className="h-8 w-8" /><span className="truncate font-display text-[15px] font-semibold text-ink">{current ? t(current.label) : siteName}</span></Link>
        <span className="flex items-center">
          {onboardingOpen && <Link href="/dashboard/start" className={`me-1 inline-flex min-h-9 items-center gap-1 rounded-full px-3 text-[12.5px] font-extrabold max-sm:hidden ${hotBg} ${hotShadow}`}><Icon name={setupDone ? "check" : "sparkles"} className="h-3.5 w-3.5" />{t("nav.start")}{!setupDone && progress.left > 0 && <span className="rounded-full bg-slate-900/80 px-1.5 text-[11px] tnum text-amber-300">{progress.left}</span>}</Link>}
          <button onClick={() => setCmd(true)} aria-label={t("nav.search")} className="grid h-11 w-11 place-items-center rounded-[10px] text-muted"><Icon name="search" className="h-[19px] w-[19px]" /></button>
          <Bell />
        </span>
      </header>

      <div className={`flex min-w-0 flex-1 flex-col ${bleed ? "min-h-0 overflow-hidden" : ""}`}>
        {can("billing.manage") && <SubscriptionBar status={billing.data} />}
        {/* ---------- desktop header ---------- */}
        {!bleed && (
          <header className="glass sticky top-0 z-20 hidden h-14 items-center justify-between gap-4 px-8 hairline-b print:hidden lg:flex">
            <div className="flex min-w-0 items-center gap-2 text-[13px]">
              {activeRail && rails.find((r) => r.key === activeRail) && current && pathOf(current) !== "/dashboard" && <><span className="text-faint">{t(rails.find((r) => r.key === activeRail)!.label)}</span><Icon name="chevron" className="h-3.5 w-3.5 text-faint flip-rtl" /></>}
              <span className="truncate font-semibold text-ink">{current ? t(current.label) : siteName}</span>
            </div>
            <div className="flex items-center gap-1">
              <a href={`/api/lang?l=${locale === "ar" ? "en" : "ar"}`} className="inline-flex h-9 items-center gap-1.5 rounded-[10px] px-2.5 text-xs font-semibold text-muted transition hover:bg-[color-mix(in_srgb,var(--ink)_6%,transparent)] hover:text-ink"><Icon name="globe" className="h-4 w-4" />{locale === "ar" ? "EN" : "عربي"}</a>
              <ThemeToggle />
            </div>
          </header>
        )}
        <motion.main id="main" tabIndex={-1} key={bleed ? "bleed" : path} initial={reduce || bleed ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.26, ease: [0.2, 0.8, 0.2, 1] }}
          className={bleed ? "relative flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden pb-[var(--tabbar-h)] lg:pb-0" : "mx-auto w-full min-w-0 max-w-[90rem] flex-1 overflow-x-clip p-4 pb-[calc(var(--tabbar-h)+var(--safe-b)+2.5rem)] sm:p-6 sm:pb-[calc(var(--tabbar-h)+var(--safe-b)+2.5rem)] lg:px-10 lg:py-8 print:p-0"}>
          <SwRegister />
          {!online && <div className="mb-4 flex shrink-0 items-center gap-2 rounded-[12px] bg-amber-50 px-4 py-2.5 text-sm text-amber-900 ring-1 ring-inset ring-amber-600/20 print:hidden"><Icon name="alert" className="h-4 w-4" />{t("offline.dashboard")}</div>}
          {disabled && !canPay
            ? <div className="mx-auto mt-10 max-w-md rounded-[16px] bg-surface p-8 text-center shadow-card"><span className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-[14px] bg-red-50 text-red-600"><Icon name="alert" /></span><h1 className="font-display text-lg font-semibold text-ink">{t("sub.disabledTitle")}</h1><p className="mt-2 text-sm text-muted">{t("sub.ownerOnly")}</p></div>
            : blocked
              ? <div className="mx-auto mt-10 max-w-md rounded-[16px] bg-surface p-8 text-center shadow-card"><span className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-[14px] bg-slate-100 text-slate-600"><Icon name="shield" /></span><h1 className="font-display text-lg font-semibold text-ink">{t("dash.noAccess")}</h1><p className="mt-2 text-sm text-muted">{t("dash.noAccessHint")}</p></div>
              : <NavTitleContext.Provider value={current ? t(current.label) : null}>{children}</NavTitleContext.Provider>}
        </motion.main>
      </div>

      {/* ---------- phone tab bar ---------- */}
      <nav className="glass fixed inset-x-0 bottom-0 z-30 flex justify-around px-1 pb-[max(0.35rem,env(safe-area-inset-bottom))] pt-1 print:hidden lg:hidden" style={{ boxShadow: "inset 0 1px 0 var(--line)" }}>
        {quick.map((n) => {
          const on = n === current, count = badge(n) || (n.rail ? sectionBadge(n.rail) : 0);
          return (
            <Link key={n.href} href={n.href} className={`relative flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-xl py-1 text-[10.5px] font-medium transition active:scale-95 ${accentOn(n) ? (setupDone ? "font-bold text-emerald-700" : "font-bold text-amber-700") : on ? "text-ink" : "text-faint"}`}>
              <span className={`relative grid h-8 w-14 place-items-center ${accentOn(n) ? `rounded-full ${hotBg}` : ""}`}>
                {on && <motion.span layoutId="quick-active" transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 500, damping: 38 }} className="absolute inset-0 rounded-full bg-brand-soft-2" />}
                <span className={`relative ${on ? "text-brand" : ""}`}><NavIcon icon={n.icon} className="h-5 w-5" /></span>
                {count > 0 && (accentOn(n) ? <span className="absolute -end-0.5 -top-1 min-w-4 rounded-full bg-slate-900 px-1 text-center text-[10px] font-bold leading-4 text-amber-300 tnum">{count}</span> : <span className="absolute end-2 top-0 h-2 w-2 rounded-full bg-red-500 ring-2 ring-surface" />)}
              </span>
              <span className="max-w-full truncate">{t(n.short ?? n.label)}</span>
            </Link>
          );
        })}
        <button onClick={() => setMore(true)} className="flex min-w-0 flex-1 flex-col items-center gap-0.5 py-1 text-[10.5px] font-medium text-faint active:scale-95">
          <span className="grid h-8 w-14 place-items-center"><Icon name="menu" className="h-5 w-5" /></span>
          <span>{t("common.more")}</span>
        </button>
      </nav>

      {/* ---------- phone: the whole menu ---------- */}
      <Sheet open={more} onClose={() => setMore(false)} title={siteName} label={t("common.more")}>
        <div className="-mt-1 mb-4"><WorkspaceCard role={role} siteName={siteName} /></div>
        <button type="button" onClick={() => { setMore(false); setCmd(true); }} className="mb-5 flex h-11 w-full items-center gap-2 rounded-[12px] bg-canvas px-3.5 text-[14px] text-faint ring-1 ring-line"><Icon name="search" className="h-4 w-4" />{t("nav.search")}</button>
        <div className="space-y-5">
          {sections.map((r) => (
            <section key={r.key}>
              <p className="mb-2 flex items-center gap-2 px-1 text-[12px] font-semibold uppercase tracking-wide text-faint"><Icon name={r.icon} className="h-3.5 w-3.5" />{t(r.label)}</p>
              <div className="grid grid-cols-2 gap-1.5">
                {itemsOf(r.key).map((n) => {
                  const on = n === current, count = badge(n);
                  return (
                    <Link key={n.href} href={n.href} onClick={() => setMore(false)} className={`relative flex items-center gap-2 rounded-[12px] px-3 py-2.5 text-[13.5px] font-medium ring-1 transition active:scale-[.98] ${on ? "bg-brand-soft text-brand ring-brand/20" : "bg-surface text-ink-2 ring-line"}`}>
                      <NavIcon icon={n.icon} className="h-4 w-4 shrink-0" /><span className="min-w-0 flex-1 truncate">{t(n.label)}</span>
                      {count > 0 && <span className="rounded-full bg-red-500 px-1.5 text-[10px] font-bold text-white">{count}</span>}
                    </Link>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
        <div className="mt-6 flex items-center justify-between gap-2 border-t border-line pt-4">
          <span className="flex min-w-0 items-center gap-2.5"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-surface-2 text-ink-2 ring-1 ring-line"><Icon name="user" className="h-5 w-5" /></span><span className="min-w-0"><span className="block truncate text-[13.5px] font-semibold text-ink">{fullName}</span><span className="block truncate text-[11.5px] text-faint">{me.roles.map((r) => t(`role.${r}`)).join(", ")}</span></span></span>
          <span className="flex items-center gap-1">
            <a href={`/api/lang?l=${locale === "ar" ? "en" : "ar"}`} className="inline-flex h-9 items-center gap-1 rounded-[10px] px-2.5 text-xs font-semibold text-muted ring-1 ring-line">{locale === "ar" ? "EN" : "عربي"}</a>
            <ThemeToggle />
            <button type="button" onClick={logout} className="grid h-9 w-9 place-items-center rounded-[10px] text-muted ring-1 ring-line" aria-label={t("nav.logout")}><Icon name="logout" className="h-4 w-4 flip-rtl" /></button>
          </span>
        </div>
      </Sheet>
    </div>
  );
}

/** The business at the top of the panel: name, «view site», and the live status of the website and (for shops) the AI seller. */
function WorkspaceCard({ role, siteName }: { role: string; siteName: string }) {
  const { t } = useI18n();
  const { canSee } = useMe();
  const ai = useApi<{ enabled: boolean; pointsMinor?: number }>(role === "store" && canSee("ai") ? "store/ai/settings" : null);
  const aiOn = !!ai.data?.enabled && (ai.data.pointsMinor ?? 1) >= 100;
  return (
    <div className="rounded-[14px] bg-surface p-3 ring-1 ring-line">
      <div className="flex items-center gap-2.5">
        <TenantMark className="h-9 w-9" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13.5px] font-semibold text-ink">{siteName}</p>
          <a href="/" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11.5px] text-faint transition hover:text-brand">{t("dash.viewSite")}<Icon name="external" className="h-3 w-3" /></a>
        </div>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700"><span className="live-dot h-1.5 w-1.5 rounded-full bg-emerald-500" />{t("dash.siteLive")}</span>
        {role === "store" && ai.data && (
          <Link href="/dashboard/ai?tab=settings" className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${aiOn ? "bg-violet-50 text-violet-700" : "bg-slate-100 text-slate-600"}`}>
            <Icon name="sparkles" className="h-3 w-3" />{aiOn ? t("dash.aiOn") : t("dash.aiOff")}
          </Link>
        )}
      </div>
    </div>
  );
}

/** Notifications: the bell with the unread count; a popover with the latest five and «mark all read». */
function Bell({ dark }: { dark?: boolean }) {
  const { t, locale } = useI18n();
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const unread = useApi<{ count: number }>("notifications/unread-count");
  const latest = useApi<{ data: { id: string; notificationType: string; title: string; body?: string; payload?: string | null; readAt?: string; createdAt: string }[] }>(open ? "notifications?pageSize=6" : null);
  useEffect(() => {
    // a new request or reminder shows up within seconds, and at once when the person comes back to the tab
    const id = setInterval(() => { if (!document.hidden) void unread.reload(); }, 12_000);
    const back = () => { if (!document.hidden) void unread.reload(); };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", back); window.removeEventListener("focus", back); };
  }, [unread]);
  const count = unread.data?.count ?? 0;
  useEffect(() => { if (open) void latest.reload(); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count]);
  // on opening the dashboard with unread items the list opens by itself once per session, so nothing new is missed
  useEffect(() => {
    if (!count || !dark) return;
    try { if (sessionStorage.getItem("bell-shown")) return; sessionStorage.setItem("bell-shown", "1"); } catch { return; }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reacts to the first unread count of the session
    setOpen(true);
  }, [count, dark]);
  const router = useRouter();
  const close = useCallback(() => setOpen(false), []);
  const btn = (
    <button ref={ref} type="button" onClick={() => setOpen((v) => !v)} aria-label={t("nav.notifications")}
      className={dark ? "relative grid h-11 w-11 place-items-center overflow-hidden rounded-[13px] text-[var(--rail-fg)] transition hover:bg-white/[.07] hover:text-[var(--rail-fg-hover)]" : "relative grid h-11 w-11 place-items-center overflow-hidden rounded-[10px] text-muted"}>
      <Icon name="bell" className="h-[19px] w-[19px]" />
      {count > 0 && <span aria-hidden className="absolute inset-0 animate-pulse rounded-[13px] bg-amber-400/25 motion-reduce:animate-none" />}
      {count > 0 && <span className={`absolute end-1.5 top-1.5 flex h-4 min-w-4 animate-pop items-center justify-center rounded-full bg-red-500 px-1 text-[9.5px] font-bold text-white ring-2 ${dark ? "ring-[var(--rail-bg)]" : "ring-surface"}`}>{count > 99 ? "99+" : count}</span>}
    </button>
  );
  return (
    <>
      {dark ? <Tooltip label={t("nav.notifications")}>{btn}</Tooltip> : btn}
      <Popover open={open} onClose={close} anchor={ref} placement={dark ? "right" : "bottom-end"} width={340} label={t("nav.notifications")}>
        <div className="flex items-center justify-between px-2.5 pb-2 pt-1.5">
          <p className="text-[13.5px] font-semibold">{t("nav.notifications")}</p>
          {count > 0 && <button type="button" onClick={async () => { await api("notifications/read-all", { body: {} }).catch(() => undefined); await unread.reload(); await latest.reload(); }} className="text-[12px] font-semibold text-brand">{t("notif.readAll")}</button>}
        </div>
        <div className="max-h-[22rem] overflow-y-auto">
          {latest.data?.data.length === 0 && <p className="px-3 py-6 text-center text-[13px] text-faint">{t("notif.none")}</p>}
          {!latest.data && <div className="space-y-2 p-2">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-12 rounded-[10px]" />)}</div>}
          {latest.data?.data.map((n) => (
            <div key={n.id} role="button" tabIndex={0} onClick={async () => { const href = notificationHref(n.notificationType, n.payload); if (!n.readAt) await api(`notifications/${n.id}/read`, { body: {} }).catch(() => undefined); void unread.reload(); close(); if (href) router.push(href); }}
              onKeyDown={(e) => { if (e.key === "Enter") (e.currentTarget as HTMLElement).click(); }}
              className={`flex cursor-pointer gap-2.5 rounded-[10px] px-2.5 py-2 hover:bg-[color-mix(in_srgb,var(--ink)_6%,transparent)] ${n.readAt ? "" : "bg-amber-50 shadow-[inset_3px_0_0_#f59e0b]"}`}>
              <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.readAt ? "bg-transparent" : "bg-amber-500"}`} />
              <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-semibold text-ink">{n.title}</span>{n.body && <span className="line-clamp-2 block text-[12px] text-muted">{n.body}</span>}<span className="text-[11px] text-faint">{dateTime(n.createdAt, locale)}</span></span>
            </div>
          ))}
        </div>
        <Link href="/dashboard/notifications" onClick={close} className="mt-1 block rounded-[10px] px-2.5 py-2 text-center text-[12.5px] font-semibold text-muted hover:bg-[color-mix(in_srgb,var(--ink)_4%,transparent)] hover:text-ink">{t("notif.all")}</Link>
      </Popover>
    </>
  );
}

/** The avatar at the bottom of the rail: who is signed in, theme, language and sign out. */
function AccountMenu({ name, roles, onLogout }: { name: string; roles: string; onLogout: () => void }) {
  const { t, locale } = useI18n();
  const theme = useTheme();
  return (
    <Menu placement="right" label={name} items={[
      { label: t("theme.light"), icon: "sun", checked: theme === "light", onSelect: () => setTheme("light") },
      { label: t("theme.dark"), icon: "moon", checked: theme === "dark", onSelect: () => setTheme("dark") },
      { label: t("theme.system"), icon: "monitor", checked: theme === "system", onSelect: () => setTheme("system") },
      "divider",
      { label: locale === "ar" ? "English" : "العربية", icon: "globe", onSelect: () => { window.location.href = `/api/lang?l=${locale === "ar" ? "en" : "ar"}`; } },
      { label: locale === "ar" ? "ملفي" : "My profile", icon: "user", onSelect: () => { window.location.href = "/dashboard/profile"; } },
      { label: t("nav.notifications"), icon: "bell", onSelect: () => { window.location.href = "/dashboard/notifications"; } },
      "divider",
      { label: t("nav.logout"), icon: "logout", danger: true, onSelect: onLogout },
    ]} trigger={({ toggle }) => (
      <button type="button" onClick={toggle} aria-label={name} title={`${name} · ${roles}`} className="mt-1 rounded-full ring-2 ring-white/15 transition hover:ring-white/40">
        <span className="grid h-9 w-9 place-items-center rounded-full bg-white/10 text-white"><Icon name="user" className="h-5 w-5" /></span>
      </button>
    )} />
  );
}
