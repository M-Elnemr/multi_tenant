import { originOf } from "@/lib/resume/public";
import { PortfolioPage, portfolioMetadata } from "../portfolio";

type Props = { params: Promise<{ username: string }> };

export async function generateMetadata({ params }: Props) { return portfolioMetadata((await params).username); }
export default async function Page({ params }: Props) { return <PortfolioPage username={(await params).username} origin={await originOf()} />; }
