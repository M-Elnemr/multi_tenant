"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/client";
import { Icon } from "@/components/icons";
import { useI18n } from "@/components/i18n-provider";
import { Button, ErrorText, Segmented } from "@/components/ui";
import { defaultTokens, type FullPalette } from "@/lib/template-palettes";
import { sanitizeTokens, THEME_TOKENS, TOKEN_VAR, type ThemeTokens } from "@/lib/theme";
import { deriveTokens, fitBg, isDarkPalette, PRESETS, picksOf, samePicks, type Picks } from "@/lib/theme-derive";

export type DesignOption = { id: string; bg: string; accent: string };

/** One big, plain colour choice: what it colours in words, a large swatch to tap. */
function ColourRow({ label, hint, value, onChange }: { label: string; hint: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-4 rounded-2xl bg-surface-2 p-3 ring-1 ring-line transition hover:ring-line-strong">
      <span className="relative h-14 w-14 shrink-0 overflow-hidden rounded-full ring-2 ring-white shadow-md" style={{ background: value }}>
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" aria-label={label} />
      </span>
      <span className="min-w-0"><span className="block text-base font-bold text-ink">{label}</span><span className="block text-sm text-muted">{hint}</span></span>
    </label>
  );
}

/**
 * Design chooser. Every design is a card with a real picture of the site; tapping one opens a full preview of the owner's own site in that design,
 * with three colour choices that change the preview at once, ready colour sets, a way back to the design's own colours, and one button that saves
 * the design together with its colours.
 */
