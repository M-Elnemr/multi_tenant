"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";

export type SaveStatus = "idle" | "saving" | "saved" | "error";

/**
 * Settings that save themselves: a switch or a dropdown is sent at once, typing is sent a moment after the last key, and anything still waiting is sent
 * when the person leaves the screen or closes the tab. Only the changed fields are sent (PATCH). `v` is the server value with the pending changes on top.
 */
export function useAutosave<P extends object>(endpoint: string, data: P | null | undefined, opts: { delay?: number; onFieldError?: (e: unknown) => boolean; method?: "PATCH" | "PUT" } = {}) {
  const { delay = 700, onFieldError, method = "PATCH" } = opts;
  const [draft, setDraft] = useState<Partial<P>>({});
  const [status, setStatus] = useState<SaveStatus>("idle");
  const [error, setError] = useState<unknown>(null);
  const pending = useRef<Partial<P>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const busy = useRef(false);
  const [base, setBase] = useState<Partial<P> | null>(null);
  const fieldErr = useRef(onFieldError);
  const whole = useRef<object | null>(null);   // PUT sends the whole object: the server value with the changes on top
  useEffect(() => { fieldErr.current = onFieldError; });

  const flush = useCallback(async () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    if (busy.current || Object.keys(pending.current).length === 0) return;
    busy.current = true;
    const body = pending.current;
    pending.current = {};
    setStatus("saving");
    let failed = false;
    try {
      await api(endpoint, { method, body: method === "PUT" ? { ...(whole.current ?? {}), ...body } : body });
      setError(null); setStatus("saved");
      // what was sent is now the server value; fields changed meanwhile stay in the draft
      setDraft((d) => { const n = { ...d }; for (const k of Object.keys(body)) if (!(k in pending.current)) delete (n as Record<string, unknown>)[k]; return n; });
      setBase((b) => ({ ...(b ?? {}), ...body }));
    } catch (e) {
      pending.current = { ...body, ...pending.current };   // keep it, to try again with the next change
      failed = true; setError(e); setStatus("error");
      fieldErr.current?.(e);
    } finally { busy.current = false; if (!failed && Object.keys(pending.current).length > 0) timer.current = setTimeout(() => void flush(), delay); }
  }, [endpoint, delay, method]);

  const set = useCallback((patch: Partial<P>, now = false) => {
    pending.current = { ...pending.current, ...patch };
    setDraft((d) => ({ ...d, ...patch }));
    setStatus("idle");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), now ? 0 : delay);
  }, [flush, delay]);

  // leaving the screen or the tab: send what is waiting
  useEffect(() => {
    const send = () => {
      if (Object.keys(pending.current).length === 0) return;
      const body = JSON.stringify(method === "PUT" ? { ...(whole.current ?? {}), ...pending.current } : pending.current);
      pending.current = {};
      try { void fetch(`/api/bff/${endpoint.replace(/^\//, "")}`, { method, headers: { "Content-Type": "application/json" }, body, keepalive: true }); } catch { /* nothing more to do */ }
    };
    const hide = () => { if (document.visibilityState === "hidden") send(); };
    window.addEventListener("pagehide", send);
    document.addEventListener("visibilitychange", hide);
    return () => { window.removeEventListener("pagehide", send); document.removeEventListener("visibilitychange", hide); send(); if (timer.current) clearTimeout(timer.current); };
  }, [endpoint, method]);

  const v = data ? ({ ...data, ...(base ?? {}), ...draft } as P) : null;
  useEffect(() => { whole.current = data ? { ...data, ...(base ?? {}) } : null; });
  return { v, set, flush, status, error };
}
