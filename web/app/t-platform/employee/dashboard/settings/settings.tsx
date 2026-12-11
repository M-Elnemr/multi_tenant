"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { rapi } from "@/lib/resume/client";
import { useTr } from "@/lib/resume/use-tr";
import type { Account } from "@/lib/resume/types";
import { Btn, errorText, fieldErrors, SelectField, TextField, useToast } from "@/components/resume/ui";
import { useAccount } from "../shell";

export function SettingsPage() {
  const { tr } = useTr();
  const toast = useToast();
  const router = useRouter();
  const acc = useAccount();
  const [name, setName] = useState(acc.fullName);
  const [lang, setLang] = useState(acc.lang);
  const [verified, setVerified] = useState(acc.verified);
  const [pw, setPw] = useState({ currentPassword: "", newPassword: "" });
  const [fe, setFe] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [del, setDel] = useState("");
  const run = async (k: string, fn: () => Promise<void>) => { setBusy(k); setFe({}); try { await fn(); } catch (e) { setFe(fieldErrors(tr, e)); toast(errorText(tr, e), true); } setBusy(""); };
  return (
    <div className="rs-stack" style={{ gap: "1.25rem", maxWidth: "44rem" }}>
      <header><h1 className="rs-h1">{tr("acc.title")}</h1></header>
      <section className="rs-card rs-stack">
        <h2 className="rs-h2" style={{ margin: 0 }}>{tr("acc.profile")}</h2>
        <TextField label={tr("auth.fullName")} value={name} onChange={setName} error={fe.fullName} />
        <TextField label={tr("auth.email")} value={acc.email} onChange={() => {}} dir="ltr" />
        <SelectField label={tr("auth.lang")} value={lang} onChange={(v) => setLang(v as Account["lang"])} options={[{ value: "ar", label: tr("c.lang.ar") }, { value: "en", label: tr("c.lang.en") }]} />
        <div><Btn variant="primary" busy={busy === "acc"} onClick={() => run("acc", async () => { await rapi("me/account", { method: "PUT", body: { fullName: name, lang } }); toast(tr("c.saved")); router.refresh(); })}>{tr("c.save")}</Btn></div>
      </section>
      {acc.mailEnabled && (
        <section className="rs-card rs-stack">
          <h2 className="rs-h2" style={{ margin: 0 }}>{tr("acc.verify")}</h2>
          <p style={{ margin: 0 }}><span className={`rs-badge ${verified ? "rs-badge-ok" : "rs-badge-warn"}`}>{verified ? tr("acc.verified") : tr("acc.notVerified")}</span></p>
          {!verified && <div><Btn busy={busy === "ver"} onClick={() => run("ver", async () => { await rapi("me/resend-verification", { method: "POST" }); toast(tr("acc.sent")); setVerified(false); })}>{tr("acc.resend")}</Btn></div>}
        </section>
      )}
      <section className="rs-card rs-stack">
        <h2 className="rs-h2" style={{ margin: 0 }}>{tr("acc.password")}</h2>
        <TextField label={tr("acc.current")} type="password" value={pw.currentPassword} onChange={(v) => setPw({ ...pw, currentPassword: v })} error={fe.currentPassword} autoComplete="current-password" dir="ltr" />
        <TextField label={tr("acc.new")} type="password" value={pw.newPassword} onChange={(v) => setPw({ ...pw, newPassword: v })} error={fe.newPassword} hint={tr("auth.passwordHint")} autoComplete="new-password" dir="ltr" />
        <div><Btn variant="primary" busy={busy === "pw"} disabled={!pw.currentPassword || !pw.newPassword} onClick={() => run("pw", async () => { await rapi("me/password", { body: pw }); setPw({ currentPassword: "", newPassword: "" }); toast(tr("acc.changed")); })}>{tr("c.save")}</Btn></div>
      </section>
      <section className="rs-card rs-stack" style={{ borderColor: "color-mix(in srgb, var(--rs-bad) 35%, var(--rs-line))" }}>
        <h2 className="rs-h2" style={{ margin: 0, color: "var(--rs-bad)" }}>{tr("acc.danger")}</h2>
        <p className="rs-hint" style={{ margin: 0 }}>{tr("acc.dangerText")}</p>
        <TextField label={tr("acc.deletePassword")} type="password" value={del} onChange={setDel} error={fe.password} dir="ltr" autoComplete="current-password" />
        <div><Btn variant="danger" busy={busy === "del"} disabled={!del} onClick={() => run("del", async () => { await rapi("me/delete", { body: { password: del } }); router.push("/employee"); })}>{tr("acc.deleteBtn")}</Btn></div>
      </section>
    </div>
  );
}
