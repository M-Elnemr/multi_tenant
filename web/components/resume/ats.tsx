"use client";

import { useEffect, useState } from "react";
import { rapi } from "@/lib/resume/client";
import { useTr } from "@/lib/resume/use-tr";
import type { AtsCheck, AtsReport } from "@/lib/resume/types";
import { AreaField, Btn, errorText, fmtDate, Switch, TextField, useToast } from "./ui";

const COLORS = { good: "var(--rs-ok)", needs_work: "var(--rs-warn)", poor: "var(--rs-bad)" };

function Param({ v }: { v: unknown }) { return <>{Array.isArray(v) ? v.join(", ") : String(v)}</>; }

function CheckRow({ c }: { c: AtsCheck }) {
  const { tr } = useTr();
  const fixKey = `chkfix.${c.id}`;
  const vars: Record<string, string> = {};
  for (const [k, v] of Object.entries(c.params)) vars[k] = Array.isArray(v) ? v.join(", ") : String(v);
  const fix = c.status !== "pass" && tr(fixKey) !== fixKey ? tr(fixKey, vars) : null;
  return (
    <div className="rs-check-row">
      <i className={`rs-dot ${c.status === "fail" ? "rs-dot-fail" : c.status === "warn" ? "rs-dot-warn" : ""}`} aria-hidden="true" />
      <div style={{ minWidth: 0 }}>
        <div style={{ fontWeight: 700, fontSize: ".92rem" }}>{tr(`chk.${c.id}`)} <span className="rs-hint" style={{ margin: 0 }}>({c.points}/{c.max})</span></div>
        {fix && <div className="rs-hint" style={{ fontSize: ".85rem", color: "var(--rs-ink2)" }}>{fix}</div>}
        {!fix && c.params.coverage != null && <div className="rs-hint"><Param v={c.params.coverage} />%</div>}
      </div>
    </div>
  );
}

function Block({ title, items, tone }: { title: string; items: AtsCheck[]; tone?: string }) {
  const { tr } = useTr();
  return (
    <section className="rs-stack" style={{ gap: ".5rem" }}>
      <h3 className="rs-h2" style={{ margin: 0 }}>{title} <span className={`rs-badge ${tone ?? ""}`}>{items.length}</span></h3>
      {items.length === 0 ? <p className="rs-hint">{tr("ats.noIssues")}</p> : items.map((c) => <CheckRow key={c.id} c={c} />)}
    </section>
  );
}

