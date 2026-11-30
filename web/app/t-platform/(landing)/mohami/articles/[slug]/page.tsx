import { ArticlePage, articleMetadata } from "@/components/landing/lawyer/articles";
import { ARTICLES } from "@/lib/articles/lawyer-articles";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;
export function generateStaticParams() { return ARTICLES.map((a) => ({ slug: a.slug })); }
export async function generateMetadata({ params }: Props) { return articleMetadata((await params).slug); }

/** elmustashar.net/articles/{slug}: one article. */
export default async function Page({ params }: Props) {
  return <ArticlePage slug={(await params).slug} />;
}
