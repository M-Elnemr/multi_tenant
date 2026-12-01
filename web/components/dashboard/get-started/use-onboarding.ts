"use client";

import { useCallback } from "react";
import { api } from "@/lib/client";
import { useApi } from "../../hooks";

export type StepSaved = { state?: "done" | "skipped"; demo?: string[] };
export type Onboarding = { dismissed: boolean; completedAt: string | null; active: boolean; steps: Record<string, StepSaved> };

type Patch = { dismissed?: boolean; completed?: boolean; steps?: Record<string, { state?: "done" | "skipped" | ""; demoAdd?: string[]; demoRemove?: string[] }> };

/** What the owner decided in «ابدأ موقعك» (kept on the server, per business): finished / dismissed, skipped or done steps, and which fields still hold example text. */
export function useOnboarding() {
  const q = useApi<Onboarding>("tenant/onboarding");
  const { reload } = q;
  const patch = useCallback(async (body: Patch) => { await api("tenant/onboarding", { method: "PATCH", body }); await reload(); }, [reload]);
  return {
    data: q.data, loading: q.loading, error: q.error, reload,
    setState: (step: string, state: "done" | "skipped" | "") => patch({ steps: { [step]: { state } } }),
    /** Records which fields of a step hold example text right now (add) and which were rewritten by the owner (remove). */
    setDemo: (step: string, add: string[], remove: string[]) => (add.length || remove.length ? patch({ steps: { [step]: { demoAdd: add, demoRemove: remove } } }) : Promise.resolve()),
    dismiss: (on: boolean) => patch({ dismissed: on }),
    complete: (on: boolean) => patch({ completed: on, ...(on ? { dismissed: false } : {}) }),
  };
}
