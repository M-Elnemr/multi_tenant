"use client";

import { useState } from "react";
import { api } from "@/lib/client";
import { useFieldErrors } from "@/lib/use-field-errors";
import { BookingRulesCard } from "@/components/lawyer/booking-rules";
import { ClientMessagesCard } from "@/components/lawyer/client-messages";
import { GoogleBusinessPitch, seoChecks, type SeoFields } from "@/components/lawyer/seo-card";
import { SocialWhyBanner, WhatsAppWhyBanner } from "@/components/lawyer/banners";
import { AddDialog } from "@/components/lawyer/add-dialog";
import { StarRating } from "@/components/lawyer/star-rating";
import { WhatsAppReportCard } from "@/components/lawyer/whatsapp-report";
import { Switch } from "@/components/overlay";
import { useApi } from "../../hooks";
import { Icon } from "../../icons";
import { useToast } from "../../toast";
import { Alert, Button, ErrorText, Field, Input, Loading, Select } from "../../ui";
import { FaqEditor, type StepCtx } from "./fields-step";
import { SaveBar, useL } from "./kit";
import { VisibilityChecklist, type Check } from "./visibility";
import { SeoFixDialog, type FixKey } from "@/components/lawyer/seo-fix-dialogs";
import { useI18n } from "../../i18n-provider";

const link = "inline-flex min-h-11 items-center gap-2 rounded-full bg-surface-2 px-4 text-sm font-semibold text-ink ring-1 ring-line transition hover:bg-surface";

type Row = Record<string, string>;
type Col = { k: string; label: [string, string]; ltr?: boolean; placeholder?: [string, string]; wide?: boolean; req?: boolean };

/** Rows of small inputs with add and remove: achievements, education. Nothing is pre-filled (no invented figures). */
function Rows({ rows, onChange, cols, addLabel }: { rows: Row[]; onChange: (r: Row[]) => void; cols: Col[]; addLabel: string }) {
  const { L } = useL();
  const [adding, setAdding] = useState(false);
  return (
    <div className="space-y-2">
      {rows.map((r, i) => (
        <div key={i} className="grid gap-2 rounded-[14px] bg-surface-2 p-3 ring-1 ring-line sm:grid-cols-3">
          {cols.map((c) => <Input key={c.k} dir={c.ltr ? "ltr" : undefined} value={r[c.k] ?? ""} placeholder={`${L(c.label[0], c.label[1])}${c.placeholder ? ` — ${L(c.placeholder[0], c.placeholder[1])}` : ""}`} onChange={(e) => onChange(rows.map((x, k) => (k === i ? { ...x, [c.k]: e.target.value } : x)))} />)}
          <button type="button" onClick={() => onChange(rows.filter((_, k) => k !== i))} className="min-h-9 text-start text-xs font-semibold text-red-600 sm:col-span-3">{L("احذف", "Remove")}</button>
        </div>
      ))}
      <Button size="lg" className="!bg-emerald-600 !text-white shadow-[0_10px_26px_-12px_rgba(5,150,105,.9)] ring-4 ring-emerald-500/20 hover:!bg-emerald-700" onClick={() => setAdding(true)}>+ {addLabel}</Button>
      {adding ? <AddDialog title={`${L("إضافة", "Add")} ${addLabel}`} fields={cols.map((c) => ({ key: c.k, label: L(c.label[0], c.label[1]), ltr: c.ltr, required: c.req, placeholder: c.placeholder ? L(c.placeholder[0], c.placeholder[1]) : undefined }))}
        onClose={() => setAdding(false)} onAdd={(x) => { onChange([...rows, x]); setAdding(false); }} /> : null}
    </div>
  );
}

type Profile = SeoFields & Record<string, unknown>;

