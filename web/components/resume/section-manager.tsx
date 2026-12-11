"use client";

import { useEffect, useState } from "react";
import { rapi } from "@/lib/resume/client";
import { useTr } from "@/lib/resume/use-tr";
import type { Lang, Row } from "@/lib/resume/types";
import { AreaField, Btn, Chips, errorText, fieldErrors, Icon, LinesField, Modal, SelectField, Spinner, Switch, TextField, useToast } from "./ui";
import { uploadFile } from "./content";

export type FieldDef = {
  key: string; label: string; type: "text" | "area" | "month" | "bool" | "lines" | "chips" | "select" | "number" | "url" | "file" | "level";
  options?: { value: string; label: string }[]; required?: boolean; wide?: boolean; hint?: string; hideWhen?: (v: Record<string, unknown>) => boolean; dir?: "ltr";
};
export type SectionCfg = {
  section: string; title: (r: Row, tr: (k: string) => string) => string; sub: (r: Row, tr: (k: string, v?: Record<string, string | number>) => string) => string; fields: FieldDef[];
  defaults: Record<string, unknown>; badge?: (r: Row, tr: (k: string) => string) => string | null;
};

const month = (v: unknown) => (typeof v === "string" && v.length >= 7 ? v.slice(0, 7) : "");

export function SectionManager({ cfg, lang }: { cfg: SectionCfg; lang: Lang }) {
  const { tr } = useTr();
  const toast = useToast();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [edit, setEdit] = useState<{ id: string | null; v: Record<string, unknown> } | null>(null);
  const [fe, setFe] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const load = () => rapi<Row[]>(`me/sections/${cfg.section}?lang=${lang}`).then(setRows).catch((e) => toast(errorText(tr, e), true));
  useEffect(() => { setRows(null); load(); }, [cfg.section, lang]); // eslint-disable-line react-hooks/exhaustive-deps

  const open = (r?: Row) => { setFe({}); setEdit(r ? { id: r.id, v: { ...r, startDate: month(r.startDate), endDate: month(r.endDate), issueDate: month(r.issueDate), expiryDate: month(r.expiryDate), eventDate: month(r.eventDate) } } : { id: null, v: { ...cfg.defaults } }); };
  const save = async () => {
    if (!edit) return;
    setBusy(true); setFe({});
    const body: Record<string, unknown> = { lang };
    for (const f of cfg.fields) body[f.key] = edit.v[f.key];
    try {
      if (edit.id) await rapi(`me/sections/${cfg.section}/${edit.id}`, { method: "PUT", body }); else await rapi(`me/sections/${cfg.section}`, { body });
      toast(tr("c.saved")); setEdit(null); await load();
    } catch (e) { setFe(fieldErrors(tr, e)); if (!Object.keys(fieldErrors(tr, e)).length) toast(errorText(tr, e), true); }
    setBusy(false);
  };
  const move = async (i: number, d: number) => {
    if (!rows) return;
    const next = [...rows]; const [x] = next.splice(i, 1); next.splice(i + d, 0, x);
    setRows(next);
    try { await rapi(`me/sections/${cfg.section}/reorder`, { body: { ids: next.map((r) => r.id) } }); } catch (e) { toast(errorText(tr, e), true); load(); }
  };
  const remove = async (id: string) => {
    try { await rapi(`me/sections/${cfg.section}/${id}`, { method: "DELETE" }); setConfirmId(null); toast(tr("c.delete")); await load(); } catch (e) { toast(errorText(tr, e), true); }
  };
  const set = (k: string, v: unknown) => setEdit((x) => (x ? { ...x, v: { ...x.v, [k]: v } } : x));

  if (!rows) return <p><Spinner /> {tr("c.loading")}</p>;
  return (
    <div className="rs-stack">
      <div><Btn variant="primary" onClick={() => open()}>+ {tr("c.add")}</Btn></div>
      {rows.length === 0 ? <div className="rs-empty"><b>{tr("career.empty")}</b></div> : (
        <div className="rs-list">
          {rows.map((r, i) => (
            <div key={r.id} className="rs-item">
              <div className="rs-item-main">
                <div className="rs-item-title">{cfg.title(r, tr)} {cfg.badge?.(r, tr) && <span className="rs-badge" style={{ marginInlineStart: ".4rem" }}>{cfg.badge(r, tr)}</span>}</div>
                <div className="rs-item-sub">{cfg.sub(r, tr)}</div>
              </div>
              <Btn variant="quiet" size="sm" aria-label={tr("c.moveUp")} disabled={i === 0} onClick={() => move(i, -1)}>{Icon.up}</Btn>
              <Btn variant="quiet" size="sm" aria-label={tr("c.moveDown")} disabled={i === rows.length - 1} onClick={() => move(i, 1)}>{Icon.down}</Btn>
              <Btn size="sm" onClick={() => open(r)}>{tr("c.edit")}</Btn>
              {confirmId === r.id ? <Btn size="sm" variant="danger" onClick={() => remove(r.id)}>{tr("c.delete")}</Btn> : <Btn size="sm" variant="quiet" aria-label={tr("c.delete")} onClick={() => setConfirmId(r.id)}>✕</Btn>}
            </div>
          ))}
        </div>
      )}
      {edit && (
        <Modal title={edit.id ? tr("c.edit") : tr("c.add")} onClose={() => setEdit(null)} footer={<><Btn onClick={() => setEdit(null)}>{tr("c.cancel")}</Btn><Btn variant="primary" busy={busy} onClick={save}>{tr("c.save")}</Btn></>}>
          <div className="rs-grid2">
            {cfg.fields.filter((f) => !f.hideWhen?.(edit.v)).map((f) => (
              <div key={f.key} style={f.wide || f.type === "area" || f.type === "lines" || f.type === "chips" ? { gridColumn: "1 / -1" } : undefined}>
                <FieldInput f={f} v={edit.v[f.key]} onChange={(v) => set(f.key, v)} error={fe[f.key]} />
              </div>
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
}

function FieldInput({ f, v, onChange, error }: { f: FieldDef; v: unknown; onChange: (v: unknown) => void; error?: string }) {
  const { tr } = useTr();
  const label = f.label;
  switch (f.type) {
    case "text": case "url": return <TextField label={label} value={String(v ?? "")} onChange={onChange} error={error} hint={f.hint} optional={!f.required} dir={f.type === "url" ? "ltr" : f.dir} placeholder={f.type === "url" ? "https://" : undefined} />;
    case "area": return <AreaField label={label} value={String(v ?? "")} onChange={onChange} error={error} hint={f.hint} optional={!f.required} rows={5} />;
    case "month": return <TextField label={label} value={String(v ?? "")} onChange={onChange} type="month" error={error} optional dir="ltr" />;
    case "number": return <TextField label={label} value={v == null ? "" : String(v)} onChange={(x) => onChange(x === "" ? null : Number(x))} type="number" error={error} optional />;
    case "bool": return <div style={{ paddingTop: "1.6rem" }}><Switch checked={!!v} onChange={onChange} label={label} /></div>;
    case "lines": return <LinesField label={label} value={(v as string[]) ?? []} onChange={onChange} error={error} hint={f.hint} />;
    case "chips": return <Chips label={label} value={(v as string[]) ?? []} onChange={onChange} error={error} />;
    case "select": return <SelectField label={label} value={String(v ?? "")} onChange={onChange} options={f.options ?? []} error={error} />;
    case "level": return <SelectField label={label} value={String(v ?? 3)} onChange={(x) => onChange(Number(x))} options={[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: tr("skill.level", { n }) }))} error={error} />;
    case "file": return <FilePick label={label} fileId={(v as string | null) ?? null} onChange={onChange} error={error} />;
  }
}

function FilePick({ label, fileId, onChange, error }: { label: string; fileId: string | null; onChange: (v: string | null) => void; error?: string }) {
  const { tr } = useTr();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <div>
      <span className="rs-label">{label} <span style={{ fontWeight: 500, color: "var(--rs-mute)" }}>· {tr("c.optional")}</span></span>
      <div className="rs-row">
        <label className="rs-btn rs-btn-ghost rs-btn-sm" style={{ cursor: "pointer" }}>
          {busy ? <span className="rs-spin" /> : fileId ? tr("c.replace") : tr("c.upload")}
          <input type="file" hidden accept="application/pdf,image/png,image/jpeg" onChange={async (e) => {
            const f = e.target.files?.[0]; if (!f) return; setBusy(true);
            try { onChange((await uploadFile("CERTIFICATE", f)).id); } catch (x) { toast(errorText(tr, x), true); }
            setBusy(false); e.target.value = "";
          }} />
        </label>
        {fileId && <><a className="rs-btn rs-btn-quiet rs-btn-sm" href={`/api/resume/me/files/${fileId}/content`} target="_blank" rel="noreferrer">{tr("c.view")}</a><Btn size="sm" variant="quiet" onClick={() => onChange(null)}>{tr("c.remove")}</Btn></>}
      </div>
      <div className="rs-hint">{tr("doc.allowed")}</div>
      {error && <div className="rs-err">{error}</div>}
    </div>
  );
}
