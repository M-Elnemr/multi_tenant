import { SolutionPage, solutionMetadata } from "@/components/landing/lawyer/solutions";
import { SOLUTIONS } from "@/lib/seo/lawyer-solutions";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;
export function generateStaticParams() { return SOLUTIONS.map((s) => ({ slug: s.slug })); }
export async function generateMetadata({ params }: Props) { return solutionMetadata((await params).slug); }

/** elmustashar.net/solutions/{slug}: one product page. */
export default async function Page({ params }: Props) { return <SolutionPage slug={(await params).slug} />; }