// ---------------------------------------------------------------------------------------------------------------------------- credentials
/** Bar number and level, years of experience, achievements and education: what makes a visitor trust the office. Real facts only; nothing is suggested. */
export function CredentialsStep({ ctx }: { ctx: StepCtx }) {
  const { L } = useL();
  const toast = useToast();
  const q = useApi<Profile>("lawyer/profile");
  const [d, setD] = useState<Record<string, unknown>>({});
  const [saving, setSaving] = useState(false), [saved, setSaved] = useState(false), [err, setErr] = useState<unknown>(null);
  if (!q.data) return q.error ? <ErrorText error={q.error} /> : <Loading variant="detail" />;
  const val = <T,>(k: string, fallback: T) => (k in d ? (d[k] as T) : ((q.data![k] as T | undefined) ?? fallback));
  const set = (k: string, v: unknown) => { setD({ ...d, [k]: v }); setSaved(false); };
  const years = String(val<number | string>("yearsExperience", ""));
  const save = async () => {
    setSaving(true); setErr(null);
    try {
      const body: Record<string, unknown> = { barNumber: val("barNumber", ""), barLevel: val("barLevel", ""), achievements: val<Row[]>("achievements", []).filter((x) => x.value?.trim() && x.label?.trim()), education: val<Row[]>("education", []).filter((x) => x.title?.trim()) };
      if (years.trim() !== "") body.yearsExperience = Number(years.replace(/\D/g, "")) || 0;
      await api("lawyer/profile", { method: "PATCH", body });
      await ctx.markDone(); setD({}); setSaved(true); await q.reload(); toast(L("اتحفظ", "Saved"));
    } catch (e) { setErr(e); } finally { setSaving(false); }
  };
  return (
    <div className="space-y-5">
      <Alert tone="amber"><b>{L("اكتب بياناتك ومؤهلاتك وإنجازاتك بتظهر في موقعك لموكلينك", "Write your details, qualifications and achievements. They show on your website to your clients.")}</b></Alert>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={L("رقم القيد بالنقابة", "Bar registration number")}><Input dir="ltr" value={val("barNumber", "")} onChange={(e) => set("barNumber", e.target.value)} /></Field>
        <Field label={L("درجة القيد", "Bar level")}><Input value={val("barLevel", "")} onChange={(e) => set("barLevel", e.target.value)} placeholder={L("مثال: النقض", "e.g. Cassation")} /></Field>
        <Field label={L("سنين الخبرة", "Years of experience")}><Input dir="ltr" inputMode="numeric" value={years} onChange={(e) => set("yearsExperience", e.target.value.replace(/\D/g, "").slice(0, 2))} /></Field>
      </div>
      <Field label={L("إنجازات بالأرقام", "Achievements in numbers")} hint={L("زي: القيمة «١٢» والوصف «سنة خبرة». بتظهر في موقعك.", "Like value «12» and label «years of experience». Shown on your site.")}>
        <Rows rows={val<Row[]>("achievements", [])} onChange={(r) => set("achievements", r)} addLabel={L("إنجاز", "Achievement")} cols={[{ k: "value", label: ["القيمة", "Value"], ltr: true, req: true }, { k: "label", label: ["الوصف", "Label"], req: true }]} />
      </Field>
      <Field label={L("المؤهلات", "Education")}>
        <Rows rows={val<Row[]>("education", [])} onChange={(r) => set("education", r)} addLabel={L("مؤهل", "Qualification")} cols={[{ k: "title", label: ["المؤهل", "Qualification"], req: true }, { k: "place", label: ["الجهة", "Institution"] }, { k: "year", label: ["السنة", "Year"], ltr: true }]} />
      </Field>
      <ErrorText error={err} />
      <SaveBar onSave={() => void save()} saving={saving} saved={saved} />
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------------------- testimonials + FAQ
type Testimonial = { name: string; text: string; rating: number };
export function ProofStep({ ctx }: { ctx: StepCtx }) {
  const { L } = useL();
  const toast = useToast();
  const q = useApi<Profile>("lawyer/profile");
  const [addReview, setAddReview] = useState(false);
  const [t, setT] = useState<Testimonial[] | null>(null), [faq, setFaq] = useState<{ q: string; a: string }[] | null>(null);
  const [saving, setSaving] = useState(false), [saved, setSaved] = useState(false), [err, setErr] = useState<unknown>(null);
  if (!q.data) return q.error ? <ErrorText error={q.error} /> : <Loading variant="detail" />;
  const tn = t ?? ((q.data.testimonials as Testimonial[] | undefined) ?? []);
  const fq = faq ?? q.data.faq ?? [];
  const save = async () => {
    setSaving(true); setErr(null);
    try {
      await api("lawyer/profile", { method: "PATCH", body: { testimonials: tn.filter((x) => x.name.trim() && x.text.trim()), faq: fq.filter((x) => x.q.trim() && x.a.trim()) } });
      await ctx.markDone(); setT(null); setFaq(null); setSaved(true); await q.reload(); toast(L("اتحفظ", "Saved"));
    } catch (e) { setErr(e); } finally { setSaving(false); }
  };
  return (
    <div className="space-y-5">
      <Field label={L("آراء الموكلين", "Client testimonials")} hint={L("ملحوظة: دي تقييمات هتظهر في موقعك للعملاء.", "Note: these reviews are shown on your website to visitors.")}>
        <div className="space-y-2">
          <p className="rounded-[10px] bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 ring-1 ring-amber-200">{L("ملحوظة: دي تقييمات هتظهر في موقعك للعملاء.", "Note: these reviews are shown on your website to visitors.")}</p>
          {tn.map((x, i) => (
            <div key={i} className="space-y-2 rounded-[14px] bg-surface-2 p-3 ring-1 ring-line">
              <Input value={x.name} placeholder={L("اسم الموكل (أو الأول بس)", "Client name (or first name)")} onChange={(e) => { setT(tn.map((v, k) => (k === i ? { ...v, name: e.target.value } : v))); setSaved(false); }} />
              <div>
                <p className="mb-0.5 text-xs font-semibold text-ink-2">{L("حدد عدد نجوم التقييم", "Choose the number of stars")} <span className="font-normal text-muted">({L("الافتراضي ٥ نجوم", "default 5 stars")})</span></p>
                <StarRating value={x.rating || 5} label={L("عدد النجوم", "Stars")} onChange={(n) => { setT(tn.map((v, k) => (k === i ? { ...v, rating: n } : v))); setSaved(false); }} />
              </div>
              <Input value={x.text} placeholder={L("نص الرأي", "The testimonial")} onChange={(e) => { setT(tn.map((v, k) => (k === i ? { ...v, text: e.target.value } : v))); setSaved(false); }} />
              <button type="button" onClick={() => { setT(tn.filter((_, k) => k !== i)); setSaved(false); }} className="min-h-9 text-xs font-semibold text-red-600">{L("احذف", "Remove")}</button>
            </div>
          ))}
          <Button size="lg" className="!bg-emerald-600 !text-white shadow-[0_10px_26px_-12px_rgba(5,150,105,.9)] ring-4 ring-emerald-500/20 hover:!bg-emerald-700" onClick={() => setAddReview(true)}>+ {L("إضافة تقييم لنفسك يظهر لزوار موقعك", "Add a review for yourself, shown to your website visitors")}</Button>
        </div>
      </Field>
      {addReview ? <AddDialog title={L("إضافة تقييم يظهر لزوار موقعك", "Add a review shown to your website visitors")} initial={{ rating: "5" }}
        intro={L("ملحوظة: دي تقييمات هتظهر في موقعك للعملاء.", "Note: these reviews are shown on your website to visitors.")}
        fields={[
          { key: "name", label: L("اسم الموكل (أو الأول بس)", "Client name (or first name)"), required: true },
          { key: "rating", label: L("حدد عدد نجوم التقييم", "Choose the number of stars"), hint: L("الافتراضي ٥ نجوم", "default 5 stars"), render: (v, set) => <StarRating value={Number(v) || 5} label={L("عدد النجوم", "Stars")} onChange={(n) => set(String(n))} /> },
          { key: "text", label: L("نص الرأي", "The review"), required: true, multiline: true },
        ]}
        onClose={() => setAddReview(false)} onAdd={(x) => { setT([...tn, { name: x.name, text: x.text, rating: Number(x.rating) || 5 }]); setSaved(false); setAddReview(false); }} /> : null}
      <FaqEditor type="LAWYER" value={fq} onChange={(v) => { setFaq(v); setSaved(false); }} />
      <ErrorText error={err} />
      <SaveBar onSave={() => void save()} saving={saving} saved={saved} />
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------------------- Google and the directory
type Domain = { id: string; host: string; verified: boolean; primary: boolean };
/** «الظهور في جوجل والدليل»: the same card as the Website screen (score, place, directory switch, Google review link) plus what the directory needs, ticked or with a link to fix it. */
export function GoogleStep({ ctx }: { ctx: StepCtx }) {
  const { L } = useL();
  const { t } = useI18n();
  const q = useApi<Profile>("lawyer/profile");
  const domains = useApi<Domain[]>("tenant/domains");
  const [fix, setFix] = useState<FixKey | null>(null);
  if (!q.data) return q.error ? <ErrorText error={q.error} /> : <Loading variant="detail" />;
  const p = q.data;
  const verified = (domains.data ?? []).some((x) => x.verified);
  const weak: Partial<Record<string, boolean>> = {
    bio: p.bio.trim().length >= 120, areas: p.practiceAreas.length > 0, areaText: p.practiceAreas.some((a) => a.description.trim().length >= 60),
    faq: p.faq.filter((x) => x.q.trim() && x.a.trim()).length > 0, address: !!p.officeAddress.trim() || !!p.mapUrl.trim(), place: false,
  };
  const checks: Check[] = [
    ...seoChecks(p).map((c): Check => ({ ok: c.ok, weak: !c.ok && !!weak[c.key], label: t(`lw.seo.c.${c.key}`), onFix: () => setFix(c.key as FixKey) })),
    { ok: !!(p.googleReviewUrl ?? "").trim(), label: L("رابط تقييم جوجل", "Google review link"), onFix: () => setFix("review") },
    { ok: p.listedInDirectory !== false, label: L("ظاهر في دليل المحامين", "Shown in the lawyers' directory"), onFix: () => setFix("listed") },
    { ok: verified, label: L("عندك عنوان موقع مفعّل (شرط للدليل)", "You have an active website address (required for the directory)"), fix: { href: "/dashboard/domains", label: L("افتح العناوين", "Open addresses") } },
  ];
  return (
    <div className="space-y-5">
      <VisibilityChecklist title={L("جاهزيتك لجوجل وللدليل", "Your readiness for Google and the directory")} checks={checks} />
      {fix ? <SeoFixDialog k={fix} p={p} onClose={() => setFix(null)} onSaved={() => { setFix(null); void q.reload(); void ctx.markDone(); }} /> : null}
      <GoogleBusinessPitch />
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------------------- booking
export function BookingStep({ ctx }: { ctx: StepCtx }) {
  return <BookingRulesCard write onSaved={() => void ctx.markDone()} />;
}

// ---------------------------------------------------------------------------------------------------------------------------- WhatsApp: connect, daily report, messages to clients
export function WhatsAppStep({ ctx }: { ctx: StepCtx }) {
  const { L } = useL();
  return (
    <div className="space-y-5">
      <WhatsAppWhyBanner />
      <Alert tone="blue">{L("اربط رقم واتساب مكتبك بالـ QR (مجاناً)، وبعدين فعّل التقرير اليومي ورسائل الموكلين. الرسائل ثابتة ومجانية، من رقمك أنت.", "Link your office WhatsApp number with the QR code (free), then turn on the daily report and the client messages. The messages are fixed texts, free, sent from your own number.")}</Alert>
      <WhatsAppReportCard write />
      <ClientMessagesCard write />
      <Button variant="secondary" onClick={() => void ctx.markDone()}>{L("تمام، كمّل", "Done, continue")}</Button>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------------------- ready-made posts
type Library = { connected: boolean; signature: string; items: { id: string; kind: string; seq: number; caption: string; imagePath?: string }[] };
/** «منشورات جاهزة»: the platform posts one prepared post a day (and a reel a week) on the connected Facebook / Instagram page. Needs a connected page, so the switch waits for one. */
export function PostsStep({ ctx }: { ctx: StepCtx }) {
  const { L } = useL();
  const toast = useToast();
  const lib = useApi<Library>("lawyer/social/library");
  const p = useApi<{ postLibrary: boolean }>("lawyer/profile");
  const [busy, setBusy] = useState(false), [err, setErr] = useState<unknown>(null);
  if (!lib.data || !p.data) return lib.error ? <ErrorText error={lib.error} /> : <Loading variant="detail" />;
  const on = p.data.postLibrary;
  const flip = async (v: boolean) => {
    setBusy(true); setErr(null);
    try { await api("lawyer/profile", { method: "PATCH", body: { postLibrary: v } }); await Promise.all([p.reload(), lib.reload()]); await ctx.markDone(); toast(v ? L("اتفعّلت المنشورات الجاهزة", "Ready-made posts are on") : L("اتقفلت المنشورات الجاهزة", "Ready-made posts are off")); } catch (e) { setErr(e); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-4">
      {!lib.data.connected ? (
        <Alert tone="amber">
          <div className="space-y-2">
            <p>{L("لازم تربط صفحة فيسبوك أو إنستجرام الأول، وبعدين فعّل المنشورات.", "Connect a Facebook or Instagram page first, then turn the posts on.")}</p>
            <div className="flex flex-wrap gap-2"><a href="/dashboard/channels?tab=meta" target="_blank" rel="noopener" className={link}><Icon name="chat" className="h-4 w-4" />{L("اربط الصفحة", "Connect the page")}</a><Button variant="secondary" onClick={() => void lib.reload()}>{L("حدّث", "Refresh")}</Button></div>
          </div>
        </Alert>
      ) : null}
      <label className="flex items-center justify-between gap-3 rounded-[14px] bg-surface-2 p-4 ring-1 ring-line">
        <span><b className="block text-ink">{L("نشر منشورات جاهزة على صفحتك", "Publish ready-made posts on your page")}</b><span className="text-sm text-muted">{L("بوست كل يوم وريل كل أسبوع على صفحتك تلقائياً، بتوقيعك (اسمك وتليفونك ورابط الحجز). تقدر تقفلها في أي وقت.", "One post a day and a reel a week on your page, signed with your name, phone and booking link. You can turn it off any time.")}</span></span>
        <Switch disabled={busy || !lib.data.connected} label={L("منشورات جاهزة", "Ready-made posts")} checked={on} onChange={(v) => void flip(v)} />
      </label>
      <p className="text-sm font-semibold text-ink">{L("توقيع المنشورات", "Post signature")}</p>
      <pre className="whitespace-pre-wrap rounded-[12px] bg-surface-2 p-3 font-sans text-[13px] text-ink-2 ring-1 ring-line" dir="rtl">{lib.data.signature.trim()}</pre>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {lib.data.items.slice(0, 4).map((i) => (
          <li key={i.id} className="overflow-hidden rounded-[14px] bg-surface ring-1 ring-line">
            {/* eslint-disable-next-line @next/next/no-img-element -- a prepared post picture */}
            {i.imagePath ? <img src={i.imagePath} alt="" loading="lazy" className="aspect-[4/5] w-full object-cover" /> : null}
            <p className="line-clamp-2 p-2.5 text-xs text-muted">{i.caption.split("\n")[0]}</p>
          </li>
        ))}
      </ul>
      <ErrorText error={err} />
    </div>
  );
}
