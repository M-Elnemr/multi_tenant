import { currentHost } from "@/lib/backend";
import { resolveHost } from "@/lib/tenant";
import type { Metadata } from "next";
import { RegisterWizard } from "./wizard";

// ?type=… only preselects a card: every variant is the same page for Google, so the canonical is the bare /register
export const metadata: Metadata = { title: "Start free · ابدأ مجانًا", alternates: { canonical: "/register" } };

export default async function Register({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const { type } = await searchParams;
  const info = await resolveHost(await currentHost());
  return <RegisterWizard rootDomain={info.kind === "PLATFORM" ? info.rootDomain : ""} lawyerDomain={(process.env.LAWYER_DOMAIN ?? "").trim().toLowerCase()} initialType={type === "CLINIC" ? "CLINIC" : type === "STORE" ? "STORE" : type === "LAWYER" ? "LAWYER" : type === "SERVICE" ? "SERVICE" : null} />;
}
