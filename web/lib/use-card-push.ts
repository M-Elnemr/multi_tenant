"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";

export type CardPushState = "unsupported" | "needs-install" | "off" | "on" | "denied" | "busy";

const b64 = (k: ArrayBuffer | null) => (k ? btoa(String.fromCharCode(...new Uint8Array(k))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") : "");
const key = (s: string) => { const p = s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "="); return Uint8Array.from(atob(p), (c) => c.charCodeAt(0)); };
const isIos = () => typeof navigator !== "undefined" && /iphone|ipad|ipod/i.test(navigator.userAgent);
const standalone = () => typeof window !== "undefined" && (window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true);

/**
 * The shop's notifications on this phone through the web card, even when the browser is closed (Web Push). It tells the member's card which browser to
 * reach. iPhones only allow it once the card is added to the home screen ("needs-install"). 404 from the server means browser notifications are not set up.
 */
export function useCardPush(serial: string, token: string) {
  const [state, setState] = useState<CardPushState>("unsupported");
  useEffect(() => {
    let live = true;
    (async () => {
      if (typeof window === "undefined" || !serial || !token) return;
      if (isIos() && !standalone() && !("PushManager" in window)) { if (live) setState("needs-install"); return; }
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return;
      try { await api("wallet/web-push/key"); } catch { return; }   // not set up on this server
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (live) setState(Notification.permission === "denied" ? "denied" : sub ? "on" : "off");
    })().catch(() => undefined);
    return () => { live = false; };
  }, [serial, token]);

  const enable = useCallback(async () => {
    setState("busy");
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setState(perm === "denied" ? "denied" : "off"); return; }
      const { key: k } = await api<{ key: string }>("wallet/web-push/key");
      const reg = await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key(k) }));
      await api(`wallet/cards/${serial}/web-push?t=${encodeURIComponent(token)}`, { method: "PUT", body: { endpoint: sub.endpoint, p256dh: b64(sub.getKey("p256dh")), auth: b64(sub.getKey("auth")) } });
      setState("on");
    } catch { setState("off"); }
  }, [serial, token]);

  const disable = useCallback(async () => {
    setState("busy");
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (sub) { await api(`wallet/cards/${serial}/web-push?t=${encodeURIComponent(token)}&endpoint=${encodeURIComponent(sub.endpoint)}`, { method: "DELETE" }).catch(() => undefined); await sub.unsubscribe(); }
    } finally { setState("off"); }
  }, [serial, token]);

  return { state, enable, disable };
}
