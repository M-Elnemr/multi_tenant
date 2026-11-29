import { renderLnPage } from "@/components/lawyer/templates/render"; // DR-B
import { LawyerLd, lawyerMetadata } from "@/lib/seo/lawyer";

export const dynamic = "force-dynamic";

export const generateMetadata = () => lawyerMetadata("services");

export default async function Page() {
  const body = await renderLnPage("services");
  return <><LawyerLd page="services" />{body}</>;
}
