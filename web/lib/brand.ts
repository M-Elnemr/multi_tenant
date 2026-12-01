import { currentHost } from "./backend";
import { isLawyerSiteHost } from "./seo/directory";
import { resolveHost } from "./tenant";
import { type BrandId, brandOf } from "./brand-data";

/**
 * Which brand the page belongs to: the lawyers' own domain (elmustashar.net, www and its pages) and every law office (its own site and dashboard) are Elmustashar;
 * everything else is Elmanassa. One decision per request, used by the root layout (tab icon, share image, manifest) and handed to the components through the page context.
 */
export async function getBrandId(): Promise<BrandId> {
  const host = await currentHost();
  if (isLawyerSiteHost(host)) return "elmustashar";
  const info = await resolveHost(host);
  if (info.kind === "PLATFORM" && info.lawyerSite) return "elmustashar";
  if (info.kind === "TENANT" && info.type === "LAWYER") return "elmustashar";
  return "elmanassa";
}

export async function getBrand() { return brandOf(await getBrandId()); }
