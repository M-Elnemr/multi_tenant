"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { rapi } from "@/lib/resume/client";
import { useTr } from "@/lib/resume/use-tr";
import type { Settings, Texts } from "@/lib/resume/types";
import { AreaField, Btn, errorText, fieldErrors, SelectField, Spinner, TextField, useDebounced, useToast } from "@/components/resume/ui";
import { ImagePicker } from "@/components/resume/content";

const FIELDS = ["general", "tech", "design", "business", "marketing", "creative", "engineering", "health", "education"];

/** First-run guide: the essentials in three short steps, each saved as the person moves on. Everything can be changed later from the dashboard. */
export function Wizard() {
  const { tr } = useTr();
  const toast = useToast();
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [s, setS] = useState<Settings | null>(null);
  const [t, setT] = useState<Texts | null>(null);
  const [addr, setAddr] = useState("");
  const [avail, setAvail] = useState<null | { available: boolean; reason?: string }>(null);
  const [busy, setBusy] = useState(false);
  const [fe, setFe] = useState<Record<string, string>>({});
  const check = useDebounced(addr, 400);
  useEffect(() => { rapi<Settings>("me/profile").then((x) => { setS(x); setAddr(x.username); return rapi<Texts>(`me/profile/texts/${x.primaryLang}`); }).then(setT).catch((e) => toast(errorText(tr, e), true)); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!s || !check || check === s.username) { setAvail(null); return; } let live = true; rapi<{ available: boolean; reason?: string }>(`me/profile/username-check?u=${encodeURIComponent(check)}`).then((r) => live && setAvail(r)).catch(() => {}); return () => { live = false; }; }, [check, s]);
  if (!s || !t) return <div className="rs-auth-form"><Spinner /></div>;
  const total = 3;
  const next = async () => {
    setBusy(true); setFe({});
    try {
      if (step === 1) { setT(await rapi<Texts>(`me/profile/texts/${s.primaryLang}`, { method: "PUT", body: { fullName: t.fullName, headline: t.headline, location: t.location } })); setS(await rapi<Settings>("me/profile", { method: "PUT", body: { field: s.field } })); }
      if (step === 2) { setT(await rapi<Texts>(`me/profile/texts/${s.primaryLang}`, { method: "PUT", body: { summary: t.summary } })); setS(await rapi<Settings>("me/profile", { method: "PUT", body: { avatarFileId: s.avatarFileId } })); }
      if (step === 3) { if (addr !== s.username) await rapi("me/profile/username", { body: { username: addr } }); await rapi("me/profile", { method: "PUT", body: { onboarded: true } }); router.push("/employee/dashboard"); return; }
      setStep(step + 1);
    } catch (e) { setFe(fieldErrors(tr, e)); toast(errorText(tr, e), true); }
    setBusy(false);
  };
  const origin = typeof window === "undefined" ? "" : window.location.host;
  return (
    <div className="rs-auth-form" style={{ minHeight: "100dvh" }}>
      <div className="rs-auth-box" style={{ width: "min(34rem, 100%)" }}>
        <div className="rs-spread"><Link href="/employee" className="rs-logo" style={{ color: "var(--rs-ink)" }}><span className="rs-logo-mark">R</span>{tr("lp.brand")}</Link><Link href="/employee/dashboard" className="rs-btn rs-btn-quiet rs-btn-sm">{tr("wiz.skip")}</Link></div>
        <div><div className="rs-bar" aria-hidden="true"><i style={{ width: `${(step / total) * 100}%` }} /></div><p className="rs-hint">{tr("wiz.step", { n: step, total })} · {tr(`wiz.s${step}`)}</p></div>
        <div><h1 className="rs-h1">{tr("wiz.title")}</h1><p className="rs-sub">{tr(`wiz.s${step}Text`)}</p></div>
        <section className="rs-card rs-stack">
          {step === 1 && <>
            <TextField label={tr("prof.fullName")} value={t.fullName} onChange={(v) => setT({ ...t, fullName: v })} error={fe.fullName} />
            <TextField label={tr("prof.headline")} value={t.headline} onChange={(v) => setT({ ...t, headline: v })} hint={tr("auth.headlineHint")} error={fe.headline} />
            <TextField label={tr("prof.location")} value={t.location} onChange={(v) => setT({ ...t, location: v })} placeholder={tr("wiz.location")} optional />
            <SelectField label={tr("prof.field")} value={s.field} onChange={(v) => setS({ ...s, field: v })} options={FIELDS.map((f) => ({ value: f, label: tr(`field.${f}`) }))} />
          </>}
          {step === 2 && <>
            <AreaField label={tr("prof.summary")} value={t.summary} onChange={(v) => setT({ ...t, summary: v })} rows={7} max={4000} optional />
            <ImagePicker label={tr("prof.photo")} kind="AVATAR" fileId={s.avatarFileId} onChange={(id) => setS({ ...s, avatarFileId: id })} round />
          </>}
          {step === 3 && <>
            <div className="rs-row" style={{ flexWrap: "nowrap", alignItems: "flex-start" }}><span dir="ltr" style={{ paddingTop: ".7rem", color: "var(--rs-mute)", whiteSpace: "nowrap", fontSize: ".9rem" }}>{origin}/employee/</span><div style={{ flex: 1 }}><TextField label={tr("web.address")} value={addr} onChange={(v) => setAddr(v.toLowerCase())} dir="ltr" error={fe.username} hint={tr("web.addressHint")} max={30} /></div></div>
            {addr !== s.username && avail && <span className={`rs-badge ${avail.available ? "rs-badge-ok" : "rs-badge-bad"}`} style={{ justifySelf: "start" }}>{avail.available ? tr("web.available") : avail.reason ? tr(`err.${avail.reason}`) : tr("web.taken")}</span>}
          </>}
        </section>
        <div className="rs-spread">
          <Btn variant="quiet" disabled={step === 1} onClick={() => setStep(step - 1)}>{tr("c.back")}</Btn>
          <Btn variant="ember" busy={busy} disabled={step === 3 && addr !== s.username && avail?.available === false} onClick={next}>{step === total ? tr("wiz.finish") : tr("c.next")}</Btn>
        </div>
      </div>
    </div>
  );
}
