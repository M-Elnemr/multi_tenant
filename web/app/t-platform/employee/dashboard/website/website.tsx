"use client";

import { useEffect, useRef, useState } from "react";
import { rapi } from "@/lib/resume/client";
import { useTr } from "@/lib/resume/use-tr";
import type { CvRow, Lang, Settings, Texts } from "@/lib/resume/types";
import { Btn, errorText, fieldErrors, Icon, SelectField, Spinner, Switch, TextField, AreaField, useDebounced, useToast, useUnsavedGuard } from "@/components/resume/ui";
import { ImagePicker } from "@/components/resume/content";

const pick = (s: Settings) => ({ primaryLang: s.primaryLang, langs: s.langs, accent: s.accent, visibility: s.visibility, showEmail: s.showEmail, showPhone: s.showPhone, showWhatsapp: s.showWhatsapp, sectionOrder: s.sectionOrder, hiddenSections: s.hiddenSections, ogFileId: s.ogFileId, publicCvId: s.publicCvId });

export function WebsitePage() {
  const { tr } = useTr();
  const toast = useToast();
  const [s, setS] = useState<Settings | null>(null);
  const [draft, setDraft] = useState<Settings | null>(null);
  const [cvs, setCvs] = useState<CvRow[]>([]);
  const [seo, setSeo] = useState<Record<string, { seoTitle: string; seoDescription: string }>>({});
  const base = useRef("");
  const [busy, setBusy] = useState("");
  const [fe, setFe] = useState<Record<string, string>>({});
  const [addr, setAddr] = useState("");
  const [avail, setAvail] = useState<null | { available: boolean; reason?: string }>(null);
  const checkAddr = useDebounced(addr, 400);

  const load = async () => {
    const [st, list] = await Promise.all([rapi<Settings>("me/profile"), rapi<CvRow[]>("me/cvs")]);
    setS(st); setDraft(st); setCvs(list); setAddr(st.username);
    base.current = JSON.stringify({ p: pick(st), seo: {} });
    const out: typeof seo = {};
    for (const l of st.langs) { const t = await rapi<Texts>(`me/profile/texts/${l}`); out[l] = { seoTitle: t.seoTitle, seoDescription: t.seoDescription }; }
    setSeo(out);
    base.current = JSON.stringify({ p: pick(st), seo: out });
  };
  useEffect(() => { load().catch((e) => toast(errorText(tr, e), true)); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!s || checkAddr === s.username || !checkAddr) { setAvail(null); return; }
    let live = true;
    rapi<{ available: boolean; reason?: string }>(`me/profile/username-check?u=${encodeURIComponent(checkAddr)}`).then((r) => { if (live) setAvail(r); }).catch(() => {});
    return () => { live = false; };
  }, [checkAddr, s]);

  const dirty = !!draft && JSON.stringify({ p: pick(draft), seo }) !== base.current;
  useUnsavedGuard(dirty);
  if (!s || !draft) return <p><Spinner /> {tr("c.loading")}</p>;
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setDraft({ ...draft, [k]: v });
  const live = s.published && s.visibility === "PUBLIC";

  const run = async (name: string, fn: () => Promise<void>) => { setBusy(name); setFe({}); try { await fn(); } catch (e) { setFe(fieldErrors(tr, e)); toast(errorText(tr, e), true); } setBusy(""); };
  const togglePublish = () => run("pub", async () => { const r = await rapi<Settings>("me/profile/publish", { body: { published: !s.published } }); setS(r); setDraft({ ...draft, published: r.published }); toast(r.published ? tr("web.published2") : tr("web.unpublished2")); });
  const saveAddress = () => run("addr", async () => { const r = await rapi<Settings>("me/profile/username", { body: { username: addr } }); setS(r); setDraft(r); setAvail(null); toast(tr("c.saved")); });
  const save = () => run("save", async () => {
    const r = await rapi<Settings>("me/profile", { method: "PUT", body: pick(draft) });
    for (const l of r.langs) if (seo[l]) await rapi(`me/profile/texts/${l}`, { method: "PUT", body: seo[l] });
    setS(r); setDraft(r); base.current = JSON.stringify({ p: pick(r), seo }); toast(tr("c.saved"));
  });
  const move = (i: number, d: number) => { const o = [...draft.sectionOrder]; const [x] = o.splice(i, 1); o.splice(i + d, 0, x); set("sectionOrder", o); };
  const hidden = (k: string) => draft.hiddenSections.includes(k);
  const toggleLang = (l: Lang) => {
    const on = draft.langs.includes(l);
    if (on && draft.langs.length === 1) return;
    const langs = on ? draft.langs.filter((x) => x !== l) : [...draft.langs, l];
    setDraft({ ...draft, langs, primaryLang: langs.includes(draft.primaryLang) ? draft.primaryLang : langs[0] });
    if (!on && !seo[l]) setSeo({ ...seo, [l]: { seoTitle: "", seoDescription: "" } });
  };
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const accents = ["", "#d9481f", "#0f6a63", "#2f5bd3", "#7c3aed", "#b08d47", "#be185d", "#14161c"];

  return (
    <div className="rs-stack" style={{ gap: "1.25rem" }}>
      <header className="rs-spread"><div><h1 className="rs-h1">{tr("web.title")}</h1><p className="rs-sub">{tr("web.sub")}</p></div><Btn variant="primary" busy={busy === "save"} disabled={!dirty} onClick={save}>{dirty ? tr("c.save") : tr("c.saved")}</Btn></header>

      <section className="rs-card rs-stack">
        <div className="rs-spread"><h2 className="rs-h2" style={{ margin: 0 }}>{tr("web.status")}</h2><span className={`rs-badge ${live ? "rs-badge-ok" : "rs-badge-warn"}`}>{live ? tr("ov.published") : s.visibility === "PRIVATE" ? tr("ov.private") : tr("ov.draft")}</span></div>
        <div className="rs-row">
          <Btn variant={s.published ? "ghost" : "ember"} busy={busy === "pub"} onClick={togglePublish}>{s.published ? tr("web.unpublish") : tr("web.publish")}</Btn>
          {live && <a className="rs-btn rs-btn-primary" href={`/employee/${s.username}`} target="_blank" rel="noreferrer">{tr("nav.viewSite")}</a>}
        </div>
        {fe.fullName || fe.headline ? <div className="rs-notice rs-notice-bad">{tr("err.PROFILE_INCOMPLETE")}</div> : null}
        <SelectField label={tr("web.visibility")} value={draft.visibility} onChange={(v) => set("visibility", v as Settings["visibility"])} options={[{ value: "PUBLIC", label: tr("web.public") }, { value: "PRIVATE", label: tr("web.privateV") }]} />
      </section>

      <section className="rs-card rs-stack">
        <h2 className="rs-h2" style={{ margin: 0 }}>{tr("web.address")}</h2>
        <div className="rs-row" style={{ flexWrap: "nowrap", alignItems: "flex-start" }}>
          <span dir="ltr" style={{ paddingTop: ".7rem", color: "var(--rs-mute)", whiteSpace: "nowrap", fontSize: ".9rem" }}>{origin.replace(/^https?:\/\//, "")}/employee/</span>
          <div style={{ flex: 1 }}><TextField label={tr("web.address")} value={addr} onChange={(v) => setAddr(v.toLowerCase())} dir="ltr" error={fe.username} hint={tr("web.addressHint")} max={30} /></div>
        </div>
        <div className="rs-row">
          <Btn busy={busy === "addr"} disabled={addr === s.username || avail?.available === false || !addr} onClick={saveAddress}>{tr("web.changeAddress")}</Btn>
          {addr !== s.username && avail && <span className={`rs-badge ${avail.available ? "rs-badge-ok" : "rs-badge-bad"}`}>{avail.available ? tr("web.available") : avail.reason ? tr(`err.${avail.reason}`) : tr("web.taken")}</span>}
        </div>
      </section>

      <section className="rs-card rs-stack">
        <h2 className="rs-h2" style={{ margin: 0 }}>{tr("web.languages")}</h2>
        <div className="rs-row">{(["ar", "en"] as const).map((l) => <Switch key={l} checked={draft.langs.includes(l)} onChange={() => toggleLang(l)} label={tr(`c.lang.${l}`)} />)}</div>
        {draft.langs.length > 1 && <SelectField label={tr("web.primaryLang")} value={draft.primaryLang} onChange={(v) => set("primaryLang", v as Lang)} options={draft.langs.map((l) => ({ value: l, label: tr(`c.lang.${l}`) }))} />}
        <div>
          <span className="rs-label">{tr("web.accent")}</span>
          <div className="rs-row" role="radiogroup" aria-label={tr("web.accent")}>
            {accents.map((c) => <button key={c || "auto"} type="button" role="radio" aria-checked={(draft.accent ?? "") === c} onClick={() => set("accent", c || null)} title={c || tr("web.accentAuto")}
              style={{ width: "2.1rem", height: "2.1rem", borderRadius: "50%", cursor: "pointer", border: (draft.accent ?? "") === c ? "3px solid var(--rs-ink)" : "2px solid var(--rs-line)", background: c || "conic-gradient(#d9481f, #0f6a63, #2f5bd3, #7c3aed, #d9481f)" }} />)}
          </div>
          <div className="rs-hint">{!draft.accent && tr("web.accentAuto")}</div>
        </div>
      </section>

      <section className="rs-card rs-stack">
        <h2 className="rs-h2" style={{ margin: 0 }}>{tr("web.contactShow")}</h2>
        <Switch checked={draft.showEmail} onChange={(v) => set("showEmail", v)} label={`${tr("web.showEmail")}${s.contactEmail ? ` (${s.contactEmail})` : ""}`} />
        <Switch checked={draft.showPhone} onChange={(v) => set("showPhone", v)} label={`${tr("web.showPhone")}${s.phone ? ` (${s.phone})` : ""}`} />
        <Switch checked={draft.showWhatsapp} onChange={(v) => set("showWhatsapp", v)} label={`${tr("web.showWhatsapp")}${s.whatsapp ? ` (${s.whatsapp})` : ""}`} />
      </section>

      <section className="rs-card rs-stack">
        <div><h2 className="rs-h2" style={{ margin: 0 }}>{tr("web.sections")}</h2><p className="rs-hint">{tr("web.sectionsHint")} {tr("web.referencesNote")}</p></div>
        <div className="rs-stack" style={{ gap: ".4rem" }}>
          {draft.sectionOrder.map((k, i) => (
            <div key={k} className="rs-sec-row" style={{ opacity: hidden(k) ? .55 : 1 }}>
              <span>{tr(`web.sec.${k}`)}</span>
              <Btn variant="quiet" size="sm" aria-label={tr("c.moveUp")} disabled={i === 0} onClick={() => move(i, -1)}>{Icon.up}</Btn>
              <Btn variant="quiet" size="sm" aria-label={tr("c.moveDown")} disabled={i === draft.sectionOrder.length - 1} onClick={() => move(i, 1)}>{Icon.down}</Btn>
              <Switch checked={!hidden(k)} onChange={(v) => set("hiddenSections", v ? draft.hiddenSections.filter((x) => x !== k) : [...draft.hiddenSections, k])} label={tr(`web.sec.${k}`)} hideLabel />
            </div>
          ))}
        </div>
      </section>

      <section className="rs-card rs-stack">
        <h2 className="rs-h2" style={{ margin: 0 }}>{tr("web.seo")}</h2>
        <p className="rs-hint">{tr("web.seoHint")}</p>
        {draft.langs.map((l) => (
          <div key={l} className="rs-stack" style={{ gap: ".7rem" }}>
            {draft.langs.length > 1 && <b>{tr(`c.lang.${l}`)}</b>}
            <TextField label={tr("web.seoTitle")} value={seo[l]?.seoTitle ?? ""} onChange={(v) => setSeo({ ...seo, [l]: { ...(seo[l] ?? { seoDescription: "" }), seoTitle: v } })} max={70} optional />
            <AreaField label={tr("web.seoDescription")} value={seo[l]?.seoDescription ?? ""} onChange={(v) => setSeo({ ...seo, [l]: { ...(seo[l] ?? { seoTitle: "" }), seoDescription: v } })} rows={2} max={170} optional />
          </div>
        ))}
        <ImagePicker label={tr("web.ogImage")} kind="OG" fileId={draft.ogFileId} onChange={(id) => set("ogFileId", id)} hint={tr("web.ogHint")} />
      </section>

      <section className="rs-card rs-stack">
        <h2 className="rs-h2" style={{ margin: 0 }}>{tr("web.publicCv")}</h2>
        <SelectField label={tr("web.publicCv")} value={draft.publicCvId ?? ""} onChange={(v) => set("publicCvId", v || null)} hint={tr("web.publicCvHint")} options={[{ value: "", label: tr("web.noPublicCv") }, ...cvs.map((c) => ({ value: c.id, label: `${c.name} · ${tr(`tpl.${c.template}`)}` }))]} />
      </section>
    </div>
  );
}