/** The ATS report: score, then critical errors, important improvements, optional suggestions and what passed; keywords when a job description was checked. */
export function AtsReportView({ report, onAddSkill, compact }: { report: AtsReport; onAddSkill?: (name: string) => Promise<void>; compact?: boolean }) {
  const { tr } = useTr();
  const [added, setAdded] = useState<string[]>([]);
  const [confirm, setConfirm] = useState<string | null>(null);
  const group = (sev: (c: AtsCheck) => boolean) => report.checks.filter(sev);
  const crit = group((c) => c.status === "fail" && c.severity === "critical");
  const warn = group((c) => c.status !== "pass" && c.severity !== "optional" && !(c.status === "fail" && c.severity === "critical"));
  const opt = group((c) => c.status !== "pass" && c.severity === "optional");
  const ok = group((c) => c.status === "pass");
  const k = report.keywords;
  return (
    <div className="rs-stack" style={{ gap: "1.1rem" }}>
      <div className="rs-score">
        <div className="rs-score-ring" style={{ "--p": report.score, "--c": COLORS[report.level] } as React.CSSProperties} role="img" aria-label={`${tr("ats.score")} ${report.score}`}><b>{report.score}</b></div>
        <div><div className="rs-label" style={{ margin: 0 }}>{tr("ats.score")}</div><div className="rs-display" style={{ fontSize: "1.6rem" }}>{tr(`ats.level.${report.level}`)}</div><div className="rs-hint">{tr("ats.pdfStats", { pages: report.pages })}</div></div>
      </div>
      <div className="rs-notice rs-notice-warn" role="note">{tr("ats.disclaimer")}</div>
      {k && (
        <section className="rs-stack" style={{ gap: ".7rem" }}>
          <h3 className="rs-h2" style={{ margin: 0 }}>{tr("ats.match")} <span className="rs-badge">{k.percent}%</span></h3>
          <div className="rs-bar" aria-hidden="true"><i style={{ width: `${k.percent}%` }} /></div>
          {k.experience.requiredYears != null && <p className="rs-hint" style={{ fontSize: ".88rem" }}>{k.experience.gap ? tr("ats.expReq", { req: k.experience.requiredYears, have: k.experience.cvYears }) : tr("ats.expOk", { req: k.experience.requiredYears, have: k.experience.cvYears })}</p>}
          {k.relevantSkills.length > 0 && <div><b style={{ fontSize: ".85rem" }}>{tr("ats.relevant")}</b><div className="rs-row" style={{ marginTop: ".4rem" }}>{k.relevantSkills.map((s) => <span key={s} className="rs-kw rs-kw-ok">{s}</span>)}</div></div>}
          <div><b style={{ fontSize: ".85rem" }}>{tr("ats.matched")}</b><div className="rs-row" style={{ marginTop: ".4rem" }}>{k.matched.map((m) => <span key={m.keyword} className="rs-kw rs-kw-ok">{m.keyword}</span>)}</div></div>
          <div>
            <b style={{ fontSize: ".85rem" }}>{tr("ats.missing")}</b>
            <p className="rs-hint">{tr("ats.honest")}</p>
            <div className="rs-row" style={{ marginTop: ".4rem" }}>
              {k.missing.map((m) => (
                <span key={m.keyword} className="rs-kw rs-kw-miss">{m.keyword}{m.preferred && <small>({tr("ats.preferred")})</small>}
                  {onAddSkill && (added.includes(m.keyword) ? <small>✓ {tr("ats.addedSkill")}</small> : confirm === m.keyword
                    ? <button type="button" onClick={async () => { await onAddSkill(m.keyword); setAdded((a) => [...a, m.keyword]); setConfirm(null); }}>{tr("ats.haveSkill")} ✓</button>
                    : <button type="button" onClick={() => setConfirm(m.keyword)}>+</button>)}
                </span>
              ))}
            </div>
          </div>
        </section>
      )}
      {!compact && <Block title={tr("ats.critical")} items={crit} tone="rs-badge-bad" />}
      {compact && crit.length > 0 && <Block title={tr("ats.critical")} items={crit} tone="rs-badge-bad" />}
      <Block title={tr("ats.warnings")} items={warn} tone="rs-badge-warn" />
      {!compact && <Block title={tr("ats.suggestions")} items={opt} />}
      {report.missingSections.length > 0 && <p className="rs-hint">{tr("ats.missingSections")}: {report.missingSections.map((s) => tr(`sec.${s}`)).join(", ")}</p>}
      {!compact && <Block title={tr("ats.passed")} items={ok} tone="rs-badge-ok" />}
      <section className="rs-stack" style={{ gap: ".5rem" }}>
        <h3 className="rs-h2" style={{ margin: 0 }}>{tr("ats.extraction")}</h3>
        <div className="rs-grid2" style={{ fontSize: ".88rem" }}>
          <div>{tr("ats.chars")}: <b>{report.extraction.chars}</b></div><div>{tr("ats.coverage")}: <b>{report.extraction.coverage}%</b></div>
          <div>{tr("ats.fonts")}: <b>{report.extraction.fontsEmbedded ? tr("ats.yes") : tr("ats.no")}</b></div><div>{tr("ats.selectable")}: <b>{report.extraction.selectable ? tr("ats.yes") : tr("ats.no")}</b></div>
          <div>{tr("ats.order")}: <b>{report.extraction.readingOrderOk ? tr("ats.yes") : tr("ats.no")}</b></div>
        </div>
        <div className="rs-hint" style={{ margin: 0 }}>{tr("ats.sample")}</div>
        <div className="rs-pre" dir="auto">{report.extraction.sample}</div>
      </section>
    </div>
  );
}

