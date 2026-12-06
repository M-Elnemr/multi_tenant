"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import { useI18n } from "@/components/i18n-provider";

type Msg = { id: number; role: "user" | "assistant"; content: string; byOwner?: boolean };
const SID_KEY = "lw-chat-sid";

function newSid() { const a = new Uint8Array(16); crypto.getRandomValues(a); return "v" + Array.from(a, (b) => b.toString(16).padStart(2, "0")).join(""); }

/** The numbered choices of the assistant's last message, as tap buttons («2) العنوان والمواعيد» sends «العنوان والمواعيد»). */
function choicesOf(text: string): string[] {
  return text.split("\n").map((l) => /^\s*\d+\)\s*(.+)$/.exec(l)?.[1]?.trim() ?? "").filter(Boolean);
}

/**
 * The chat button of a law office's website: the office's assistant greets the visitor, collects their name, WhatsApp number and the problem, books an appointment or
 * takes a callback request, and hands over to the lawyer on request. The lawyer's own answers appear in the same window. The office can switch it off.
 */
export function LawyerSiteChat() {
  const { t } = useI18n();
  const [on, setOn] = useState(false);
  const [open, setOpen] = useState(false);
  const [sid, setSid] = useState("");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [err, setErr] = useState(false);
  const started = useRef(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let id = "";
    try { id = localStorage.getItem(SID_KEY) ?? ""; if (!id) { id = newSid(); localStorage.setItem(SID_KEY, id); } } catch { id = newSid(); }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the visitor's chat id lives in this browser
    setSid(id);
    api<{ enabled: boolean }>("lawyer/public/chat/config").then((c) => setOn(!!c.enabled)).catch(() => setOn(false));
  }, []);

  const refresh = useCallback(async (id: string) => {
    try { const h = await api<Msg[]>(`lawyer/public/chat/history?sid=${id}`); setMsgs(h); return h; } catch { return null; }
  }, []);

  useEffect(() => {
    if (!open || !sid) return;
    let alive = true;
    (async () => {
      const h = await refresh(sid);
      if (alive && h && h.length === 0 && !started.current) {   // a new visitor: the assistant opens the conversation
        started.current = true;
        try { await api("lawyer/public/chat", { body: { sid, message: "" } }); await refresh(sid); } catch { setErr(true); }
      }
    })();
    const timer = setInterval(() => { if (!document.hidden) void refresh(sid); }, 6000);   // the lawyer's answers show up by themselves
    return () => { alive = false; clearInterval(timer); };
  }, [open, sid, refresh]);

  useEffect(() => { box.current?.scrollTo({ top: box.current.scrollHeight }); }, [msgs, open, waiting]);

  const send = async (raw: string) => {
    const message = raw.trim();
    if (!message || busy || !sid) return;
    setBusy(true); setErr(false); setText("");
    setMsgs((m) => [...m, { id: -Date.now(), role: "user", content: message }]);
    try {
      const r = await api<{ waiting: boolean }>("lawyer/public/chat", { body: { sid, message } });
      setWaiting(!!r.waiting);
      await refresh(sid);
    } catch { setErr(true); } finally { setBusy(false); }
  };

  if (!on) return null;
  const last = [...msgs].reverse().find((m) => m.role === "assistant");
  const choices = last && msgs[msgs.length - 1] === last && !last.byOwner ? choicesOf(last.content) : [];
  return (
    <>
      {open && (
        <div role="dialog" aria-label={t("lwc.title")} className="fixed inset-x-3 bottom-20 z-[70] flex max-h-[min(34rem,calc(100dvh-7rem))] flex-col overflow-hidden rounded-[20px] bg-white text-slate-900 shadow-2xl ring-1 ring-black/10 sm:inset-x-auto sm:start-5 sm:w-[22rem]">
          <div className="flex items-center justify-between gap-3 px-4 py-3 text-white" style={{ background: "var(--c-primary, #14213d)" }}>
            <div className="min-w-0"><p className="truncate text-[15px] font-bold">{t("lwc.title")}</p><p className="text-xs opacity-80">{t("lwc.sub")}</p></div>
            <button type="button" onClick={() => setOpen(false)} aria-label={t("common.close")} className="grid h-9 w-9 place-items-center rounded-full text-xl hover:bg-white/15">×</button>
          </div>
          <div ref={box} className="min-h-[14rem] flex-1 space-y-2 overflow-y-auto bg-slate-50 p-3">
            {msgs.map((m) => (
              <div key={m.id} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                <p dir="auto" className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-[14px] leading-relaxed ${m.role === "user" ? "bg-slate-900 text-white" : "bg-white text-slate-900 ring-1 ring-slate-200"}`}>
                  {m.byOwner && <b className="mb-0.5 block text-[11px] font-semibold text-amber-700">{t("lwc.lawyer")}</b>}{m.content}
                </p>
              </div>
            ))}
            {waiting && <p className="rounded-xl bg-amber-50 px-3 py-2 text-center text-[13px] text-amber-900">{t("lwc.waiting")}</p>}
            {err && <p className="rounded-xl bg-red-50 px-3 py-2 text-center text-[13px] text-red-800">{t("lwc.error")}</p>}
          </div>
          {choices.length > 0 && (
            <div className="flex flex-wrap gap-1.5 border-t border-slate-200 bg-white px-3 py-2">
              {choices.slice(0, 8).map((c) => <button key={c} type="button" disabled={busy} onClick={() => void send(c)} className="min-h-9 rounded-full px-3 text-[13px] font-semibold ring-1 ring-slate-300 hover:bg-slate-100 disabled:opacity-50">{c}</button>)}
            </div>
          )}
          <form className="flex items-center gap-2 border-t border-slate-200 bg-white p-2.5" onSubmit={(e) => { e.preventDefault(); void send(text); }}>
            <input value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder={t("lwc.placeholder")} aria-label={t("lwc.placeholder")} dir="auto" className="min-h-11 min-w-0 flex-1 rounded-full bg-slate-100 px-4 text-[14px] outline-none focus:ring-2 focus:ring-slate-400" />
            <button type="submit" disabled={busy || !text.trim()} className="min-h-11 rounded-full px-4 text-[14px] font-bold text-white disabled:opacity-50" style={{ background: "var(--c-primary, #14213d)" }}>{t("lwc.send")}</button>
          </form>
        </div>
      )}
      <button type="button" onClick={() => setOpen((v) => !v)} aria-label={t("lwc.title")} aria-expanded={open}
        className="fixed bottom-5 start-5 z-[70] flex h-14 items-center gap-2 rounded-full px-5 text-[14px] font-bold text-white shadow-xl transition active:scale-95" style={{ background: "var(--c-primary, #14213d)" }}>
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.3A8 8 0 1 1 21 12Z" /></svg>
        <span className="hidden sm:inline">{t("lwc.title")}</span>
      </button>
    </>
  );
}
