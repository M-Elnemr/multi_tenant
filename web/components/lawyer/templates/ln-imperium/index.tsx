import Link from "next/link";
import type { LnTemplate } from "../types";
import type { LnCtx } from "../shared/ctx";
import { ImBookClient, ImTrackClient } from "./booking-ui";
import { ImAbout, ImAreaDetail, ImAreas, ImContact, ImFaq, ImHome, ImReviews, ImServices, ImTeam } from "./pages";
import { ImShell } from "./shell";
import { ImWords } from "./parts";

function Head({ ctx, title, sub }: { ctx: LnCtx; title: string; sub?: string }) {
  return <section className="im-ph"><div className="im-wrap"><nav className="im-crumb" aria-label="breadcrumb"><Link href="/">{ctx.t("lnx.home")}</Link><span aria-hidden="true">/</span><span aria-current="page">{title}</span></nav><h1><ImWords text={title} /></h1>{sub && <p className="im-ent" style={{ "--d": "600ms" } as React.CSSProperties}>{sub}</p>}<i className="im-cornice" aria-hidden="true" /></div></section>;
}

/** ELMUSTASHAR — IMPERIUM: monumental oxblood-and-parchment design (colonnade, inscriptions, plinth). Own shell and pages for every public route; only data and booking logic are shared. */
export const lnImperium: LnTemplate = {
  Shell: ImShell, Home: ImHome, About: ImAbout, Team: ImTeam, Areas: ImAreas, AreaDetail: ImAreaDetail, Services: ImServices, Contact: ImContact, Faq: ImFaq, Reviews: ImReviews,
  Book: ({ ctx }) => (
    <>
      <Head ctx={ctx} title={ctx.t("lws.bookTitle", { name: ctx.name })} sub={ctx.t("lws.bookSub")} />
      <section className="im-sec im-parch im-tight"><div className="im-wrap"><ImBookClient services={ctx.p.services} areas={ctx.p.practiceAreas} phone={ctx.p.phone} open={ctx.book} /></div></section>
    </>
  ),
  Track: ({ ctx }) => (<><Head ctx={ctx} title={ctx.t("lws.trackTitle")} /><section className="im-sec im-parch im-tight"><ImTrackClient /></section></>),
};
