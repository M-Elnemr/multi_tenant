import { Suspense } from "react";
import { AuthCard } from "@/components/auth-card";
import { LoginForm } from "@/components/login-form";
import { getT } from "@/lib/i18n-server";
import { currentHost } from "@/lib/backend";
import { resolveHost } from "@/lib/tenant";

export default async function PlatformLogin({ searchParams }: { searchParams: Promise<{ phone?: string }> }) {
  const { t } = await getT();
  const { phone } = await searchParams;
  const info = await resolveHost(await currentHost());
  const lawyer = info.kind === "PLATFORM" && !!info.lawyerSite;
  return (
    <AuthCard title={t("login.title")} subtitle={t("login.platformHint")}>
      <Suspense><LoginForm defaultIdentifier={phone ?? ""} phoneOnly={lawyer} staff={!lawyer} /></Suspense>
    </AuthCard>
  );
}
