import { notFound, permanentRedirect } from "next/navigation";
import { loadProfile, originOf } from "@/lib/resume/public";
import { PortfolioPage, portfolioMetadata } from "../../portfolio";

type Props = { params: Promise<{ username: string; lang: string }> };

async function guard(username: string, lang: string) {
  if (lang !== "ar" && lang !== "en") notFound();
  const p = await loadProfile(username, lang);
  if (p.lang === p.primaryLang) permanentRedirect(`/employee/${p.username}`);   // one address per language: the main language lives at the base address
}

export async function generateMetadata({ params }: Props) { const { username, lang } = await params; await guard(username, lang); return portfolioMetadata(username, lang); }
export default async function Page({ params }: Props) { const { username, lang } = await params; await guard(username, lang); return <PortfolioPage username={username} lang={lang} origin={await originOf()} />; }
