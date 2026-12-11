"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { rapi } from "@/lib/resume/client";
import { useTr } from "@/lib/resume/use-tr";
import type { CvRow, Lang, Settings } from "@/lib/resume/types";
import { Btn, errorText, fmtDate, Modal, SelectField, Spinner, TextField, useToast } from "@/components/resume/ui";

export const TEMPLATES = ["executive", "modern", "ats", "technical", "creative"] as const;

export function TemplatePicker({ value, onChange, lang }: { value: string; onChange: (v: string) => void; lang: Lang }) {
  const { tr } = useTr();
  return (
    <div className="rs-tpls" role="group" aria-label={tr("cv.template")}>
      {TEMPLATES.map((t) => (
        <button key={t} type="button" className="rs-tpl" aria-pressed={value === t} onClick={() => onChange(t)}>
          <img src={`/employee/cv-${t}-${lang}.jpg`} alt="" loading="lazy" width={210} height={297} />
          <b>{tr(`tpl.${t}`)}</b><small>{tr(`tpl.${t}.d`)}</small>
        </button>
      ))}
    </div>
  );
}

export function CvList() {
  const { tr, locale } = useTr();
  const toast = useToast();
  const router = useRouter();
  const params = useSearchParams();
  const [rows, setRows] = useState<CvRow[] | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [dlg, setDlg] = useState(false);
  const [f, setF] = useState({ name: "", template: "modern", lang: "ar" as Lang });
  const [busy, setBusy] = useState(false);
  const opened = useRef(false);
  const load = () => rapi<CvRow[]>("me/cvs").then(setRows).catch((e) => toast(errorText(tr, e), true));
  useEffect(() => { load(); rapi<Settings>("me/profile").then((s) => { setSettings(s); setF((x) => ({ ...x, lang: s.primaryLang })); }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (settings && params.get("new") && !opened.current) { opened.current = true; setDlg(true); } }, [settings, params]);
  const create = async () => {
    setBusy(true);
    try { const cv = await rapi<CvRow>("me/cvs", { body: f }); router.push(`/employee/dashboard/cvs/${cv.id}`); } catch (e) { toast(errorText(tr, e), true); setBusy(false); }
  };
  const dup = async (id: string) => { try { await rapi(`me/cvs/${id}/duplicate`, { method: "POST" }); load(); } catch (e) { toast(errorText(tr, e), true); } };
  const del = async (id: string) => { if (!confirm(tr("cv.confirmDelete"))) return; try { await rapi(`me/cvs/${id}`, { method: "DELETE" }); toast(tr("cv.deleted")); load(); } catch (e) { toast(errorText(tr, e), true); } };
  if (!rows || !settings) return <p><Spinner /> {tr("c.loading")}</p>;
  return (
    <div className="rs-stack" style={{ gap: "1.25rem" }}>
      <header className="rs-spread"><div><h1 className="rs-h1">{tr("cv.title")}</h1><p className="rs-sub">{tr("cv.sub")}</p></div><Btn variant="primary" onClick={() => setDlg(true)}>+ {tr("cv.new")}</Btn></header>
      {rows.length === 0 ? <div className="rs-empty"><b>{tr("cv.empty")}</b><Btn variant="ember" onClick={() => setDlg(true)}>{tr("cv.new")}</Btn></div> : (
        <div className="rs-list">
          {rows.map((c) => (
            <div key={c.id} className="rs-item">
              <img src={`/employee/cv-${c.template}-${c.lang}.jpg`} alt="" width={42} height={59} style={{ width: "2.6rem", height: "3.6rem", objectFit: "cover", objectPosition: "top", borderRadius: 4, border: "1px solid var(--rs-line)", flex: "none" }} />
              <Link href={`/employee/dashboard/cvs/${c.id}`} className="rs-item-main" style={{ textDecoration: "none" }}><div className="rs-item-title">{c.name}</div><div className="rs-item-sub">{tr(`tpl.${c.template}`)} · {tr(`c.lang.${c.lang}`)} · {fmtDate(c.updatedAt, locale)}</div></Link>
              <Link className="rs-btn rs-btn-sm" href={`/employee/dashboard/cvs/${c.id}`}>{tr("c.open")}</Link>
              <Btn size="sm" variant="quiet" onClick={() => dup(c.id)}>{tr("c.duplicate")}</Btn>
              <Btn size="sm" variant="quiet" aria-label={tr("c.delete")} onClick={() => del(c.id)}>✕</Btn>
            </div>
          ))}
        </div>
      )}
      {dlg && (
        <Modal wide title={tr("cv.new")} onClose={() => setDlg(false)} footer={<><Btn onClick={() => setDlg(false)}>{tr("c.cancel")}</Btn><Btn variant="primary" busy={busy} onClick={create}>{tr("cv.new")}</Btn></>}>
          <div className="rs-stack">
            <div className="rs-grid2">
              <TextField label={tr("cv.name")} value={f.name} onChange={(v) => setF({ ...f, name: v })} optional max={120} />
              <SelectField label={tr("cv.language")} value={f.lang} onChange={(v) => setF({ ...f, lang: v as Lang })} options={settings.langs.map((l) => ({ value: l, label: tr(`c.lang.${l}`) }))} />
            </div>
            <TemplatePicker value={f.template} onChange={(v) => setF({ ...f, template: v })} lang={f.lang} />
          </div>
        </Modal>
      )}
    </div>
  );
}
