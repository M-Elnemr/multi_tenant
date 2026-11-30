import { ArticlesIndex, articlesIndexMetadata } from "@/components/landing/lawyer/articles";

export const generateMetadata = articlesIndexMetadata;

/** elmustashar.net/articles: legal-awareness articles. */
export default function Page() {
  return <ArticlesIndex />;
}
