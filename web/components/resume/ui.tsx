"use client";

import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import { ApiError } from "@/lib/client";
import { useTr } from "@/lib/resume/use-tr";
import type { Tr } from "@/lib/resume/strings";

/** Message for an API error in the person's language: by field code, then by error code, then a generic one. */
export function errorText(tr: Tr, e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 0) return tr("c.network");
    const k = `err.${e.code}`;
    const msg = tr(k);
    if (msg !== k) return e.params ? msg.replace(/\{(\w+)\}/g, (_, p) => String(e.params?.[p] ?? "")) : msg;
  }
  return tr("c.error");
}

/** Per-field messages ("fields" of a validation error) in the person's language. */
export function fieldErrors(tr: Tr, e: unknown): Record<string, string> {
  if (!(e instanceof ApiError) || !e.fields) return {};
  const out: Record<string, string> = {};
  for (const [f, code] of Object.entries(e.fields)) { const k = `err.${code}`; const m = tr(k); out[f] = m === k ? tr("err.invalid") : m; }
  return out;
}

// ---- toast ----------------------------------------------------------------------------------------------------------------------------
type Toast = { id: number; text: string; bad?: boolean };
const ToastCtx = createContext<(text: string, bad?: boolean) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((text: string, bad?: boolean) => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x.slice(-2), { id, text, bad }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), bad ? 6000 : 3200);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="rs-toasts" role="status" aria-live="polite">{items.map((t) => <div key={t.id} className={`rs-toast ${t.bad ? "rs-toast-bad" : ""}`}>{t.text}</div>)}</div>
    </ToastCtx.Provider>
  );
}

// ---- controls -------------------------------------------------------------------------------------------------------------------------
export function Spinner() { return <span className="rs-spin" aria-hidden="true" />; }

export function Btn({ busy, children, variant = "ghost", size, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { busy?: boolean; variant?: "primary" | "ember" | "ghost" | "quiet" | "danger"; size?: "sm" }) {
  return <button type="button" {...p} disabled={p.disabled || busy} className={`rs-btn rs-btn-${variant} ${size === "sm" ? "rs-btn-sm" : ""} ${p.className ?? ""}`}>{busy && <Spinner />}{children}</button>;
}

export function Field({ label, hint, error, optional, children }: { label: string; hint?: string; error?: string; optional?: boolean; children: (id: string, invalid: boolean) => React.ReactNode }) {
  const id = useId();
  const { tr } = useTr();
  return (
    <div className="rs-field">
      <label className="rs-label" htmlFor={id}>{label}{optional && <span style={{ fontWeight: 500, color: "var(--rs-mute)" }}> · {tr("c.optional")}</span>}</label>
      {children(id, !!error)}
      {hint && !error && <div className="rs-hint">{hint}</div>}
      {error && <div className="rs-err" role="alert">{error}</div>}
    </div>
  );
}

type TextProps = { label: string; value: string; onChange: (v: string) => void; hint?: string; error?: string; optional?: boolean; type?: string; placeholder?: string; max?: number; dir?: "ltr" | "rtl" | "auto"; autoComplete?: string };
export function TextField({ label, value, onChange, hint, error, optional, type = "text", placeholder, max, dir, autoComplete }: TextProps) {
  return <Field label={label} hint={hint} error={error} optional={optional}>{(id, bad) => <input id={id} className="rs-input" type={type} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} maxLength={max} aria-invalid={bad} dir={dir} autoComplete={autoComplete} />}</Field>;
}

export function AreaField({ label, value, onChange, hint, error, optional, rows = 5, max }: { label: string; value: string; onChange: (v: string) => void; hint?: string; error?: string; optional?: boolean; rows?: number; max?: number }) {
  return <Field label={label} hint={hint} error={error} optional={optional}>{(id, bad) => <textarea id={id} className="rs-textarea" rows={rows} value={value} onChange={(e) => onChange(e.target.value)} maxLength={max} aria-invalid={bad} />}</Field>;
}

