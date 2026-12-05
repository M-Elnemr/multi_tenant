import Link from "next/link";
import type { LnTemplate } from "../types";
import type { LnCtx } from "../shared/ctx";
import { AtBookClient, AtTrackClient } from "./booking-ui";
import { AtAbout, AtAreaDetail, AtAreas, AtContact, AtFaq, AtHome, AtReviews, AtServices, AtTeam } from "./pages";
import { AtShell } from "./shell";
import { AtWords } from "./parts";

function Head({ ctx, title, sub }: { ctx: LnCtx; title: string; sub?: string }) {
  return <section className="at-ph"><div className="at-wrap"><nav className="at-crumb" aria-label="breadcrumb"><Link href="/">{ctx.t("lnx.home")}</Link><span aria-hidden="true">/</span><span aria-current="page">{title}</span></nav><h1><AtWords text={title} /></h1>{sub && <p className="at-ent" style={{ "--d": "500ms" } as React.CSSProperties}>{sub}</p>}</div></section>;
}

/** ELMUSTASHAR — ATELIER: light architectural-editorial design. Own shell and pages for every public route; only data and booking logic are shared. */
export const lnAtelier: LnTemplate = {
  Shell: AtShell, Home: AtHome, About: AtAbout, Team: AtTeam, Areas: AtAreas, AreaDetail: AtAreaDetail, Services: AtServices, Contact: AtContact, Faq: AtFaq, Reviews: AtReviews,
  Book: ({ ctx }) => (
    <>
      <Head ctx={ctx} title={ctx.t("lws.bookTitle", { name: ctx.name })} sub={ctx.t("lws.bookSub")} />
      <section className="at-sec at-tight"><div className="at-wrap"><AtBookClient services={ctx.p.services} areas={ctx.p.practiceAreas} phone={ctx.p.phone} open={ctx.book} /></div></section>
    </>
  ),
  Track: ({ ctx }) => (<><Head ctx={ctx} title={ctx.t("lws.trackTitle")} /><section className="at-sec at-tight"><AtTrackClient /></section></>),
};
