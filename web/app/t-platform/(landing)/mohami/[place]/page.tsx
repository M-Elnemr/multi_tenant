import { LawyerDirectory, directoryMetadata } from "@/components/landing/lawyer/directory";

type Props = { params: Promise<{ place: string }>; searchParams: Promise<{ page?: string }> };

export async function generateMetadata({ params, searchParams }: Props) {
  return directoryMetadata((await params).place, undefined, (await searchParams).page);
}

/** elmanassa.shop/mohami/{place}: every listed law office in a governorate or district («محامين في المعادي»); "egypt" = all. */
export default async function Page({ params, searchParams }: Props) {
  return <LawyerDirectory placeKey={(await params).place} pageParam={(await searchParams).page} />;
}
