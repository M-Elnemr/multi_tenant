import { renderLnPage } from "@/components/lawyer/templates/render"; // DR-B
import { LawyerLd, lawyerMetadata } from "@/lib/seo/lawyer";

export const dynamic = "force-dynamic";

export const generateMetadata = () => lawyerMetadata("contact");

export default async function Page() {
  const body = await renderLnPage("contact");
  return <><LawyerLd page="contact" />{body}</>;
}
