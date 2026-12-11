"use client";

import { useEffect, useRef, useState } from "react";
import { rapi } from "@/lib/resume/client";
import { useTr } from "@/lib/resume/use-tr";
import type { Settings, Texts } from "@/lib/resume/types";
import { AreaField, Btn, Chips, errorText, fieldErrors, SelectField, Spinner, TextField, useToast, useUnsavedGuard } from "@/components/resume/ui";
import { ImagePicker, LangBar, useContentLang } from "@/components/resume/content";

const LINKS = ["linkedin", "github", "behance", "dribbble", "x", "instagram", "facebook", "youtube", "medium", "website", "other"];
const FIELDS = ["general", "tech", "design", "business", "marketing", "creative", "engineering", "health", "education"];

export function ProfilePage() {
  const { tr } = useTr();
  const toast = useToast();
  const cl = useContentLang();
  const [tab, setTab] = useState<"personal" | "summary" | "contact">("personal");
  const [texts, setTexts] = useState<Texts | null>(null);
  const [draft, setDraft] = useState<Settings | null>(null);
  const base = useRef({ t: "", s: "" });
  const [fe, setFe] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (cl.settings) setDraft((d) => d ?? cl.settings); }, [cl.settings]);
  useEffect(() => {
    if (!cl.settings) return;
    rapi<Texts>(`me/profile/texts/${cl.lang}`).then((t) => { setTexts(t); base.current.t = JSON.stringify(t); });
  }, [cl.lang, cl.settings?.langs.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (cl.settings) base.current.s = JSON.stringify(pickSettings(cl.settings)); }, [cl.settings]);

  const dirty = !!texts && !!draft && (JSON.stringify(texts) !== base.current.t || JSON.stringify(pickSettings(draft)) !== base.current.s);
  useUnsavedGuard(dirty);
  if (!cl.settings || !texts || !draft) return <p><Spinner /> {tr("c.loading")}</p>;

  const setT = (k: keyof Texts) => (v: string | string[]) => setTexts({ ...texts, [k]: v });
  const setS = <K extends keyof Settings>(k: K, v: Settings[K]) => setDraft({ ...draft, [k]: v });
  const save = async () => {
    setBusy(true); setFe({});
    try {
      const s = await rapi<Settings>("me/profile", { method: "PUT", body: pickSettings(draft) });
      const t = await rapi<Texts>(`me/profile/texts/${cl.lang}`, { method: "PUT", body: texts });
      cl.setSettings(s); setDraft(s); setTexts(t);
      base.current = { t: JSON.stringify(t), s: JSON.stringify(pickSettings(s)) };
      toast(tr("c.saved"));
    } catch (e) { setFe(fieldErrors(tr, e)); toast(errorText(tr, e), true); }
    setBusy(false);
  };
  const links = draft.links;
  return (
    <div className="rs-stack" style={{ gap: "1.25rem" }}>
      <header className="rs-spread"><div><h1 className="rs-h1">{tr("prof.title")}</h1></div><Btn variant="primary" busy={busy} disabled={!dirty} onClick={save}>{dirty ? tr("c.save") : tr("c.saved")}</Btn></header>
      <LangBar settings={cl.settings} lang={cl.lang} setLang={cl.setLang} enable={cl.enable} />
      <div className="rs-tabs" role="tablist">
        {(["personal", "summary", "contact"] as const).map((k) => <button key={k} role="tab" aria-selected={tab === k} className="rs-tab" onClick={() => setTab(k)}>{tr(k === "personal" ? "prof.personal" : k === "summary" ? "prof.summaryTab" : "prof.contactTab")}</button>)}
      </div>
      {tab === "personal" && (
        <section className="rs-card rs-stack">
          <div className="rs-grid2">
            <ImagePicker label={tr("prof.photo")} kind="AVATAR" fileId={draft.avatarFileId} onChange={(id) => setS("avatarFileId", id)} round />
            <ImagePicker label={tr("prof.cover")} kind="COVER" fileId={draft.coverFileId} onChange={(id) => setS("coverFileId", id)} />
          </div>
          <div className="rs-grid2">
            <TextField label={tr("prof.fullName")} value={texts.fullName} onChange={setT("fullName")} error={fe.fullName} />
            <TextField label={tr("prof.headline")} value={texts.headline} onChange={setT("headline")} error={fe.headline} max={160} />
          </div>
          <AreaField label={tr("prof.intro")} hint={tr("prof.introHint")} value={texts.intro} onChange={setT("intro")} rows={3} max={400} error={fe.intro} />
          <div className="rs-grid2">
            <TextField label={tr("prof.location")} value={texts.location} onChange={setT("location")} error={fe.location} />
            <SelectField label={tr("prof.field")} value={draft.field} onChange={(v) => setS("field", v)} options={FIELDS.map((f) => ({ value: f, label: tr(`field.${f}`) }))} />
          </div>
          <Chips label={tr("prof.specialties")} value={texts.specialties} onChange={setT("specialties")} />
          <Chips label={tr("prof.preferredTitles")} value={texts.preferredTitles} onChange={setT("preferredTitles")} />
        </section>
      )}
      {tab === "summary" && (
        <section className="rs-card rs-stack">
          <AreaField label={tr("prof.summary")} value={texts.summary} onChange={setT("summary")} rows={9} max={4000} error={fe.summary} />
          <AreaField label={tr("prof.objectives")} value={texts.objectives} onChange={setT("objectives")} rows={4} max={1500} optional error={fe.objectives} />
        </section>
      )}
      {tab === "contact" && (
        <section className="rs-card rs-stack">
          <div className="rs-grid2">
            <TextField label={tr("prof.contactEmail")} value={draft.contactEmail} onChange={(v) => setS("contactEmail", v)} type="email" dir="ltr" error={fe.contactEmail} />
            <TextField label={tr("prof.phone")} value={draft.phone} onChange={(v) => setS("phone", v)} dir="ltr" error={fe.phone} />
            <TextField label={tr("prof.whatsapp")} value={draft.whatsapp} onChange={(v) => setS("whatsapp", v)} dir="ltr" error={fe.whatsapp} />
            <TextField label={tr("prof.website")} value={draft.website} onChange={(v) => setS("website", v)} dir="ltr" placeholder="https://" error={fe.website} />
          </div>
          <div className="rs-stack" style={{ gap: ".6rem" }}>
            <span className="rs-label" style={{ margin: 0 }}>{tr("prof.links")}</span>
            {links.map((l, i) => (
              <div key={i} className="rs-row" style={{ flexWrap: "nowrap" }}>
                <select className="rs-select" style={{ width: "9rem", flex: "none" }} value={l.kind} aria-label={tr("f.kind")} onChange={(e) => setS("links", links.map((x, j) => (j === i ? { ...x, kind: e.target.value } : x)))}>{LINKS.map((k) => <option key={k} value={k}>{tr(`link.${k}`)}</option>)}</select>
                <input className="rs-input" dir="ltr" value={l.url} placeholder="https://" aria-label={tr("f.url")} onChange={(e) => setS("links", links.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} />
                <Btn variant="quiet" size="sm" aria-label={tr("c.remove")} onClick={() => setS("links", links.filter((_, j) => j !== i))}>✕</Btn>
              </div>
            ))}
            {fe.links && <div className="rs-err">{fe.links}</div>}
            <div><Btn size="sm" onClick={() => setS("links", [...links, { kind: "linkedin", url: "" }])}>+ {tr("prof.addLink")}</Btn></div>
          </div>
        </section>
      )}
    </div>
  );
}

function pickSettings(s: Settings) {
  return { field: s.field, contactEmail: s.contactEmail, phone: s.phone, whatsapp: s.whatsapp, website: s.website, links: s.links.filter((l) => l.url.trim()), avatarFileId: s.avatarFileId, coverFileId: s.coverFileId };
}
