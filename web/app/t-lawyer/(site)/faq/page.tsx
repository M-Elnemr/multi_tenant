import { renderLnPage } from "@/components/lawyer/templates/render"; // DR-B
import { LawyerLd, lawyerMetadata } from "@/lib/seo/lawyer";

export const dynamic = "force-dynamic";

export const generateMetadata = () => lawyerMetadata("faq");

export default async function Page() {
  const body = await renderLnPage("faq");
  return <><LawyerLd page="faq" />{body}</>;
}
