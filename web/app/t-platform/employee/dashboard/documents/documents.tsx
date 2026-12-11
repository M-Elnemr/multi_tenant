"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { rapi } from "@/lib/resume/client";
import { useTr } from "@/lib/resume/use-tr";
import type { CvRow, FileRow, Letter } from "@/lib/resume/types";
import { Btn, errorText, fmtDate, formatBytes, SelectField, Spinner, TextField, useToast } from "@/components/resume/ui";
import { uploadFile } from "@/components/resume/content";

export function DocumentsPage() {
  const { tr, locale } = useTr();
  const toast = useToast();
  const [tab, setTab] = useState<"cvs" | "letters" | "files">("cvs");
  const [cvs, setCvs] = useState<CvRow[] | null>(null);
  const [letters, setLetters] = useState<Letter[] | null>(null);
  const [files, setFiles] = useState<FileRow[] | null>(null);
  const [usage, setUsage] = useState<{ bytes: number; maxBytes: number } | null>(null);
  const [kind, setKind] = useState("DOCUMENT");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [older, setOlder] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const replaceFor = useRef<FileRow | null>(null);
  const loadFiles = () => rapi<{ files: FileRow[]; usage: { bytes: number; maxBytes: number } }>("me/files").then((r) => { setFiles(r.files); setUsage(r.usage); }).catch((e) => toast(errorText(tr, e), true));
  useEffect(() => { rapi<CvRow[]>("me/cvs").then(setCvs); rapi<Letter[]>("me/letters").then(setLetters); loadFiles(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const onFile = async (f?: File) => {
    if (!f) return;
    setBusy(true);
    try {
      const r = replaceFor.current;
      await uploadFile(r ? r.kind : kind, f, { title: r ? r.title : title, ...(r ? { replaces: r.id } : {}) });
      setTitle(""); replaceFor.current = null; await loadFiles(); toast(tr("c.saved"));
    } catch (e) { toast(errorText(tr, e), true); }
    setBusy(false); if (input.current) input.current.value = "";
  };
  const del = async (id: string) => { if (!confirm(tr("doc.confirmDelete"))) return; try { await rapi(`me/files/${id}`, { method: "DELETE" }); loadFiles(); } catch (e) { toast(errorText(tr, e), true); } };
  const visible = (files ?? []).filter((f) => older || !f.superseded);
  return (
    <div className="rs-stack" style={{ gap: "1.25rem" }}>
      <header><h1 className="rs-h1">{tr("doc.title")}</h1><p className="rs-sub">{tr("doc.sub")}</p></header>
      <div className="rs-tabs" role="tablist">{(["cvs", "letters", "files"] as const).map((k) => <button key={k} role="tab" aria-selected={tab === k} className="rs-tab" onClick={() => setTab(k)}>{tr(`doc.${k}`)}</button>)}</div>
      {tab === "cvs" && (!cvs ? <Spinner /> : cvs.length === 0 ? <div className="rs-empty"><b>{tr("cv.empty")}</b><Link className="rs-btn rs-btn-primary" href="/employee/dashboard/cvs?new=1">{tr("cv.new")}</Link></div> :
        <div className="rs-list">{cvs.map((c) => <div key={c.id} className="rs-item"><div className="rs-item-main"><div className="rs-item-title">{c.name}</div><div className="rs-item-sub">{tr(`tpl.${c.template}`)} · {tr(`c.lang.${c.lang}`)} · {fmtDate(c.updatedAt, locale)}</div></div><Link className="rs-btn rs-btn-sm" href={`/employee/dashboard/cvs/${c.id}`}>{tr("c.open")}</Link><a className="rs-btn rs-btn-sm rs-btn-primary" href={`/api/resume/me/cvs/${c.id}/pdf`} download>{tr("c.download")}</a></div>)}</div>)}
      {tab === "letters" && (!letters ? <Spinner /> : letters.length === 0 ? <div className="rs-empty"><b>{tr("let.empty")}</b><Link className="rs-btn rs-btn-primary" href="/employee/dashboard/letters?new=1">{tr("let.new")}</Link></div> :
        <div className="rs-list">{letters.map((c) => <div key={c.id} className="rs-item"><div className="rs-item-main"><div className="rs-item-title">{c.name}</div><div className="rs-item-sub">{[c.company, c.jobTitle].filter(Boolean).join(" · ")} · {fmtDate(c.updatedAt, locale)}</div></div><Link className="rs-btn rs-btn-sm" href={`/employee/dashboard/letters/${c.id}`}>{tr("c.open")}</Link><a className="rs-btn rs-btn-sm rs-btn-primary" href={`/api/resume/me/letters/${c.id}/pdf`} download>{tr("c.download")}</a></div>)}</div>)}
      {tab === "files" && (
        <div className="rs-stack">
          <section className="rs-card rs-stack">
            <h2 className="rs-h2" style={{ margin: 0 }}>{tr("doc.upload")}</h2>
            <div className="rs-grid2"><SelectField label={tr("doc.kind")} value={kind} onChange={setKind} options={["DOCUMENT", "CERTIFICATE"].map((k) => ({ value: k, label: tr(`doc.kind.${k}`) }))} /><TextField label={tr("doc.fileTitle")} value={title} onChange={setTitle} optional max={200} /></div>
            <input ref={input} type="file" hidden accept="application/pdf,image/png,image/jpeg" onChange={(e) => onFile(e.target.files?.[0])} />
            <div className="rs-row"><Btn variant="primary" busy={busy} onClick={() => { replaceFor.current = null; input.current?.click(); }}>{tr("c.upload")}</Btn><span className="rs-hint" style={{ margin: 0 }}>{tr("doc.allowed")} · {tr("doc.private")}</span></div>
            {usage && <p className="rs-hint">{tr("doc.usage", { used: formatBytes(usage.bytes), max: formatBytes(usage.maxBytes) })}</p>}
          </section>
          {files && files.some((f) => f.superseded) && <label className="rs-check"><input type="checkbox" checked={older} onChange={(e) => setOlder(e.target.checked)} /> {tr("doc.older")}</label>}
          {!files ? <Spinner /> : visible.length === 0 ? <div className="rs-empty"><b>{tr("doc.noFiles")}</b></div> : (
            <div className="rs-list">{visible.map((f) => (
              <div key={f.id} className="rs-item" style={{ opacity: f.superseded ? .65 : 1 }}>
                <div className="rs-item-main"><div className="rs-item-title">{f.title || f.originalName}</div><div className="rs-item-sub">{tr(`doc.kind.${f.kind}`)} · {formatBytes(f.sizeBytes)} · {tr("doc.version", { n: f.version })} · {fmtDate(f.createdAt, locale)}</div></div>
                <a className="rs-btn rs-btn-sm" href={`/api/resume/me/files/${f.id}/content`} target="_blank" rel="noreferrer">{tr("c.view")}</a>
                {!f.superseded && <Btn size="sm" variant="quiet" onClick={() => { replaceFor.current = f; input.current?.click(); }}>{tr("doc.replaceWith")}</Btn>}
                <Btn size="sm" variant="quiet" aria-label={tr("c.delete")} onClick={() => del(f.id)}>✕</Btn>
              </div>))}</div>
          )}
        </div>
      )}
    </div>
  );
}
