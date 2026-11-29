import { LawyerProfile, profileMetadata } from "@/components/landing/lawyer/profile";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  return profileMetadata(decodeURIComponent((await params).slug));
}

/** elmustashar.net/p/{slug} (or /mohami/p/{slug}): one lawyer's page in the directory, made to be found by the lawyer's name. */
export default async function Page({ params }: Props) {
  return <LawyerProfile slug={decodeURIComponent((await params).slug)} />;
}
