import type { Metadata } from "next";
import { currentHost } from "@/lib/backend";
import { fileUrl } from "@/lib/media";
import { resolveHost } from "@/lib/tenant";
import { PortalShell } from "@/components/lawyer/portal";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** The law office's client portal on its own address: the office's name and logo, a simple calm layout that works with every website design. */
export default async function LawyerPortalLayout({ children }: { children: React.ReactNode }) {
  const info = await resolveHost(await currentHost());
  const tenant = info.kind === "TENANT" ? info : null;
  const logoId = tenant ? (tenant.branding as { logo_file_id?: string }).logo_file_id ?? null : null;
  return <PortalShell name={tenant?.name ?? ""} logo={logoId ? fileUrl(logoId, "thumb") : null}>{children}</PortalShell>;
}
