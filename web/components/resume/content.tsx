"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { rapi } from "@/lib/resume/client";
import { useTr } from "@/lib/resume/use-tr";
import type { FileRow, Lang, Settings } from "@/lib/resume/types";
import { Btn, errorText, useToast } from "./ui";

/** The profile settings and the language the person is editing content in (remembered for the tab). */
export function useContentLang() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [lang, setLangState] = useState<Lang>("ar");
  const load = useCallback(async () => {
    const s = await rapi<Settings>("me/profile");
    setSettings(s);
    let saved: string | null = null;
    try { saved = sessionStorage.getItem("rs-content-lang"); } catch { /* storage may be blocked */ }
    setLangState((cur) => (saved && s.langs.includes(saved as Lang) ? (saved as Lang) : s.langs.includes(cur) ? cur : s.primaryLang));
  }, []);
  useEffect(() => { load().catch(() => {}); }, [load]);
  const setLang = (l: Lang) => { setLangState(l); try { sessionStorage.setItem("rs-content-lang", l); } catch { /* ignore */ } };
  const enable = async (l: Lang) => { const s = await rapi<Settings>("me/profile", { method: "PUT", body: { langs: [...(settings?.langs ?? []), l] } }); setSettings(s); setLang(l); };
  return { settings, setSettings, lang, setLang, enable, reload: load };
}

export function LangBar({ settings, lang, setLang, enable }: { settings: Settings; lang: Lang; setLang: (l: Lang) => void; enable: (l: Lang) => Promise<void> }) {
  const { tr } = useTr();
  const toast = useToast();
  const other: Lang = settings.langs.includes("ar") ? "en" : "ar";
  const both = settings.langs.length > 1;
  return (
    <div className="rs-row" style={{ marginBottom: "1rem" }}>
      <span className="rs-label" style={{ margin: 0 }}>{tr("prof.contentLang")}</span>
      <div className="rs-seg" role="group" aria-label={tr("prof.contentLang")}>
        {settings.langs.map((l) => <button key={l} aria-pressed={lang === l} onClick={() => setLang(l)}>{tr(`c.lang.${l}`)}</button>)}
      </div>
      {!both && <Btn size="sm" onClick={() => enable(other).catch((e) => toast(errorText(tr, e), true))}>+ {tr("prof.enableLang", { lang: tr(`c.lang.${other}`) })}</Btn>}
      <span className="rs-hint" style={{ margin: 0, flexBasis: "100%" }}>{tr("prof.langHint")}</span>
    </div>
  );
}

/** Uploads one picture (kind AVATAR, COVER, OG, PROJECT_IMAGE) or document and returns its row. */
export async function uploadFile(kind: string, file: File, extra: Record<string, string> = {}): Promise<FileRow> {
  const form = new FormData();
  form.append("file", file);
  form.append("kind", kind);
  for (const [k, v] of Object.entries(extra)) form.append(k, v);
  return rapi<FileRow>("me/files", { form });
}

/** A picture slot: shows the current picture and lets the person upload a new one or remove it. */
export function ImagePicker({ label, kind, fileId, onChange, round, hint }: { label: string; kind: "AVATAR" | "COVER" | "OG"; fileId: string | null; onChange: (id: string | null) => void; round?: boolean; hint?: string }) {
  const { tr } = useTr();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const pick = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    try { const row = await uploadFile(kind, f); onChange(row.id); } catch (e) { toast(errorText(tr, e), true); }
    setBusy(false);
    if (input.current) input.current.value = "";
  };
  const src = fileId ? `/api/resume/me/files/${fileId}/content?v=medium` : null;
  return (
    <div>
      <span className="rs-label">{label}</span>
      <div className="rs-row">
        {src ? <img src={src} alt="" className={round ? "rs-avatar" : ""} style={round ? undefined : { width: "11rem", height: "6rem", objectFit: "cover", borderRadius: 12, border: "1px solid var(--rs-line)" }} /> :
          <div className={`${round ? "rs-avatar" : ""} rs-avatar-ph`} style={round ? undefined : { width: "11rem", height: "6rem", borderRadius: 12, background: "var(--rs-soft)" }} aria-hidden="true">{round ? "☺" : "▭"}</div>}
        <div className="rs-stack" style={{ gap: ".4rem" }}>
          <input ref={input} type="file" accept="image/png,image/jpeg" hidden onChange={(e) => pick(e.target.files?.[0])} />
          <Btn size="sm" busy={busy} onClick={() => input.current?.click()}>{src ? tr("c.replace") : tr("c.upload")}</Btn>
          {src && <Btn size="sm" variant="quiet" onClick={() => onChange(null)}>{tr("c.remove")}</Btn>}
        </div>
      </div>
      <div className="rs-hint">{hint ?? tr("prof.photoHint")}</div>
    </div>
  );
}