export function DesignPicker({ options, current, savedTokens, write, onSaved }: {
  options: DesignOption[]; current: string; savedTokens: ThemeTokens | null | undefined; write: boolean;
  onSaved: (template: string, tokens: ThemeTokens | null) => void;
}) {
  const { t, locale } = useI18n();
  const [open, setOpen] = useState<string | null>(null);
  const [picks, setPicks] = useState<Picks | null>(null);
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);

  const base: FullPalette | undefined = defaultTokens(open);
  const own = useMemo(() => (base ? picksOf({}, base) : null), [base]);
  const tokens = useMemo<ThemeTokens | null>(() => (base && picks && own && !samePicks(picks, own) ? deriveTokens(picks, base) : null), [base, picks, own]);

  const start = (id: string) => {
    const b = defaultTokens(id); if (!b) return;
    const saved = sanitizeTokens(savedTokens);
    setPicks(id === current && Object.keys(saved).length ? picksOf(saved, b) : picksOf({}, b));
    setDevice(typeof window !== "undefined" && window.innerWidth < 700 ? "mobile" : "desktop"); setLoaded(false); setErr(null); setOpen(id);
  };
  const close = useCallback(() => { setOpen(null); setPicks(null); }, []);

  // the colours go straight into the preview frame (same site, same address): no reloading, the change is instant
  const apply = useCallback((tk: ThemeTokens | null) => {
    const doc = frame.current?.contentDocument; if (!doc) return;
    const root = doc.documentElement;
    for (const k of THEME_TOKENS) { if (tk?.[k]) root.style.setProperty(TOKEN_VAR[k], tk[k]!); else root.style.removeProperty(TOKEN_VAR[k]); }
    doc.querySelectorAll(".lw").forEach((e) => { if (tk) e.setAttribute("data-themed", ""); else e.removeAttribute("data-themed"); });
  }, []);
  // the frame is watched rather than waited for: the preview is usable as soon as its page exists (the browser's "load" can lag behind on slow fonts or images)
  const [docKey, setDocKey] = useState(0);
  useEffect(() => {
    if (!open) return;
    let last: Document | null = null;
    const id = setInterval(() => {
      const d = frame.current?.contentDocument;
      if (d && d !== last && d.location.href !== "about:blank" && d.readyState !== "loading" && d.body && d.body.children.length > 0) { last = d; setLoaded(true); setDocKey((k) => k + 1); }
    }, 200);
    return () => clearInterval(id);
  }, [open, device]);
  useEffect(() => {
    if (!open || !loaded) return;
    apply(tokens);
    const h = setTimeout(() => apply(tokens), 900);   // once more after the page has finished starting up
    return () => clearTimeout(h);
  }, [open, loaded, tokens, apply, docKey]);

  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.body.style.overflow = "hidden"; window.addEventListener("keydown", k);
    return () => { document.body.style.overflow = ""; window.removeEventListener("keydown", k); };
  }, [open, close]);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth)); ro.observe(el); setW(el.clientWidth);
    return () => ro.disconnect();
  }, [open]);

  const choose = async () => {
    if (!open || !write) return;
    setSaving(true); setErr(null);
    try {
      await api("lawyer/profile", { method: "PATCH", body: { template: open, siteTheme: tokens ? { tokens } : null } });
      onSaved(open, tokens); close();
    } catch (e) { setErr(e); } finally { setSaving(false); }
  };

  const FW = device === "desktop" ? 1280 : 390, FH = device === "desktop" ? 800 : 780;
  const scale = w ? Math.min(1, w / FW) : 0;
  const dark = base ? isDarkPalette(base) : false;
  const sets = PRESETS.filter((p) => p.dark === dark);

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {options.map((o) => (
          <button key={o.id} type="button" onClick={() => start(o.id)} className={`group overflow-hidden rounded-2xl bg-surface text-start ring-2 transition ${current === o.id ? "ring-[var(--rail-accent)]" : "ring-line hover:ring-line-strong"}`}>
            <div className="relative aspect-[16/10] overflow-hidden" style={{ background: o.bg }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/theme-previews/lawyer/${o.id}.jpg`} alt={t(`lw.tpl.${o.id}`)} loading="lazy" width={900} height={563} className="h-full w-full object-cover object-top transition duration-500 group-hover:scale-[1.03]" />
              {current === o.id && <span className="absolute start-3 top-3 inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-xs font-bold text-[#14213d] shadow"><Icon name="check" className="h-4 w-4" />{t("lw.pick.current")}</span>}
              <span className="absolute inset-x-0 bottom-0 flex items-center justify-center bg-gradient-to-t from-black/60 to-transparent p-3 text-sm font-bold text-white opacity-0 transition group-hover:opacity-100">{t("lw.pick.preview")}</span>
            </div>
            <div className="p-3"><p className="text-base font-bold text-ink">{t(`lw.tpl.${o.id}`)}</p><p className="mt-0.5 text-sm text-muted">{t(`lw.tpl.${o.id}.d`)}</p></div>
          </button>
        ))}
      </div>

      {open && base && picks && (
        <div className="fixed inset-0 z-[80] flex flex-col bg-surface" role="dialog" aria-modal="true" aria-label={t(`lw.tpl.${open}`)}>
          <div className="flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3">
            <div className="min-w-0"><p className="truncate text-lg font-bold text-ink">{t(`lw.tpl.${open}`)}</p><p className="truncate text-sm text-muted">{t("lw.pick.live")}</p></div>
            <button type="button" onClick={close} aria-label={t("lw.pick.close")} className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-ink"><Icon name="x" className="h-6 w-6" /></button>
          </div>

          <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 lg:grid-cols-[minmax(0,1fr)_380px] lg:overflow-hidden">
            <div className="flex min-w-0 shrink-0 flex-col gap-3 lg:min-h-0 lg:shrink">
              <div className="flex justify-center"><Segmented value={device} onChange={(v) => { setDevice(v as "desktop" | "mobile"); setLoaded(false); }} tabs={[{ key: "desktop", label: t("lw.pick.desktop") }, { key: "mobile", label: t("lw.pick.mobile") }]} /></div>
              <div ref={box} className="relative w-full min-w-0 shrink-0 overflow-auto lg:shrink rounded-2xl bg-[#e8e8ec] p-2 ring-1 ring-line lg:min-h-0 lg:flex-1">
                {!loaded && <div className="absolute inset-0 z-10 grid place-items-center bg-surface/80 text-sm font-semibold text-muted">{t("lw.pick.loading")}</div>}
                {scale > 0 && (
                  <div className="mx-auto overflow-hidden rounded-xl bg-white shadow-lg" style={{ width: FW * scale, height: FH * scale }}>
                    <iframe key={`${open}-${device}`} ref={frame} title={t(`lw.tpl.${open}`)} src={`/?tpl=${encodeURIComponent(open)}&preview=1&lang=${locale}&theme=off`}
                      className="block origin-top-left border-0 bg-white rtl:origin-top-right" style={{ width: FW, height: FH, transform: `scale(${scale})` }} />
                  </div>
                )}
              </div>
            </div>

            <div className="min-w-0 space-y-4 lg:overflow-y-auto lg:pe-1">
              <h3 className="text-lg font-bold text-ink">{t("lw.pick.colors")}</h3>
              <div className="space-y-2.5">
                <ColourRow label={t("lw.pick.c.bg")} hint={t("lw.pick.c.bg.h")} value={picks.bg} onChange={(v) => setPicks({ ...picks, bg: fitBg(v, dark) })} />
                <ColourRow label={t("lw.pick.c.primary")} hint={t("lw.pick.c.primary.h")} value={picks.primary} onChange={(v) => setPicks({ ...picks, primary: v })} />
                <ColourRow label={t("lw.pick.c.accent")} hint={t("lw.pick.c.accent.h")} value={picks.accent} onChange={(v) => setPicks({ ...picks, accent: v })} />
              </div>
              <div>
                <p className="mb-2 text-base font-bold text-ink">{t("lw.pick.sets")}</p>
                <div className="grid grid-cols-3 gap-2">
                  {sets.map((s) => (
                    <button key={s.id} type="button" onClick={() => setPicks(s.picks)} className="rounded-xl bg-surface-2 p-2 text-center ring-1 ring-line transition hover:ring-line-strong">
                      <span className="mx-auto flex h-8 w-full overflow-hidden rounded-lg ring-1 ring-black/10"><i className="flex-1" style={{ background: s.picks.bg }} /><i className="flex-1" style={{ background: s.picks.primary }} /><i className="flex-1" style={{ background: s.picks.accent }} /></span>
                      <span className="mt-1 block text-xs font-semibold text-ink">{t(`lw.pick.set.${s.id}`)}</span>
                    </button>
                  ))}
                </div>
              </div>
              <button type="button" onClick={() => own && setPicks(own)} disabled={!tokens} className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line px-4 py-3 text-base font-bold text-ink transition enabled:hover:bg-surface-2 disabled:opacity-40">
                <span aria-hidden="true">↺</span>{t("lw.pick.reset")}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-line bg-surface px-4 py-3">
            <ErrorText error={err} />
            <Button variant="secondary" onClick={close} className="min-h-12 px-6 text-base">{t("lw.pick.cancel")}</Button>
            {write && <Button loading={saving} onClick={() => void choose()} className="min-h-12 px-6 text-base font-bold">✓ {t("lw.pick.use")}</Button>}
          </div>
        </div>
      )}
    </>
  );
}