export function SelectField({ label, value, onChange, options, error, hint }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; error?: string; hint?: string }) {
  return <Field label={label} error={error} hint={hint}>{(id) => <select id={id} className="rs-select" value={value} onChange={(e) => onChange(e.target.value)}>{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>}</Field>;
}

export function Switch({ checked, onChange, label, hideLabel }: { checked: boolean; onChange: (v: boolean) => void; label: string; hideLabel?: boolean }) {
  return <label className="rs-check"><button type="button" role="switch" aria-checked={checked} className="rs-switch" onClick={() => onChange(!checked)} /><span className={hideLabel ? "rs-sr" : undefined}>{label}</span></label>;
}

export function Chips({ label, value, onChange, hint, error }: { label: string; value: string[]; onChange: (v: string[]) => void; hint?: string; error?: string }) {
  const { tr } = useTr();
  const [draft, setDraft] = useState("");
  const add = () => { const v = draft.trim(); if (v && !value.includes(v)) onChange([...value, v]); setDraft(""); };
  return (
    <Field label={label} hint={hint ?? tr("prof.chipsHint")} error={error}>
      {(id) => (
        <div className="rs-chips">
          {value.map((c) => <span key={c} className="rs-chip">{c}<button type="button" aria-label={tr("c.remove")} onClick={() => onChange(value.filter((x) => x !== c))}>×</button></span>)}
          <input id={id} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={add} onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); add(); } else if (e.key === "Backspace" && !draft && value.length) onChange(value.slice(0, -1)); }} />
        </div>
      )}
    </Field>
  );
}

/** One bullet per line (achievements, responsibilities): a plain textarea turned into a list on save. */
export function LinesField({ label, value, onChange, hint, error, rows = 4 }: { label: string; value: string[]; onChange: (v: string[]) => void; hint?: string; error?: string; rows?: number }) {
  const { tr } = useTr();
  const [text, setText] = useState(value.join("\n"));
  const last = useRef(value.join("\n"));
  useEffect(() => { const j = value.join("\n"); if (j !== last.current) { last.current = j; setText(j); } }, [value]);
  return (
    <Field label={label} hint={hint ?? tr("f.linesHint")} error={error}>
      {(id, bad) => <textarea id={id} className="rs-textarea" rows={rows} value={text} aria-invalid={bad} onChange={(e) => { setText(e.target.value); const arr = e.target.value.split("\n").map((s) => s.trim()).filter(Boolean); last.current = arr.join("\n"); onChange(arr); }} />}
    </Field>
  );
}

// ---- modal ---------------------------------------------------------------------------------------------------------------------------------
export function Modal({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode; wide?: boolean }) {
  const { tr } = useTr();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", key);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", key); document.body.style.overflow = ""; prev?.focus(); };
  }, [onClose]);
  return (
    <div className="rs-modal-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`rs-modal ${wide ? "rs-modal-wide" : ""}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
        <div className="rs-modal-head"><h3>{title}</h3><Btn variant="quiet" size="sm" onClick={onClose} aria-label={tr("c.close")}>✕</Btn></div>
        <div className="rs-modal-body">{children}</div>
        {footer && <div className="rs-modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

// ---- helpers --------------------------------------------------------------------------------------------------------------------------------
/** Warns before leaving the page while there are unsaved edits. */
export function useUnsavedGuard(dirty: boolean) {
  const { tr } = useTr();
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = tr("c.unsaved"); };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty, tr]);
}

export function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ data: T | null; error: unknown; loading: boolean }>({ data: null, error: null, loading: true });
  const [tick, setTick] = useState(0);
  const latest = useRef(fn);
  latest.current = fn;
  const key = JSON.stringify(deps);
  useEffect(() => {
    let live = true;
    setState((s) => ({ ...s, loading: true }));
    latest.current().then((d) => { if (live) setState({ data: d, error: null, loading: false }); }).catch((e) => { if (live) setState((s) => ({ data: s.data, error: e, loading: false })); });
    return () => { live = false; };
  }, [key, tick]);
  return { ...state, reload: () => setTick((t) => t + 1), setData: (d: T) => setState((s) => ({ ...s, data: d })) };
}

export function formatBytes(n: number): string { return n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`; }

export function fmtDate(iso: string, locale: string): string {
  try { return new Date(iso).toLocaleDateString(locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { day: "numeric", month: "short", year: "numeric" }); } catch { return iso; }
}

export const Icon = {
  home: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" /></svg>,
  user: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="8" r="4" /><path d="M4 21c1-4 4-6 8-6s7 2 8 6" /></svg>,
  brief: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18" /></svg>,
  grid: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7.5" height="7.5" rx="1.5" /><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5" /><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5" /><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5" /></svg>,
  globe: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" /></svg>,
  doc: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h6" /></svg>,
  mail: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></svg>,
  folder: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>,
  gear: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>,
  menu: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7h16M4 12h16M4 17h16" /></svg>,
  up: <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 15 6-6 6 6" /></svg>,
  down: <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>,
};
