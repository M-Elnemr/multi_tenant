import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { ToastProvider } from "@/components/resume/ui";
import { resumeJson, resumeToken } from "@/lib/resume/session";
import type { Account } from "@/lib/resume/types";
import { Shell } from "./shell";

export const metadata: Metadata = { title: "Elmanassa Resume", robots: { index: false, follow: false } };

/** Everything under /employee/dashboard is private: the session is verified on the server before anything renders, and the pages are never indexed. */
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const token = await resumeToken();
  const account = token ? await resumeJson<Account>("me", { token }) : null;
  if (!account) redirect("/employee/login?next=/employee/dashboard");
  return <ToastProvider><Shell account={account}>{children}</Shell></ToastProvider>;
}
