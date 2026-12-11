"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { rapi } from "@/lib/resume/client";
import { useTr } from "@/lib/resume/use-tr";
import type { CvRow, Lang, Letter } from "@/lib/resume/types";
import { AreaField, Btn, errorText, SelectField, Spinner, TextField, useToast, useUnsavedGuard } from "@/components/resume/ui";

const TONES = ["professional", "warm", "confident", "concise", "formal"];
type Warn = { type: string; value: string };

export function LetterEditor({ id }: { id: string }) {
  const { tr } = useTr();
  const toast = useToast();
  const router = useRouter();
  const [l, setL] = useState<Letter | null>(null);
  const base = useRef("");
  const [cvs, setCvs] = useState<CvRow[]>([]);
  const [aiOn, setAiOn] = useState(true);
  const [warnings, setWarnings] = useState<Warn[]>([]);
  const [busy, setBusy] = useState<"" | "save" | "gen">("");
  const [pv, setPv] = useState<{ url: string | null; v: number }>({ url: null, v: 0 });
  const [error, setError] = useState<string | null>(null);

  const apply = (x: Letter) => { setL(x); base.current = JSON.stringify(x); };
  useEffect(() => {
    Promise.all([rapi<Letter>(`me/letters/${id}`), rapi<CvRow[]>("me/cvs"), rapi<{ aiAvailable: boolean }>("config")]).then(([x, c, cfg]) => { apply(x); setCvs(c); setAiOn(cfg.aiAvailable); }).catch((e) => { toast(errorText(tr, e), true); router.push("/employee/dashboard/letters"); });
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = !!l && JSON.stringify(l) !== base.current;
  useUnsavedGuard(dirty);
  useEffect(() => {
    if (!l?.body || dirty) return;
    let live = true; let obj = "";
    fetch(`/api/resume/me/letters/${id}/preview?page=1`).then(async (r) => { if (!r.ok) return; obj = URL.createObjectURL(await r.blob()); if (live) setPv((p) => ({ url: obj, v: p.v })); else URL.revokeObjectURL(obj); }).catch(() => {});
    return () => { live = false; if (obj) setTimeout(() => URL.revokeObjectURL(obj), 2000); };
  }, [id, pv.v, dirty, l?.body === "" ? "" : "x"]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!l) return <p><Spinner /> {tr("c.loading")}</p>;
  const set = <K extends keyof Letter>(k: K, v: Letter[K]) => setL({ ...l, [k]: v });
  const payload = () => ({ name: l.name, company: l.company, jobTitle: l.jobTitle, jobDescription: l.jobDescription, hiringManager: l.hiringManager, companyInfo: l.companyInfo, why: l.why, highlights: l.highlights, tone: l.tone, lang: l.lang, instructions: l.instructions, body: l.body, cvId: l.cvId });
  const save = async () => {
    setBusy("save"); setError(null);
    try { apply(await rapi<Letter>(`me/letters/${id}`, { method: "PUT", body: payload() })); setPv((p) => ({ ...p, v: p.v + 1 })); toast(tr("let.saved")); } catch (e) { toast(errorText(tr, e), true); }
    setBusy("");
  };
  const generate = async () => {
    if (!l.company.trim() && !l.jobTitle.trim()) { setError(tr("let.needCompany")); return; }
    setBusy("gen"); setError(null); setWarnings([]);
    try {
      // the inputs are saved together with the request, so a failed attempt never loses them
      const r = await rapi<{ letter: Letter; warnings: Warn[] }>(`me/letters/${id}/generate`, { body: payload() });
      apply(r.letter); setWarnings(r.warnings); setPv((p) => ({ ...p, v: p.v + 1 }));
    } catch (e) { setError(errorText(tr, e)); try { apply(await rapi<Letter>(`me/letters/${id}`)); } catch { /* keep what is on screen */ } }
    setBusy("");
  };
  const download = async () => { if (dirty) await save(); window.location.assign(`/api/resume/me/letters/${id}/pdf`); };
  const dup = async () => { try { const d = await rapi<Letter>(`me/letters/${id}/duplicate`, { method: "POST" }); router.push(`/employee/dashboard/letters/${d.id}`); } catch (e) { toast(errorText(tr, e), true); } };
  return (
    <div className="rs-stack" style={{ gap: "1rem" }}>
      <header className="rs-spread">
        <div className="rs-row"><Link href="/employee/dashboard/letters" className="rs-btn rs-btn-quiet rs-btn-sm">← {tr("nav.letters")}</Link><h1 className="rs-h1" style={{ fontSize: "1.5rem" }}>{l.name}</h1></div>
        <div className="rs-row"><Btn variant="quiet" onClick={dup}>{tr("c.duplicate")}</Btn><Btn variant="primary" busy={busy === "save"} disabled={!dirty} onClick={save}>{dirty ? tr("let.save") : tr("c.saved")}</Btn><Btn variant="ember" disabled={!l.body.trim()} onClick={download}>{tr("c.download")}</Btn></div>
      </header>
      <div className="rs-split">
        <div className="rs-stack">
          <section className="rs-card rs-stack">
            <TextField label={tr("let.name")} value={l.name} onChange={(v) => set("name", v)} max={160} />
            <div className="rs-grid2"><TextField label={tr("let.company")} value={l.company} onChange={(v) => set("company", v)} max={160} /><TextField label={tr("let.jobTitle")} value={l.jobTitle} onChange={(v) => set("jobTitle", v)} max={160} /></div>
            <AreaField label={tr("let.jobDescription")} hint={tr("let.jobHint")} value={l.jobDescription} onChange={(v) => set("jobDescription", v)} rows={6} max={20000} optional />
            <TextField label={tr("let.hiringManager")} value={l.hiringManager} onChange={(v) => set("hiringManager", v)} optional max={120} />
            <AreaField label={tr("let.companyInfo")} hint={tr("let.companyInfoHint")} value={l.companyInfo} onChange={(v) => set("companyInfo", v)} rows={3} max={2000} optional />
            <AreaField label={tr("let.why")} value={l.why} onChange={(v) => set("why", v)} rows={3} max={2000} optional />
            <AreaField label={tr("let.highlights")} value={l.highlights} onChange={(v) => set("highlights", v)} rows={3} max={2000} optional />
            <div className="rs-grid2">
              <SelectField label={tr("let.tone")} value={l.tone} onChange={(v) => set("tone", v)} options={TONES.map((t) => ({ value: t, label: tr(`let.tone.${t}`) }))} />
              <SelectField label={tr("let.language")} value={l.lang} onChange={(v) => set("lang", v as Lang)} options={[{ value: "en", label: tr("c.lang.en") }, { value: "ar", label: tr("c.lang.ar") }]} />
            </div>
            <SelectField label={tr("let.cv")} value={l.cvId ?? ""} onChange={(v) => set("cvId", v || null)} hint={tr("let.noCv")} options={[{ value: "", label: "—" }, ...cvs.map((c) => ({ value: c.id, label: c.name }))]} />
            <AreaField label={tr("let.instructions")} value={l.instructions} onChange={(v) => set("instructions", v)} rows={2} max={1500} optional />
          </section>
        </div>
        <div className="rs-stack">
          <section className="rs-card rs-stack">
            <div className="rs-spread">
              <h2 className="rs-h2" style={{ margin: 0 }}>{tr("let.body")}</h2>
              {aiOn ? <Btn variant="ember" busy={busy === "gen"} onClick={generate}>{busy === "gen" ? tr("let.generating") : l.body.trim() ? tr("let.regenerate") : tr("let.generate")}</Btn> : null}
            </div>
            {!aiOn && <div className="rs-notice rs-notice-warn">{tr("let.aiOff")}</div>}
            {error && <div className="rs-notice rs-notice-bad" role="alert">{error}</div>}
            {warnings.length > 0 && (
              <div className="rs-notice rs-notice-warn" role="alert"><b>{tr("let.warnings")}</b><ul style={{ margin: ".4rem 0 0", paddingInlineStart: "1.2rem" }}>{warnings.map((w, i) => <li key={i}>{tr(`let.warn.${w.type}`, { value: w.value })}</li>)}</ul></div>
            )}
            <textarea className="rs-textarea rs-letter" value={l.body} onChange={(e) => set("body", e.target.value)} maxLength={8000} aria-label={tr("let.body")} dir="auto" />
            <p className="rs-hint">{l.source === "AI" ? tr("let.ai") : tr("let.bodyHint")}</p>
          </section>
          {pv.url && <section className="rs-preview"><b style={{ fontSize: ".85rem" }}>{tr("let.preview")}</b><img src={pv.url} alt={tr("let.preview")} /></section>}
        </div>
      </div>
    </div>
  );
}