type Job = { id: string; title: string; company: string; preview: string };

/** Runs the check for one CV, optionally against a job description (pasted or saved earlier). */
export function AtsPanel({ cvId, dirty, onSkillAdded }: { cvId: string; dirty: boolean; onSkillAdded: () => void }) {
  const { tr, locale } = useTr();
  const toast = useToast();
  const [jobText, setJobText] = useState("");
  const [jobId, setJobId] = useState<string | null>(null);
  const [save, setSave] = useState(false);
  const [title, setTitle] = useState("");
  const [company, setCompany] = useState("");
  const [jobs, setJobs] = useState<Job[]>([]);
  const [report, setReport] = useState<AtsReport | null>(null);
  const [history, setHistory] = useState<{ id: string; score: number; createdAt: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const loadJobs = () => rapi<Job[]>("me/jobs").then(setJobs).catch(() => {});
  const loadHistory = () => rapi<typeof history>(`me/cvs/${cvId}/ats`).then(setHistory).catch(() => {});
  useEffect(() => { loadJobs(); loadHistory(); }, [cvId]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = async () => {
    setBusy(true);
    try {
      const body = jobId ? { jobId } : jobText.trim() ? { jobText, saveJob: save, jobTitle: title, jobCompany: company } : {};
      setReport(await rapi<AtsReport>(`me/cvs/${cvId}/ats`, { body }));
      loadHistory(); if (save) loadJobs();
    } catch (e) { toast(errorText(tr, e), true); }
    setBusy(false);
  };
  const pickJob = async (id: string) => { const j = await rapi<{ body: string; title: string; company: string }>(`me/jobs/${id}`); setJobId(id); setJobText(j.body); setTitle(j.title); setCompany(j.company); };
  return (
    <div className="rs-stack">
      <p className="rs-sub" style={{ margin: 0 }}>{tr("ats.sub")}</p>
      {dirty && <div className="rs-notice rs-notice-warn">{tr("cv.previewStale")}</div>}
      <section className="rs-stack" style={{ gap: ".6rem" }}>
        <h3 className="rs-h2" style={{ margin: 0 }}>{tr("ats.job")}</h3>
        <AreaField label={tr("ats.jobHint")} value={jobText} onChange={(v) => { setJobText(v); setJobId(null); }} rows={6} max={20000} hint={undefined} />
        {jobs.length > 0 && <div><span className="rs-label">{tr("ats.savedJobs")}</span><div className="rs-row">{jobs.map((j) => <button key={j.id} className="rs-kw" onClick={() => pickJob(j.id)} type="button">{j.title || j.company || j.preview.slice(0, 24)}</button>)}</div></div>}
        {jobText.trim() && !jobId && (
          <div className="rs-stack" style={{ gap: ".6rem" }}>
            <Switch checked={save} onChange={setSave} label={tr("ats.saveJob")} />
            {save && <div className="rs-grid2"><TextField label={tr("ats.jobTitle")} value={title} onChange={setTitle} optional /><TextField label={tr("ats.jobCompany")} value={company} onChange={setCompany} optional /></div>}
          </div>
        )}
      </section>
      <div><Btn variant="primary" busy={busy} onClick={run}>{busy ? tr("ats.running") : tr("ats.run")}</Btn></div>
      {report && <AtsReportView report={report} onAddSkill={async (name) => { await rapi(`me/cvs/${cvId}/skills`, { body: { name, confirm: true } }); onSkillAdded(); }} />}
      {history.length > 0 && <section><h3 className="rs-h2">{tr("ats.history")}</h3><div className="rs-list">{history.slice(0, 5).map((h) => <button key={h.id} type="button" className="rs-item" style={{ cursor: "pointer", font: "inherit" }} onClick={() => rapi<AtsReport>(`me/cvs/${cvId}/ats/${h.id}`).then(setReport)}><div className="rs-item-main"><div className="rs-item-title">{h.score}/100</div><div className="rs-item-sub">{fmtDate(h.createdAt, locale)}</div></div></button>)}</div></section>}
    </div>
  );
}
