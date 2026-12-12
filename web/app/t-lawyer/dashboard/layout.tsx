import { DashboardShell, type NavItem, type RailSection } from "@/components/dashboard/shell";

const NAV: NavItem[] = [
  // «ابدأ موقعك»: the guided setup, first in the menu and highlighted while it is not finished
  { href: "/dashboard/start", label: "nav.start", short: "nav.startShort", screen: "start", icon: "sparkles", rail: "start", quick: true, accent: true },
  { href: "/dashboard", label: "nav.overview", group: "navgrp.office", icon: "dashboard", rail: "home", quick: true },
  { href: "/dashboard/schedule", label: "lw.nav.schedule", group: "navgrp.office", screen: "schedule", icon: "calendar", rail: "office", quick: true },
  { href: "/dashboard/bookings", label: "lw.nav.bookings", group: "navgrp.office", screen: "bookings", icon: "clock", rail: "office" },
  { href: "/dashboard/inbox", label: "lw.nav.inbox", group: "navgrp.office", screen: "inbox", icon: "chat", rail: "office", quick: true, badge: { path: "lawyer/inbox/counts", field: "unread", tone: "red" } },
  { href: "/dashboard/inquiries", label: "lw.nav.inquiries", group: "navgrp.office", screen: "inbox", icon: "phone", rail: "office", badge: { path: "lawyer/inbox/counts", field: "newInquiries", tone: "red" } },
  { href: "/dashboard/cases", label: "lw.nav.cases", group: "navgrp.work", screen: "cases", icon: "briefcase", rail: "cases", quick: true },
  { href: "/dashboard/clients", label: "lw.nav.clients", group: "navgrp.work", screen: "clients", icon: "users", rail: "cases", quick: true },
  { href: "/dashboard/messages", label: "lw.nav.messages", group: "navgrp.work", screen: "clients", icon: "chat", rail: "cases" },
  { href: "/dashboard/finance", label: "lw.nav.finance", group: "navgrp.work", screen: "money", icon: "wallet", rail: "cases" },
  { href: "/dashboard/expenses", label: "lw.nav.expenses", group: "navgrp.work", perm: "legal.expense.own", hideWhenScreen: "money", icon: "receipt", rail: "cases" },
  { href: "/dashboard/search", label: "lw.nav.search", group: "navgrp.work", screen: ["cases", "clients"], icon: "search", rail: "cases" },
  { href: "/dashboard/website", label: "lw.nav.website", group: "navgrp.setup", screen: "website", icon: "globe", rail: "setup" },
  { href: "/dashboard/channels", label: "lw.nav.channels", group: "navgrp.setup", screen: "channels", icon: "chat", rail: "setup" },
  { href: "/dashboard/services", label: "nav.services", group: "navgrp.setup", screen: "services", icon: "services", rail: "setup" },
  { href: "/dashboard/hours", label: "lw.nav.hours", group: "navgrp.setup", screen: ["schedule", "settings"], icon: "clock", rail: "setup" },
  { href: "/dashboard/settings?tab=booking", label: "lw.nav.bookingSettings", group: "navgrp.setup", screen: "settings", icon: "settings", rail: "setup" },
  { href: "/dashboard/settings?tab=whatsapp", label: "lw.nav.waSettings", group: "navgrp.setup", screen: "whatsapp", icon: "chat", rail: "setup" },
  { href: "/dashboard/profile", label: "lw.nav.profile", group: "navgrp.account", icon: "user", rail: "account" },
  { href: "/dashboard/domains", label: "nav.domains", group: "navgrp.account", screen: "domains", icon: "link", rail: "account" },
  { href: "/dashboard/lawyers", label: "nav.lawyers", group: "navgrp.account", perm: "legal.firm.manage", icon: "scale", rail: "account" },
  { href: "/dashboard/staff", label: "nav.staff", group: "navgrp.account", perm: "staff.manage", icon: "users", rail: "account" },
  { href: "/dashboard/billing", label: "nav.billing", group: "navgrp.account", screen: "billing", icon: "billing", rail: "account" },
  { href: "/dashboard/notifications", label: "nav.notifications", group: "navgrp.account", icon: "bell", rail: "account" },
];

const RAILS: RailSection[] = [
  { key: "start", label: "rail.start", icon: "sparkles" },
  { key: "home", label: "rail.home", icon: "dashboard" },
  { key: "office", label: "rail.office", icon: "calendar" },
  { key: "cases", label: "rail.cases", icon: "briefcase" },
  { key: "setup", label: "rail.officeSetup", icon: "scale" },
  { key: "account", label: "rail.account", icon: "settings" },
];

export default function LawyerDashboardLayout({ children }: { children: React.ReactNode }) {
  return <DashboardShell nav={NAV} rails={RAILS}>{children}</DashboardShell>;
}
