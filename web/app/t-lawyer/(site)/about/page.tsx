import { renderLnPage } from "@/components/lawyer/templates/render"; // DR-B
import { LawyerLd, lawyerMetadata } from "@/lib/seo/lawyer";

export const dynamic = "force-dynamic";

export const generateMetadata = () => lawyerMetadata("about");

export default async function Page() {
  const body = await renderLnPage("about");
  return <><LawyerLd page="about" />{body}</>;
}
