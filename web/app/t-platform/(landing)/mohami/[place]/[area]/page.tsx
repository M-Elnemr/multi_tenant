import { LawyerDirectory, directoryMetadata } from "@/components/landing/lawyer/directory";

type Props = { params: Promise<{ place: string; area: string }>; searchParams: Promise<{ page?: string }> };

export async function generateMetadata({ params, searchParams }: Props) {
  const p = await params;
  return directoryMetadata(p.place, p.area, (await searchParams).page);
}

/** elmanassa.shop/mohami/{place}/{area}: «محامي جنائي في المعادي» — offices of one practice area in one place. */
export default async function Page({ params, searchParams }: Props) {
  const p = await params;
  return <LawyerDirectory placeKey={p.place} areaKey={p.area} pageParam={(await searchParams).page} />;
}
