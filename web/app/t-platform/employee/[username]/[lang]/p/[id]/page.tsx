import { notFound } from "next/navigation";
import { originOf } from "@/lib/resume/public";
import { ProjectDetail, projectMetadata } from "../../../../portfolio";

type Props = { params: Promise<{ username: string; lang: string; id: string }> };

export async function generateMetadata({ params }: Props) { const { username, lang, id } = await params; if (lang !== "ar" && lang !== "en") notFound(); return projectMetadata(username, lang, id); }
export default async function Page({ params }: Props) { const { username, lang, id } = await params; if (lang !== "ar" && lang !== "en") notFound(); return <ProjectDetail username={username} lang={lang} idParam={id} origin={await originOf()} />; }
