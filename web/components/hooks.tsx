"use client";

import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "@/lib/client";
import { setMoneyHidden } from "@/lib/format";

export type Page<T> = { data: T[]; meta: { page: number; pageSize: number; total: number; hasNext: boolean } };

/**
 * Fetches a backend path through the BFF. `reload()` re-fetches (call it after mutations). Pass null to skip.
 * State is derived from the latest completed request, so there is no "reset state in an effect" step.
 */
export function useApi<T>(path: string | null) {
  const [tick, setTick] = useState(0);
  const [res, setRes] = useState<{ key: string; data: T | null; error: ApiError | null }>({ key: "", data: null, error: null });
  const key = path === null ? "" : `${path}#${tick}`;

  useEffect(() => {
    if (path === null) return;
    let cancelled = false;
    api<T>(path)
      .then((d) => { if (!cancelled) setRes({ key, data: d, error: null }); })
      .catch((e: ApiError) => { if (!cancelled) setRes((prev) => ({ key, data: prev.data, error: e })); });
    return () => { cancelled = true; };
  }, [path, key]);

  const reload = useCallback(async () => { setTick((t) => t + 1); }, []);
  return { data: path === null ? null : res.data, error: path === null ? null : res.error, loading: path !== null && res.key !== key, reload };
}

/** Runs an async action with loading + error state (for buttons and forms). */
export function useAction<A extends unknown[], R>(fn: (...args: A) => Promise<R>) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const run = useCallback(async (...args: A): Promise<R | undefined> => {
    setLoading(true);
    setError(null);
    try {
      return await fn(...args);
    } catch (e) {
      setError(e);
      return undefined;
    } finally {
      setLoading(false);
    }
  }, [fn]);
  return { run, loading, error, setError };
}

export type Me = { id: string; firstName: string; lastName: string; phone?: string; email?: string; roles: string[]; permissions: string[]; mustChangePassword?: boolean; screens?: Record<string, "READ" | "WRITE"> };

/** A staff member of a business who was not given the "money" screen sees no amounts anywhere (the owner decides). Platform staff and customers are never affected. */
function hideMoneyFor(me: Me | null) {
  const screens = me?.screens ?? {};
  setMoneyHidden(Object.keys(screens).length > 0 && !screens.money);
}

/** The signed-in person as last seen online (cleared on logout), so the dashboard opens with no internet. */
export const ME_KEY = "dash-me";

export function useMe() {
  const [state, setState] = useState<{ me: Me | null; ready: boolean }>({ me: null, ready: false });
  useEffect(() => {
    let alive = true;
    const load = () => {
      api<Me>("auth/me")
        .then((me) => { try { localStorage.setItem(ME_KEY, JSON.stringify(me)); } catch { /* private mode */ } hideMoneyFor(me); if (alive) setState({ me, ready: true }); })
        .catch((e: ApiError) => {
          // no internet: the dashboard keeps working read-only as the person last seen signed in (only a real "signed out" answer signs them out)
          let last: Me | null = null;
          if (e?.code === "NETWORK") { try { last = JSON.parse(localStorage.getItem(ME_KEY) ?? "null"); } catch { last = null; } }
          if (alive) setState({ me: last, ready: true });
        });
    };
    load();
    window.addEventListener("auth:changed", load);
    return () => { alive = false; window.removeEventListener("auth:changed", load); };
  }, []);
  const screens = state.me?.screens ?? {};
  return {
    me: state.me, ready: state.ready, can: (p: string) => !!state.me?.permissions.includes(p),
    /** Can the person open this dashboard screen (or any of these)? Hidden screens are absent from `screens`. */
    canSee: (s: string | string[]) => (Array.isArray(s) ? s : [s]).some((k) => !!screens[k]),
    /** Can the person change data on this screen (or any of these)? False for read-only access. */
    canWrite: (s: string | string[]) => (Array.isArray(s) ? s : [s]).some((k) => screens[k] === "WRITE"),
  };
}
