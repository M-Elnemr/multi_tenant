import { LetterEditor } from "../letter-editor";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <LetterEditor id={(await params).id} />;
}
