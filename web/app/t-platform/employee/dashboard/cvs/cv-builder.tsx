"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { rapi } from "@/lib/resume/client";
import { useTr } from "@/lib/resume/use-tr";
import type { AtsReport, Cv, CvOverrides, Lang, Row, Settings } from "@/lib/resume/types";
import { AreaField, Btn, Chips, errorText, Icon, LinesField, Modal, SelectField, Spinner, Switch, TextField, useToast, useUnsavedGuard } from "@/components/resume/ui";
import { AtsPanel, AtsReportView } from "@/components/resume/ats";
import { TemplatePicker } from "./cv-list";

type Master = { experience: Row[]; education: Row[]; skills: Row[]; certificates: Row[]; projects: Row[]; languages: Row[]; extras: Row[] };
type Draft = { name: string; lang: Lang; template: string; accent: string | null; sections: { key: string; visible: boolean }[]; overrides: CvOverrides };
const ACCENTS = ["", "#0f766e", "#0369a1", "#4338ca", "#7c3aed", "#be185d", "#b45309", "#1b2438"];
const str = (v: unknown) => (v == null ? "" : String(v));
const arr = (v: unknown) => (Array.isArray(v) ? (v as string[]) : []);

function usePreview(id: string, version: number, page: number) {
  const [s, setS] = useState<{ url: string | null; pages: number; busy: boolean; error: boolean }>({ url: null, pages: 1, busy: true, error: false });
  useEffect(() => {
    let live = true; let obj = "";
    setS((x) => ({ ...x, busy: true, error: false }));
    fetch(`/api/resume/me/cvs/${id}/preview?page=${page}&dpi=110&_=${version}`).then(async (r) => {
      if (!r.ok) throw new Error("x");
      const pages = Number(r.headers.get("x-pages") || 1);
      obj = URL.createObjectURL(await r.blob());
      if (live) setS({ url: obj, pages, busy: false, error: false }); else URL.revokeObjectURL(obj);
    }).catch(() => { if (live) setS((x) => ({ ...x, busy: false, error: true })); });
    return () => { live = false; if (obj) setTimeout(() => URL.revokeObjectURL(obj), 2000); };
  }, [id, version, page]);
  return s;
}

