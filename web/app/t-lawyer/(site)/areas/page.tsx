import { renderLnPage } from "@/components/lawyer/templates/render"; // DR-B
import { LawyerLd, lawyerMetadata } from "@/lib/seo/lawyer";

export const dynamic = "force-dynamic";

export const generateMetadata = () => lawyerMetadata("areas");

export default async function Page() {
  const body = await renderLnPage("areas");
  return <><LawyerLd page="areas" />{body}</>;
}
