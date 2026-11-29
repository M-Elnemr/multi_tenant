import { renderLnPage } from "@/components/lawyer/templates/render"; // DR-B
import { LawyerLd, lawyerMetadata } from "@/lib/seo/lawyer";

export const dynamic = "force-dynamic";

export const generateMetadata = () => lawyerMetadata("reviews");

export default async function Page() {
  const body = await renderLnPage("reviews");
  return <><LawyerLd page="reviews" />{body}</>;
}
