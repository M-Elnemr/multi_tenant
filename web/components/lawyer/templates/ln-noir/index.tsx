import Link from "next/link";
import type { LnTemplate } from "../types";
import type { LnCtx } from "../shared/ctx";
import { NxBookClient, NxTrackClient } from "./booking-ui";
import { NxAbout, NxAreaDetail, NxAreas, NxContact, NxFaq, NxHome, NxReviews, NxServices, NxTeam } from "./pages";
import { NxShell } from "./shell";
import { NxWords } from "./parts";

function Head({ ctx, title, sub }: { ctx: LnCtx; title: string; sub?: string }) {
  return <section className="nx-ph"><div className="nx-wrap"><nav className="nx-crumb" aria-label="breadcrumb"><Link href="/">{ctx.t("lnx.home")}</Link><span aria-hidden="true">/</span><span aria-current="page">{title}</span></nav><h1><NxWords text={title} grad={1} /></h1>{sub && <p className="nx-ent" style={{ "--d": "420ms" } as React.CSSProperties}>{sub}</p>}<i className="nx-rule" aria-hidden="true" /></div></section>;
}

/** ELMUSTASHAR — NOIR: cinematic dark design with editorial storytelling. Own shell and pages for every public route; only data and booking logic are shared. */
export const lnNoir: LnTemplate = {
  Shell: NxShell, Home: NxHome, About: NxAbout, Team: NxTeam, Areas: NxAreas, AreaDetail: NxAreaDetail, Services: NxServices, Contact: NxContact, Faq: NxFaq, Reviews: NxReviews,
  Book: ({ ctx }) => (
    <>
      <Head ctx={ctx} title={ctx.t("lws.bookTitle", { name: ctx.name })} sub={ctx.t("lws.bookSub")} />
      <section className="nx-sec nx-tight"><div className="nx-wrap"><NxBookClient services={ctx.p.services} areas={ctx.p.practiceAreas} phone={ctx.p.phone} open={ctx.book} /></div></section>
    </>
  ),
  Track: ({ ctx }) => (<><Head ctx={ctx} title={ctx.t("lws.trackTitle")} /><section className="nx-sec nx-tight"><NxTrackClient /></section></>),
};
