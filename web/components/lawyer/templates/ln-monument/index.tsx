import Link from "next/link";
import type { LnTemplate } from "../types";
import type { LnCtx } from "../shared/ctx";
import { MnBookClient, MnTrackClient } from "./booking-ui";
import { MnAbout, MnAreaDetail, MnAreas, MnContact, MnFaq, MnHome, MnReviews, MnServices, MnTeam } from "./pages";
import { MnShell } from "./shell";

function Head({ ctx, title, sub }: { ctx: LnCtx; title: string; sub?: string }) {
  return <section className="mn-ph"><div className="mn-wrap"><nav className="mn-crumb" aria-label="breadcrumb"><Link href="/">{ctx.t("lnx.home")}</Link><span aria-hidden="true">/</span><span aria-current="page">{title}</span></nav><h1 className="mn-ph-h">{title}</h1>{sub && <p className="mn-ph-s">{sub}</p>}<i className="mn-hair" aria-hidden="true" /></div></section>;
}

/** ELMUSTASHAR — MONUMENT: the Scales of Justice as the hero. Own shell and pages for every public route; only data and booking logic are shared. */
export const lnMonument: LnTemplate = {
  Shell: MnShell, Home: MnHome, About: MnAbout, Team: MnTeam, Areas: MnAreas, AreaDetail: MnAreaDetail, Services: MnServices, Contact: MnContact, Faq: MnFaq, Reviews: MnReviews,
  Book: ({ ctx }) => (
    <>
      <Head ctx={ctx} title={ctx.t("lws.bookTitle", { name: ctx.name })} sub={ctx.t("lws.bookSub")} />
      <section className="mn-sec mn-tight"><div className="mn-wrap"><MnBookClient services={ctx.p.services} areas={ctx.p.practiceAreas} phone={ctx.p.phone} open={ctx.book} /></div></section>
    </>
  ),
  Track: ({ ctx }) => (<><Head ctx={ctx} title={ctx.t("lws.trackTitle")} /><section className="mn-sec mn-tight"><MnTrackClient /></section></>),
};
