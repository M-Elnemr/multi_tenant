import { CvBuilder } from "../cv-builder";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <CvBuilder id={(await params).id} />;
}
