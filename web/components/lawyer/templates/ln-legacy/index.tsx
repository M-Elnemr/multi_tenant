import Link from "next/link";
import type { LnTemplate } from "../types";
import type { LnCtx } from "../shared/ctx";
import { LcBookClient, LcTrackClient } from "./booking-ui";
import { LcAbout, LcAreaDetail, LcAreas, LcContact, LcFaq, LcHome, LcReviews, LcServices, LcTeam } from "./pages";
import { LcShell } from "./shell";

function Head({ ctx, title, sub }: { ctx: LnCtx; title: string; sub?: string }) {
  return <section className="lc-ph"><div className="lc-wrap"><nav className="lc-crumb" aria-label="breadcrumb"><Link href="/">{ctx.t("lnx.home")}</Link><span aria-hidden="true">/</span><span aria-current="page">{title}</span></nav><h1>{title}</h1>{sub && <p>{sub}</p>}</div></section>;
}

/** ELMUSTASHAR — LEGACY: the flagship premium lawyer design. Own shell, own pages for every public route; only data and booking logic are shared. */
export const lnLegacy: LnTemplate = {
  Shell: LcShell, Home: LcHome, About: LcAbout, Team: LcTeam, Areas: LcAreas, AreaDetail: LcAreaDetail, Services: LcServices, Contact: LcContact, Faq: LcFaq, Reviews: LcReviews,
  Book: ({ ctx }) => (
    <>
      <Head ctx={ctx} title={ctx.t("lws.bookTitle", { name: ctx.name })} sub={ctx.t("lws.bookSub")} />
      <section className="lc-sec lc-tight"><div className="lc-wrap"><LcBookClient services={ctx.p.services} areas={ctx.p.practiceAreas} phone={ctx.p.phone} open={ctx.book} /></div></section>
    </>
  ),
  Track: ({ ctx }) => (<><Head ctx={ctx} title={ctx.t("lws.trackTitle")} /><section className="lc-sec lc-tight"><LcTrackClient /></section></>),
};
