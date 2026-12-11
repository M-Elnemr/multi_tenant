"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { rapi } from "@/lib/resume/client";
import { useTr } from "@/lib/resume/use-tr";
import type { ProjectRow } from "@/lib/resume/types";
import { AreaField, Btn, Chips, errorText, fieldErrors, Icon, LinesField, Modal, Spinner, Switch, TextField, useToast } from "@/components/resume/ui";
import { LangBar, useContentLang } from "@/components/resume/content";

const month = (v: unknown) => (typeof v === "string" && v.length >= 7 ? v.slice(0, 7) : "");
const EMPTY = { name: "", description: "", role: "", client: "", demoUrl: "", repoUrl: "", technologies: [] as string[], achievements: [] as string[], featured: false, startDate: "", endDate: "" };

export function ProjectsPage() {
  const { tr } = useTr();
  const toast = useToast();
  const cl = useContentLang();
  const params = useSearchParams();
  const [rows, setRows] = useState<ProjectRow[] | null>(null);
  const [edit, setEdit] = useState<{ id: string | null; v: typeof EMPTY; images: ProjectRow["images"] } | null>(null);
  const [fe, setFe] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const opened = useRef(false);

  const load = () => rapi<ProjectRow[]>(`me/sections/projects?lang=${cl.lang}`).then(setRows).catch((e) => toast(errorText(tr, e), true));
  useEffect(() => { if (cl.settings) { setRows(null); load(); } }, [cl.lang, cl.settings?.langs.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (cl.settings && !opened.current && params.get("new")) { opened.current = true; setEdit({ id: null, v: { ...EMPTY }, images: [] }); } }, [cl.settings, params]);

  if (!cl.settings || !rows) return <p><Spinner /> {tr("c.loading")}</p>;
  const open = (r: ProjectRow) => { setFe({}); setEdit({ id: r.id, v: { name: r.name, description: r.description, role: r.role, client: r.client, demoUrl: r.demoUrl, repoUrl: r.repoUrl, technologies: r.technologies, achievements: r.achievements, featured: r.featured, startDate: month(r.startDate), endDate: month(r.endDate) }, images: r.images }); };
  const set = <K extends keyof typeof EMPTY>(k: K, v: (typeof EMPTY)[K]) => setEdit((x) => (x ? { ...x, v: { ...x.v, [k]: v } } : x));
  const save = async () => {
    if (!edit) return;
    setBusy(true); setFe({});
    try {
      const body = { ...edit.v, lang: cl.lang };
      const saved = edit.id ? await rapi<ProjectRow>(`me/sections/projects/${edit.id}`, { method: "PUT", body }) : await rapi<ProjectRow>("me/sections/projects", { body });
      toast(tr("c.saved"));
      setEdit({ ...edit, id: saved.id, images: saved.images });   // stay open so pictures can be added right away
      await load();
    } catch (e) { setFe(fieldErrors(tr, e)); if (!Object.keys(fieldErrors(tr, e)).length) toast(errorText(tr, e), true); }
    setBusy(false);
  };
  const remove = async (id: string) => { if (!confirm(tr("c.confirmDelete"))) return; try { await rapi(`me/sections/projects/${id}`, { method: "DELETE" }); await load(); } catch (e) { toast(errorText(tr, e), true); } };
  const move = async (i: number, d: number) => {
    const next = [...rows]; const [x] = next.splice(i, 1); next.splice(i + d, 0, x); setRows(next);
    try { await rapi("me/sections/projects/reorder", { body: { ids: next.map((r) => r.id) } }); } catch (e) { toast(errorText(tr, e), true); load(); }
  };
  const addImages = async (files: FileList | null) => {
    if (!files || !edit?.id) return;
    for (const f of Array.from(files)) {
      const form = new FormData(); form.append("file", f);
      try { const p = await rapi<ProjectRow>(`me/projects/${edit.id}/images`, { form }); setEdit((x) => (x ? { ...x, images: p.images } : x)); } catch (e) { toast(errorText(tr, e), true); break; }
    }
    load();
  };
  const imgOp = async (fn: () => Promise<ProjectRow>) => { try { const p = await fn(); setEdit((x) => (x ? { ...x, images: p.images } : x)); load(); } catch (e) { toast(errorText(tr, e), true); } };

  return (
    <div className="rs-stack" style={{ gap: "1.25rem" }}>
      <header className="rs-spread"><div><h1 className="rs-h1">{tr("proj.title")}</h1><p className="rs-sub">{tr("proj.sub")}</p></div><Btn variant="primary" onClick={() => { setFe({}); setEdit({ id: null, v: { ...EMPTY }, images: [] }); }}>+ {tr("proj.add")}</Btn></header>
      <LangBar settings={cl.settings} lang={cl.lang} setLang={cl.setLang} enable={cl.enable} />
      {rows.length === 0 ? <div className="rs-empty"><b>{tr("career.empty")}</b></div> : (
        <div className="rs-list">
          {rows.map((r, i) => (
            <div key={r.id} className="rs-item">
              {r.images[0] ? <img src={`/api/resume/me/files/${r.images[0].id}/content?v=thumb`} alt="" style={{ width: "4.5rem", height: "3.4rem", objectFit: "cover", borderRadius: 8, flex: "none" }} /> : <div style={{ width: "4.5rem", height: "3.4rem", borderRadius: 8, background: "var(--rs-soft)", flex: "none" }} aria-hidden="true" />}
              <div className="rs-item-main"><div className="rs-item-title">{r.name} {r.featured && <span className="rs-badge" style={{ marginInlineStart: ".4rem" }}>★</span>}</div><div className="rs-item-sub">{[r.role, r.client, r.technologies.slice(0, 3).join(", ")].filter(Boolean).join(" · ")}</div></div>
              <Btn variant="quiet" size="sm" aria-label={tr("c.moveUp")} disabled={i === 0} onClick={() => move(i, -1)}>{Icon.up}</Btn>
              <Btn variant="quiet" size="sm" aria-label={tr("c.moveDown")} disabled={i === rows.length - 1} onClick={() => move(i, 1)}>{Icon.down}</Btn>
              <Btn size="sm" onClick={() => open(r)}>{tr("c.edit")}</Btn>
              <Btn size="sm" variant="quiet" aria-label={tr("c.delete")} onClick={() => remove(r.id)}>✕</Btn>
            </div>
          ))}
        </div>
      )}
      {edit && (
        <Modal wide title={edit.id ? tr("c.edit") : tr("proj.add")} onClose={() => setEdit(null)} footer={<><Btn onClick={() => setEdit(null)}>{tr("c.close")}</Btn><Btn variant="primary" busy={busy} onClick={save}>{tr("c.save")}</Btn></>}>
          <div className="rs-stack">
            <div className="rs-grid2">
              <TextField label={tr("f.name")} value={edit.v.name} onChange={(v) => set("name", v)} error={fe.name} />
              <TextField label={tr("f.role")} value={edit.v.role} onChange={(v) => set("role", v)} optional error={fe.role} />
              <TextField label={tr("f.client")} value={edit.v.client} onChange={(v) => set("client", v)} optional error={fe.client} />
              <div style={{ paddingTop: "1.6rem" }}><Switch checked={edit.v.featured} onChange={(v) => set("featured", v)} label={tr("f.featured")} /></div>
              <TextField label={tr("f.startDate")} value={edit.v.startDate} onChange={(v) => set("startDate", v)} type="month" optional dir="ltr" error={fe.startDate} />
              <TextField label={tr("f.endDate")} value={edit.v.endDate} onChange={(v) => set("endDate", v)} type="month" optional dir="ltr" error={fe.endDate} />
              <TextField label={tr("f.demoUrl")} value={edit.v.demoUrl} onChange={(v) => set("demoUrl", v)} optional dir="ltr" placeholder="https://" error={fe.demoUrl} />
              <TextField label={tr("f.repoUrl")} value={edit.v.repoUrl} onChange={(v) => set("repoUrl", v)} optional dir="ltr" placeholder="https://" error={fe.repoUrl} />
            </div>
            <AreaField label={tr("f.description")} value={edit.v.description} onChange={(v) => set("description", v)} rows={5} optional error={fe.description} />
            <Chips label={tr("f.technologies")} value={edit.v.technologies} onChange={(v) => set("technologies", v)} />
            <LinesField label={tr("f.achievements")} value={edit.v.achievements} onChange={(v) => set("achievements", v)} />
            <section>
              <h4 className="rs-h2">{tr("proj.images")}</h4>
              {!edit.id ? <p className="rs-hint">{tr("proj.saveFirst")}</p> : (
                <>
                  <div className="rs-thumbs">
                    {edit.images.map((im, i) => (
                      <div key={im.id} className="rs-thumb">
                        <img src={`/api/resume/me/files/${im.id}/content?v=thumb`} alt={im.caption} />
                        <button type="button" aria-label={tr("c.remove")} onClick={() => imgOp(() => rapi<ProjectRow>(`me/projects/${edit.id}/images/${im.id}`, { method: "DELETE" }))}>✕</button>
                        <input className="rs-input" style={{ padding: ".25rem .4rem", fontSize: ".75rem", marginTop: ".25rem" }} defaultValue={im.caption} placeholder={tr("proj.caption")} aria-label={tr("proj.caption")} maxLength={200}
                          onBlur={(e) => { if (e.target.value !== im.caption) imgOp(() => rapi<ProjectRow>(`me/projects/${edit.id}/images/${im.id}`, { method: "PATCH", body: { caption: e.target.value } })); }} />
                        <div className="rs-row" style={{ gap: 0, justifyContent: "center" }}>
                          <Btn size="sm" variant="quiet" aria-label={tr("c.moveUp")} disabled={i === 0} onClick={() => { const ids = edit.images.map((x) => x.id); [ids[i - 1], ids[i]] = [ids[i], ids[i - 1]]; imgOp(() => rapi<ProjectRow>(`me/projects/${edit.id}/images/reorder`, { body: { ids } })); }}>‹</Btn>
                          <Btn size="sm" variant="quiet" aria-label={tr("c.moveDown")} disabled={i === edit.images.length - 1} onClick={() => { const ids = edit.images.map((x) => x.id); [ids[i + 1], ids[i]] = [ids[i], ids[i + 1]]; imgOp(() => rapi<ProjectRow>(`me/projects/${edit.id}/images/reorder`, { body: { ids } })); }}>›</Btn>
                        </div>
                      </div>
                    ))}
                  </div>
                  <label className="rs-btn rs-btn-ghost rs-btn-sm" style={{ cursor: "pointer", marginTop: ".6rem" }}>+ {tr("proj.addImage")}<input type="file" multiple hidden accept="image/png,image/jpeg" onChange={(e) => { addImages(e.target.files); e.target.value = ""; }} /></label>
                  <p className="rs-hint">{tr("proj.imagesHint")}</p>
                </>
              )}
            </section>
          </div>
        </Modal>
      )}
    </div>
  );
}