export function CvBuilder({ id }: { id: string }) {
  const { tr } = useTr();
  const toast = useToast();
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const base = useRef("");
  const [master, setMaster] = useState<Master | null>(null);
  const [tab, setTab] = useState<"build" | "design" | "ats">("build");
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const [page, setPage] = useState(1);
  const [dl, setDl] = useState<null | { report: AtsReport | null; busy: boolean }>(null);

  const applyCv = (cv: Cv) => { const d: Draft = { name: cv.name, lang: cv.lang, template: cv.template, accent: cv.accent, sections: cv.sections, overrides: cv.overrides ?? {} }; setDraft(d); base.current = JSON.stringify(d); };
  useEffect(() => {
    Promise.all([rapi<Cv>(`me/cvs/${id}`), rapi<Settings>("me/profile")]).then(([cv, s]) => { applyCv(cv); setSettings(s); }).catch((e) => { toast(errorText(tr, e), true); router.push("/employee/dashboard/cvs"); });
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const lang = draft?.lang;
  useEffect(() => { if (lang) rapi<Master>(`me/all?lang=${lang}`).then(setMaster).catch(() => {}); }, [lang, version]);
  const preview = usePreview(id, version, page);
  useEffect(() => { if (page > preview.pages) setPage(1); }, [preview.pages, page]);

  const dirty = !!draft && JSON.stringify(draft) !== base.current;
  useUnsavedGuard(dirty);
  if (!draft || !master || !settings) return <p><Spinner /> {tr("c.loading")}</p>;
  const ov = draft.overrides;
  const setOv = (patch: Partial<CvOverrides>) => setDraft({ ...draft, overrides: { ...ov, ...patch } });
  const save = async (): Promise<boolean> => {
    setBusy(true);
    try { const cv = await rapi<Cv>(`me/cvs/${id}`, { method: "PUT", body: draft }); applyCv(cv); setVersion((v) => v + 1); toast(tr("cv.saved")); setBusy(false); return true; }
    catch (e) { toast(errorText(tr, e), true); setBusy(false); return false; }
  };
  const changeLang = (l: Lang) => { setDraft({ ...draft, lang: l, overrides: { ...ov, hidden: {}, edits: {} } }); };
  const moveSec = (i: number, d: number) => { const s = [...draft.sections]; const [x] = s.splice(i, 1); s.splice(i + d, 0, x); setDraft({ ...draft, sections: s }); };
  const hiddenOf = (sec: string) => ov.hidden?.[sec] ?? [];
  const toggleEntry = (sec: string, rid: string, show: boolean) => { const cur = hiddenOf(sec); setOv({ hidden: { ...(ov.hidden ?? {}), [sec]: show ? cur.filter((x) => x !== rid) : [...cur, rid] } }); };
  const editOf = (sec: string, rid: string) => ov.edits?.[sec]?.[rid] ?? {};
  const setEdit = (sec: string, rid: string, field: string, value: unknown | undefined) => {
    const edits = { ...(ov.edits ?? {}) }; const bySec = { ...(edits[sec] ?? {}) }; const one = { ...(bySec[rid] ?? {}) };
    if (value === undefined) delete one[field]; else one[field] = value;
    if (Object.keys(one).length) bySec[rid] = one; else delete bySec[rid];
    edits[sec] = bySec; setOv({ edits });
  };
  const startDownload = async () => {
    if (dirty && !(await save())) return;
    setDl({ report: null, busy: true });
    try { setDl({ report: await rapi<AtsReport>(`me/cvs/${id}/ats`, { body: {} }), busy: false }); } catch (e) { toast(errorText(tr, e), true); setDl(null); }
  };
  const makePublic = async (on: boolean) => { try { setSettings(await rapi<Settings>("me/profile", { method: "PUT", body: { publicCvId: on ? id : null } })); } catch (e) { toast(errorText(tr, e), true); } };

  const entry = (sec: "experience" | "education" | "projects", r: Row) => {
    const shown = !hiddenOf(sec).includes(r.id);
    const e = editOf(sec, r.id);
    const title = sec === "experience" ? str(e.position ?? r.position) : sec === "education" ? str(r.degree || r.institution) : str(e.name ?? r.name);
    const sub = sec === "experience" ? str(e.company ?? r.company) : sec === "education" ? str(r.institution) : str(r.role);
    const defaultBullets = sec === "experience" ? [...arr(r.responsibilities), ...arr(r.achievements), ...(r.results ? [str(r.results)] : [])] : sec === "projects" ? arr(r.achievements) : [];
    return (
      <details key={r.id} className="rs-item" style={{ display: "block", opacity: shown ? 1 : .55 }}>
        <summary style={{ display: "flex", alignItems: "center", gap: ".6rem", cursor: "pointer", listStyle: "none" }}>
          <div className="rs-item-main"><div className="rs-item-title">{title}</div><div className="rs-item-sub">{sub}{Object.keys(e).length > 0 && ` · ${tr("cv.editHere")} ✎`}</div></div>
          <span onClick={(ev) => ev.stopPropagation()}><Switch checked={shown} onChange={(v) => toggleEntry(sec, r.id, v)} label={shown ? tr("cv.show") : tr("cv.hide")} hideLabel /></span>
        </summary>
        <div className="rs-stack" style={{ marginTop: ".9rem" }}>
          {sec === "experience" && <div className="rs-grid2"><TextField label={tr("f.position")} value={str(e.position ?? r.position)} onChange={(v) => setEdit(sec, r.id, "position", v === str(r.position) ? undefined : v)} /><TextField label={tr("f.company")} value={str(e.company ?? r.company)} onChange={(v) => setEdit(sec, r.id, "company", v === str(r.company) ? undefined : v)} /></div>}
          {sec === "projects" && <TextField label={tr("f.name")} value={str(e.name ?? r.name)} onChange={(v) => setEdit(sec, r.id, "name", v === str(r.name) ? undefined : v)} />}
          <AreaField label={tr("f.description")} value={str(e.description ?? r.description)} onChange={(v) => setEdit(sec, r.id, "description", v === str(r.description) ? undefined : v)} rows={3} />
          {sec !== "education" && <LinesField label={tr("f.achievements")} value={(e.bullets as string[] | undefined) ?? defaultBullets} onChange={(v) => setEdit(sec, r.id, "bullets", v.join("\n") === defaultBullets.join("\n") ? undefined : v)} />}
          {sec !== "education" && <Chips label={tr("f.technologies")} value={(e.technologies as string[] | undefined) ?? arr(r.technologies)} onChange={(v) => setEdit(sec, r.id, "technologies", v.join("|") === arr(r.technologies).join("|") ? undefined : v)} />}
          {Object.keys(e).length > 0 && <div><Btn size="sm" variant="quiet" onClick={() => { const edits = { ...(ov.edits ?? {}) }; const bySec = { ...(edits[sec] ?? {}) }; delete bySec[r.id]; edits[sec] = bySec; setOv({ edits }); }}>{tr("cv.resetField")}</Btn></div>}
        </div>
      </details>
    );
  };
  const simple = (sec: "skills" | "certificates" | "languages", rows: Row[]) => rows.map((r) => {
    const shown = !hiddenOf(sec).includes(r.id);
    return <div key={r.id} className="rs-sec-row" style={{ opacity: shown ? 1 : .55 }}><span>{str(r.name)}</span><Switch checked={shown} onChange={(v) => toggleEntry(sec, r.id, v)} label={str(r.name)} hideLabel /></div>;
  });
  const extras = master.extras.filter((r) => r.kind !== "testimonial");
  const isPublic = settings.publicCvId === id;

  return (
    <div className="rs-stack" style={{ gap: "1rem" }}>
      <header className="rs-spread">
        <div className="rs-row"><Link href="/employee/dashboard/cvs" className="rs-btn rs-btn-quiet rs-btn-sm">← {tr("nav.cvs")}</Link><h1 className="rs-h1" style={{ fontSize: "1.5rem" }}>{draft.name || "—"}</h1></div>
        <div className="rs-row">
          <Btn variant="primary" busy={busy} disabled={!dirty} onClick={save}>{dirty ? tr("cv.save") : tr("c.saved")}</Btn>
          <Btn variant="ember" onClick={startDownload}>{tr("cv.download")}</Btn>
        </div>
      </header>
      <div className="rs-split">
        <div className="rs-stack">
          <div className="rs-tabs" role="tablist">{(["build", "design", "ats"] as const).map((k) => <button key={k} role="tab" aria-selected={tab === k} className="rs-tab" onClick={() => setTab(k)}>{tr(`cv.${k}`)}</button>)}</div>
          {tab === "build" && (
            <div className="rs-stack">
              <p className="rs-hint" style={{ margin: 0 }}>{tr("cv.overrideNote")}</p>
              <TextField label={tr("cv.name")} value={draft.name} onChange={(v) => setDraft({ ...draft, name: v })} max={120} />
              <TextField label={tr("cv.headlineOv")} value={ov.headline ?? ""} onChange={(v) => setOv({ headline: v || undefined })} optional hint={tr("cv.resetField")} max={160} />
              <AreaField label={tr("cv.summaryOv")} value={ov.summary ?? ""} onChange={(v) => setOv({ summary: v || undefined })} rows={5} optional max={4000} />
              <section className="rs-stack" style={{ gap: ".5rem" }}>
                <h3 className="rs-h2" style={{ margin: 0 }}>{tr("cv.contact")}</h3>
                {(["email", "phone", "location", "links"] as const).map((k) => <Switch key={k} checked={ov.contact?.[k] !== false} onChange={(v) => setOv({ contact: { ...(ov.contact ?? {}), [k]: v } })} label={tr(k === "location" ? "cv.locationL" : k === "links" ? "cv.linksL" : `cv.${k}`)} />)}
              </section>
              {master.experience.length > 0 && <section className="rs-stack" style={{ gap: ".5rem" }}><h3 className="rs-h2" style={{ margin: 0 }}>{tr("sec.experience")}</h3>{master.experience.map((r) => entry("experience", r))}</section>}
              {master.projects.length > 0 && <section className="rs-stack" style={{ gap: ".5rem" }}><h3 className="rs-h2" style={{ margin: 0 }}>{tr("sec.projects")}</h3>{master.projects.map((r) => entry("projects", r))}</section>}
              {master.education.length > 0 && <section className="rs-stack" style={{ gap: ".5rem" }}><h3 className="rs-h2" style={{ margin: 0 }}>{tr("sec.education")}</h3>{master.education.map((r) => entry("education", r))}</section>}
              {master.skills.length > 0 && <section className="rs-stack" style={{ gap: ".4rem" }}><h3 className="rs-h2" style={{ margin: 0 }}>{tr("sec.skills")}</h3>{simple("skills", master.skills)}</section>}
              {(ov.extraSkills?.length ?? 0) > 0 && <section className="rs-stack" style={{ gap: ".4rem" }}><h3 className="rs-h2" style={{ margin: 0 }}>{tr("cv.extraSkills")}</h3>{ov.extraSkills!.map((s) => <div key={s.name} className="rs-sec-row"><span>{s.name}</span><Btn size="sm" variant="quiet" onClick={() => setOv({ extraSkills: ov.extraSkills!.filter((x) => x.name !== s.name) })}>{tr("cv.removeExtra")}</Btn></div>)}</section>}
              {master.certificates.length > 0 && <section className="rs-stack" style={{ gap: ".4rem" }}><h3 className="rs-h2" style={{ margin: 0 }}>{tr("sec.certificates")}</h3>{simple("certificates", master.certificates)}</section>}
              {master.languages.length > 0 && <section className="rs-stack" style={{ gap: ".4rem" }}><h3 className="rs-h2" style={{ margin: 0 }}>{tr("sec.languages")}</h3>{simple("languages", master.languages)}</section>}
              {extras.length > 0 && <section className="rs-stack" style={{ gap: ".4rem" }}><h3 className="rs-h2" style={{ margin: 0 }}>{tr("career.extras")}</h3>{extras.map((r) => { const shown = !hiddenOf("extras").includes(r.id); return <div key={r.id} className="rs-sec-row" style={{ opacity: shown ? 1 : .55 }}><span>{str(r.title)}</span><span className="rs-badge">{tr(`kind.${r.kind}`)}</span><Switch checked={shown} onChange={(v) => toggleEntry("extras", r.id, v)} label={str(r.title)} hideLabel /></div>; })}</section>}
            </div>
          )}
          {tab === "design" && (
            <div className="rs-stack">
              <SelectField label={tr("cv.language")} value={draft.lang} onChange={(v) => changeLang(v as Lang)} options={settings.langs.map((l) => ({ value: l, label: tr(`c.lang.${l}`) }))} />
              <div><span className="rs-label">{tr("cv.template")}</span><TemplatePicker value={draft.template} onChange={(v) => setDraft({ ...draft, template: v })} lang={draft.lang} /></div>
              <div>
                <span className="rs-label">{tr("cv.accent")}</span>
                <div className="rs-row" role="radiogroup" aria-label={tr("cv.accent")}>{ACCENTS.map((c) => <button key={c || "auto"} type="button" role="radio" aria-checked={(draft.accent ?? "") === c} title={c || tr("cv.tplAuto")} onClick={() => setDraft({ ...draft, accent: c || null })}
                  style={{ width: "2.1rem", height: "2.1rem", borderRadius: "50%", cursor: "pointer", border: (draft.accent ?? "") === c ? "3px solid var(--rs-ink)" : "2px solid var(--rs-line)", background: c || "conic-gradient(#0f766e, #0369a1, #4338ca, #b45309, #0f766e)" }} />)}</div>
              </div>
              <div><Switch checked={!!ov.photo} onChange={(v) => setOv({ photo: v })} label={tr("cv.photo")} /><p className="rs-hint">{tr("cv.photoNote")}</p></div>
              <section className="rs-stack" style={{ gap: ".4rem" }}>
                <div><h3 className="rs-h2" style={{ margin: 0 }}>{tr("cv.sections")}</h3><p className="rs-hint">{tr("cv.sectionsHint")}</p></div>
                {draft.sections.map((s, i) => (
                  <div key={s.key} className="rs-sec-row" style={{ opacity: s.visible ? 1 : .55 }}>
                    <span>{tr(`sec.${s.key}`)}</span>
                    <Btn variant="quiet" size="sm" aria-label={tr("c.moveUp")} disabled={i === 0} onClick={() => moveSec(i, -1)}>{Icon.up}</Btn>
                    <Btn variant="quiet" size="sm" aria-label={tr("c.moveDown")} disabled={i === draft.sections.length - 1} onClick={() => moveSec(i, 1)}>{Icon.down}</Btn>
                    <Switch checked={s.visible} onChange={(v) => setDraft({ ...draft, sections: draft.sections.map((x, j) => (j === i ? { ...x, visible: v } : x)) })} label={tr(`sec.${s.key}`)} hideLabel />
                  </div>
                ))}
              </section>
              <section className="rs-card rs-card-flat rs-stack" style={{ gap: ".5rem" }}>
                <Switch checked={isPublic} onChange={makePublic} label={tr("cv.setPublic")} />
                <p className="rs-hint">{tr("web.publicCvHint")}</p>
              </section>
            </div>
          )}
          {tab === "ats" && <AtsPanel cvId={id} dirty={dirty} onSkillAdded={() => { rapi<Cv>(`me/cvs/${id}`).then((cv) => { setDraft((d) => (d ? { ...d, overrides: cv.overrides ?? d.overrides } : d)); base.current = JSON.stringify({ ...JSON.parse(base.current), overrides: cv.overrides ?? {} }); setVersion((v) => v + 1); }); }} />}
        </div>
        <div className="rs-sticky">
          <div className="rs-preview" aria-live="polite">
            <div className="rs-spread" style={{ width: "100%" }}>
              <b style={{ fontSize: ".85rem" }}>{tr("cv.preview")}</b>
              <div className="rs-row">
                {dirty && <span className="rs-badge rs-badge-warn">{tr("cv.previewStale")}</span>}
                {preview.pages > 1 && <div className="rs-row" style={{ gap: ".2rem" }}><Btn size="sm" variant="quiet" disabled={page <= 1} onClick={() => setPage(page - 1)}>‹</Btn><span style={{ fontSize: ".8rem" }}>{tr("cv.pageOf", { n: page, total: preview.pages })}</span><Btn size="sm" variant="quiet" disabled={page >= preview.pages} onClick={() => setPage(page + 1)}>›</Btn></div>}
              </div>
            </div>
            {preview.url ? <img src={preview.url} alt={tr("cv.preview")} style={{ opacity: preview.busy ? .5 : 1, transition: "opacity .2s" }} /> : preview.error ? <div className="rs-notice rs-notice-bad">{tr("c.error")} <Btn size="sm" onClick={() => setVersion((v) => v + 1)}>{tr("c.retry")}</Btn></div> : <p><Spinner /> {tr("cv.building")}</p>}
          </div>
        </div>
      </div>
      {dl && (
        <Modal wide title={tr("ats.before")} onClose={() => setDl(null)}
          footer={<><Btn onClick={() => setDl(null)}>{tr("ats.fixFirst")}</Btn><a className="rs-btn rs-btn-ember" href={`/api/resume/me/cvs/${id}/pdf`} download onClick={() => setTimeout(() => setDl(null), 400)}>{dl.report && dl.report.critical.length ? tr("ats.downloadAnyway") : tr("c.download")}</a></>}>
          {dl.busy || !dl.report ? <p><Spinner /> {tr("ats.running")}</p> : <AtsReportView report={dl.report} compact />}
        </Modal>
      )}
    </div>
  );
}
