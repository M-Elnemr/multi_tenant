"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";

export type WebPushState = "unsupported" | "off" | "on" | "denied" | "busy";

const b64 = (k: ArrayBuffer | null) => (k ? btoa(String.fromCharCode(...new Uint8Array(k))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") : "");
const key = (s: string) => { const p = s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "="); return Uint8Array.from(atob(p), (c) => c.charCodeAt(0)); };

/** Browser notifications for this person: asks the server for its key (404 = not set up here), subscribes the browser and tells the server. */
export function useWebPush() {
  const [state, setState] = useState<WebPushState>("unsupported");
  useEffect(() => {
    let live = true;
    (async () => {
      if (typeof window === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return;
      try { await api("notifications/web-push/key"); } catch { return; }   // not set up on this server
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (live) setState(Notification.permission === "denied" ? "denied" : sub ? "on" : "off");
    })().catch(() => undefined);
    return () => { live = false; };
  }, []);

  const enable = useCallback(async () => {
    setState("busy");
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setState(perm === "denied" ? "denied" : "off"); return; }
      const { key: k } = await api<{ key: string }>("notifications/web-push/key");
      const reg = await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key(k) }));
      await api("notifications/web-push", { body: { endpoint: sub.endpoint, p256dh: b64(sub.getKey("p256dh")), auth: b64(sub.getKey("auth")) } });
      setState("on");
    } catch { setState("off"); }
  }, []);

  const disable = useCallback(async () => {
    setState("busy");
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (sub) { await api(`notifications/web-push?endpoint=${encodeURIComponent(sub.endpoint)}`, { method: "DELETE" }).catch(() => undefined); await sub.unsubscribe(); }
    } finally { setState("off"); }
  }, []);

  return { state, enable, disable };
}
