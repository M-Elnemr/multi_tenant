"use client";

import { useEffect } from "react";

/** Counts one real visit (browsers that run scripts). The page content itself never depends on it. */
export function ViewBeacon({ username }: { username: string }) {
  useEffect(() => { fetch(`/api/resume/public/profiles/${username}/view`, { method: "POST", keepalive: true }).catch(() => {}); }, [username]);
  return null;
}
