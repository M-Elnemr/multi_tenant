"use client";

import Link from "next/link";
import { useState } from "react";
import { rapi } from "@/lib/resume/client";
import { useTr } from "@/lib/resume/use-tr";
import type { Overview } from "@/lib/resume/types";
import { Btn, errorText, fmtDate, Spinner, useAsync, useToast } from "@/components/resume/ui";
import { useAccount } from "./shell";

const TODO_LINK: Record<string, string> = {
  name: "profile", headline: "profile", summary: "profile", photo: "profile", location: "profile", contact: "profile", links: "profile", experience: "career", education: "career", skills: "career", projects: "projects",
};

export function OverviewPage() {
  const { tr, locale } = useTr();
  const account = useAccount();
  const toast = useToast();
  const { data, loading, reload, error } = useAsync(() => rapi<Overview>("me/overview"), []);
  const [busy, setBusy] = useState(false);
  if (loading && !data) return <p><Spinner /> {tr("c.loading")}</p>;
  if (!data) return <div className="rs-notice rs-notice-bad">{errorText(tr, error)} <Btn size="sm" onClick={reload}>{tr("c.retry")}</Btn></div>;
  const s = data.settings;
  const url = `${typeof window === "undefined" ? "" : window.location.origin}${data.path}`;
  const live = s.published && s.visibility === "PUBLIC";
  const publish = async () => {
    setBusy(true);
    try { await rapi("me/profile/publish", { body: { published: true } }); toast(tr("web.published2")); reload(); } catch (e) { toast(errorText(tr, e), true); }
    setBusy(false);
  };
  const max = Math.max(1, ...data.views.series.map((v) => v.views));
  const todo = data.completion.items.filter((i) => !i.done);
  return (
    <div className="rs-stack" style={{ gap: "1.5rem" }}>
      <header><h1 className="rs-h1">{tr("ov.hello", { name: account.fullName.split(" ")[0] })}</h1><p className="rs-sub">{tr("ov.sub")}</p></header>
      <div className="rs-grid2" style={{ alignItems: "stretch" }}>
        <section className="rs-card">
          <h2 className="rs-h2">{tr("ov.completion")}</h2>
          <div className="rs-row" style={{ gap: "1.5rem", alignItems: "flex-start" }}>
            <div className="rs-ring" style={{ "--p": data.completion.percent } as React.CSSProperties} role="img" aria-label={`${data.completion.percent}%`}><b>{data.completion.percent}%</b></div>
            <div style={{ flex: 1, minWidth: "12rem" }}>
              {todo.length === 0 ? <p className="rs-badge rs-badge-ok">✓ 100%</p> : (
                <>
                  <b style={{ fontSize: ".85rem" }}>{tr("ov.todo")}</b>
                  <ul className="rs-todo">{todo.slice(0, 4).map((i) => <li key={i.key}><Link href={`/employee/dashboard/${TODO_LINK[i.key]}`}><i />{tr(`ck.${i.key}`)}</Link></li>)}</ul>
                </>
              )}
            </div>
          </div>
        </section>
        <section className="rs-card">
          <div className="rs-spread"><h2 className="rs-h2" style={{ margin: 0 }}>{tr("ov.site")}</h2><span className={`rs-badge ${live ? "rs-badge-ok" : "rs-badge-warn"}`}>{live ? tr("ov.published") : s.visibility === "PRIVATE" ? tr("ov.private") : tr("ov.draft")}</span></div>
          <p className="rs-hint" style={{ marginTop: ".9rem" }}>{tr("ov.yourLink")}</p>
          <div className="rs-input" dir="ltr" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", background: "var(--rs-soft)" }}>{url}</div>
          <div className="rs-row" style={{ marginTop: ".9rem" }}>
            {!live && <Btn variant="ember" busy={busy} onClick={publish}>{tr("ov.publishNow")}</Btn>}
            {live && <a className="rs-btn rs-btn-primary" href={data.path} target="_blank" rel="noreferrer">{tr("nav.viewSite")}</a>}
            <Btn onClick={() => { navigator.clipboard?.writeText(url).then(() => toast(tr("c.copied"))); }}>{tr("c.copy")}</Btn>
            <Link className="rs-btn rs-btn-quiet" href="/employee/dashboard/website">{tr("nav.website")}</Link>
          </div>
        </section>
      </div>
      <div className="rs-grid3">
        <Link href="/employee/dashboard/cvs" className="rs-card" style={{ textDecoration: "none" }}><div className="rs-hint" style={{ margin: 0 }}>{tr("ov.cvs")}</div><div className="rs-display" style={{ fontSize: "2.4rem" }}>{data.cvCount}</div></Link>
        <Link href="/employee/dashboard/letters" className="rs-card" style={{ textDecoration: "none" }}><div className="rs-hint" style={{ margin: 0 }}>{tr("ov.letters")}</div><div className="rs-display" style={{ fontSize: "2.4rem" }}>{data.letterCount}</div></Link>
        <section className="rs-card" title={tr("ov.viewsNote")}>
          <div className="rs-hint" style={{ margin: 0 }}>{tr("ov.views")}</div>
          <div className="rs-display" style={{ fontSize: "2.4rem" }}>{data.views.total30}</div>
          <div className="rs-spark" aria-hidden="true">{data.views.series.map((v) => <i key={v.day} style={{ height: `${Math.max(4, (v.views / max) * 100)}%` }} />)}</div>
        </section>
      </div>
      <section className="rs-card">
        <h2 className="rs-h2">{tr("ov.quick")}</h2>
        <div className="rs-row">
          <Link className="rs-btn rs-btn-primary" href="/employee/dashboard/cvs?new=1">{tr("ov.newCv")}</Link>
          <Link className="rs-btn rs-btn-ghost" href="/employee/dashboard/letters?new=1">{tr("ov.newLetter")}</Link>
          <Link className="rs-btn rs-btn-ghost" href="/employee/dashboard/projects?new=1">{tr("ov.addProject")}</Link>
          <Link className="rs-btn rs-btn-ghost" href="/employee/dashboard/profile">{tr("ov.editProfile")}</Link>
        </div>
      </section>
      <div className="rs-grid2">
        <section className="rs-card"><h2 className="rs-h2">{tr("ov.recentCvs")}</h2>
          {data.recentCvs.length === 0 ? <p className="rs-hint">{tr("ov.noCvs")}</p> : <div className="rs-list">{data.recentCvs.map((c) => (
            <Link key={c.id} className="rs-item" href={`/employee/dashboard/cvs/${c.id}`} style={{ textDecoration: "none" }}><div className="rs-item-main"><div className="rs-item-title">{c.name}</div><div className="rs-item-sub">{tr(`tpl.${c.template}`)} · {fmtDate(c.updatedAt, locale)}</div></div></Link>))}</div>}
        </section>
        <section className="rs-card"><h2 className="rs-h2">{tr("ov.recentLetters")}</h2>
          {data.recentLetters.length === 0 ? <p className="rs-hint">{tr("ov.noLetters")}</p> : <div className="rs-list">{data.recentLetters.map((c) => (
            <Link key={c.id} className="rs-item" href={`/employee/dashboard/letters/${c.id}`} style={{ textDecoration: "none" }}><div className="rs-item-main"><div className="rs-item-title">{c.name}</div><div className="rs-item-sub">{fmtDate(c.updatedAt, locale)}</div></div></Link>))}</div>}
        </section>
      </div>
    </div>
  );
}
