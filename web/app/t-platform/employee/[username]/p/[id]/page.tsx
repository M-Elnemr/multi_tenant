import { originOf } from "@/lib/resume/public";
import { ProjectDetail, projectMetadata } from "../../../portfolio";

type Props = { params: Promise<{ username: string; id: string }> };

export async function generateMetadata({ params }: Props) { const { username, id } = await params; return projectMetadata(username, undefined, id); }
export default async function Page({ params }: Props) { const { username, id } = await params; return <ProjectDetail username={username} idParam={id} origin={await originOf()} />; }
