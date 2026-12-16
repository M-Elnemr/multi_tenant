/** The steps of «أهم إعدادات الموقع» per business type, by key (the menu counts what is left without loading the step screens). Keep in step with components/dashboard/get-started/steps.tsx (checked there in development). */
export const STEP_KEYS: Record<string, readonly string[]> = {
  LAWYER: ["address", "identity", "media", "areas", "credentials", "services", "hours", "whatsapp", "booking", "contact", "proof", "google", "design", "connect"],
  CLINIC: ["address", "identity", "media", "doctors", "services", "booking", "schedule", "contact", "website", "design", "directory", "connect"],
  STORE: ["address", "identity", "media", "contact", "policies", "products", "sales", "design", "google", "whatsapp", "connect", "posts"],
  SERVICE: ["address", "identity", "media", "contact", "policies", "services", "design", "google", "whatsapp", "connect", "posts"],
};

/** How many of the steps are done, and how many there are. */
export function stepProgress(type: string | null | undefined, steps: Record<string, { state?: string }> | undefined) {
  const keys = STEP_KEYS[type ?? "STORE"] ?? STEP_KEYS.STORE;
  const done = keys.filter((k) => steps?.[k]?.state === "done").length;
  return { done, total: keys.length, left: keys.length - done };
}
