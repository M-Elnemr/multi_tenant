import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { ToastProvider } from "@/components/resume/ui";
import { resumeJson, resumeToken } from "@/lib/resume/session";
import type { Account } from "@/lib/resume/types";
import { Wizard } from "./wizard";

export const metadata: Metadata = { title: "Elmanassa Resume", robots: { index: false, follow: false } };

export default async function Page() {
  const token = await resumeToken();
  const account = token ? await resumeJson<Account>("me", { token }) : null;
  if (!account) redirect("/employee/login");
  return <ToastProvider><Wizard /></ToastProvider>;
}
