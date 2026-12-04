"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import { defaultHours, type WeekHours } from "@/lib/hours";
import { exampleFaq, exampleText, hasExample, type BizType } from "@/lib/get-started/example-content";
import { useApi } from "../../hooks";
import { useToast } from "../../toast";
import { Alert, Button, ErrorText, Field, Input, Loading } from "../../ui";
import { AddDialog } from "@/components/lawyer/add-dialog";
import { HoursEditor } from "../hours-editor";
import { DemoNotice, ExampleField, useL } from "./kit";
import type { StepSaved } from "./use-onboarding";

export type FieldDef = {
  key: string;                       // the API field; "social.facebook" writes inside the lawyer's `social` object
  label: [string, string];
  hint?: [string, string];
  multiline?: boolean;
  ltr?: boolean;                     // phones, links, e-mail
  required?: boolean;
  placeholder?: [string, string];
};

type Profile = Record<string, unknown>;

export type StepCtx = { type: BizType; name: string; saved?: StepSaved; markDone: () => Promise<void>; setDemo: (add: string[], remove: string[]) => Promise<void>;
  /** The step hands the footer its save: «حفظ والتالي» runs it (true = saved, so the step is marked done) before moving on. Steps that save by themselves register nothing. */
  registerSave: (fn: (() => Promise<SaveResult>) | null) => void };
/** true = saved and complete; "partial" = saved but the step is not complete yet (stays unmarked); false = not saved (the step shows why, and the footer stays). */
export type SaveResult = boolean | "partial";

/** Lets a step's own save run from the footer button «حفظ والتالي». */
export function useStepSave(ctx: StepCtx, save: () => Promise<SaveResult>, enabled = true) {
  const ref = useRef(save);
  useEffect(() => { ref.current = save; });
  const reg = ctx.registerSave;
  useEffect(() => { if (!enabled) return; reg(() => ref.current()); return () => reg(null); }, [reg, enabled]);
}

const getIn = (p: Profile, key: string): string => {
  if (key.startsWith("social.")) return String(((p.social as Record<string, string> | undefined) ?? {})[key.slice(7)] ?? "");
  const v = p[key];
  return typeof v === "string" ? v : v == null ? "" : String(v);
};

/**
 * A compact form over one of the business's existing profile endpoints (partial PATCH): the fields of this step, an «اكتب مثال» button on every field that has an
 * example, optional weekly hours and an FAQ list. Saving remembers which fields still hold example text (and clears it for the ones the owner rewrote).
 */
type FieldsProps = { ctx: StepCtx; endpoint: string; fields: FieldDef[]; hours?: boolean; faqKey?: "faqs" | "faq"; children?: React.ReactNode };
export function FieldsStep(props: FieldsProps) {
  const q = useApi<Profile>(props.endpoint);
  if (!q.data) return q.error ? <ErrorText error={q.error} /> : <Loading variant="detail" />;
  return <FieldsForm {...props} q={q as { data: Profile; reload: () => Promise<unknown> }} />;
}

function FieldsForm({ ctx, endpoint, fields, hours, faqKey, children, q }: FieldsProps & { q: { data: Profile; reload: () => Promise<unknown> } }) {
  const { L, locale } = useL();
  const toast = useToast();
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const [week, setWeek] = useState<WeekHours | null>(null);
  const [faq, setFaq] = useState<{ q: string; a: string }[] | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const data = q.data;

  const val = (k: string) => draft?.[k] ?? getIn(data, k);
  const set = (k: string, v: string) => { setDraft({ ...(draft ?? {}), [k]: v }); };
  const hoursNow = week ?? ((data.workingHours as WeekHours | undefined) ?? {});
  const faqNow = faq ?? (((data[faqKey ?? "faq"] as { q: string; a: string }[] | undefined) ?? []).filter((x) => x && typeof x.q === "string"));
  const demoKeys = new Set(ctx.saved?.demo ?? []);
  const exOf = (k: string) => (hasExample(ctx.type, k) ? exampleText(ctx.type, k, { name: ctx.name, locale }) : null);
  const missing = fields.filter((f) => f.required && !val(f.key).trim());

  const save = async (): Promise<SaveResult> => {
    setErr(null);
    try {
      const body: Record<string, unknown> = {};
      const social: Record<string, string> = { ...((data.social as Record<string, string> | undefined) ?? {}) };
      let touchedSocial = false;
      for (const f of fields) {
        const v = val(f.key).trim();
        if (f.key.startsWith("social.")) { social[f.key.slice(7)] = v; touchedSocial = true; } else body[f.key] = v;
      }
      if (touchedSocial) body.social = social;
      if (hours) body.workingHours = hoursNow;
      if (faqKey) body[faqKey] = faqNow.filter((x) => x.q.trim() && x.a.trim());
      await api(endpoint, { method: "PATCH", body });
      // which fields now hold the example text, which were rewritten
      const add: string[] = [], remove: string[] = [];
      for (const f of fields) { const ex = exOf(f.key); if (!ex) continue; (val(f.key).trim() === ex ? add : remove).push(f.key); }
      if (faqKey) { const ex = exampleFaq(ctx.type, locale); (ex.length && faqNow.length === ex.length && faqNow.every((x, i) => x.q === ex[i].q && x.a === ex[i].a) ? add : remove).push("faq"); }
      await ctx.setDemo(add, remove);
      if (!missing.length) await ctx.markDone();
      setDraft(null); setWeek(null); setFaq(null); await q.reload(); toast(L("اتحفظ", "Saved"));
      return missing.length ? "partial" : true;
    } catch (e) { setErr(e); return false; }
  };
  useStepSave(ctx, save);

  const anyDemo = fields.some((f) => { const ex = exOf(f.key); return ex && demoKeys.has(f.key) && val(f.key) === ex; }) || (faqKey && demoKeys.has("faq"));
  return (
    <div className="space-y-4">
      {anyDemo ? <DemoNotice /> : null}
      {fields.map((f) => (
        <ExampleField key={f.key} label={`${L(f.label[0], f.label[1])}${f.required ? " *" : ""}`} hint={f.hint ? L(f.hint[0], f.hint[1]) : undefined} value={val(f.key)} onChange={(v) => set(f.key, v)}
          example={exOf(f.key)} demo={demoKeys.has(f.key)} multiline={f.multiline} ltr={f.ltr} placeholder={f.placeholder ? L(f.placeholder[0], f.placeholder[1]) : undefined} inputMode={f.ltr ? "text" : undefined} />
      ))}
      {hours ? (
        <Field label={L("مواعيد العمل", "Opening hours")}>
          <div className="space-y-2">
            <HoursEditor value={hoursNow} onChange={(w) => { setWeek(w); }} />
            <Button size="sm" variant="ghost" onClick={() => { setWeek(defaultHours()); }}>{L("استخدم مواعيد مقترحة", "Use suggested hours")}</Button>
          </div>
        </Field>
      ) : null}
      {faqKey ? <FaqEditor type={ctx.type} value={faqNow} onChange={(v) => { setFaq(v); }} /> : null}
      {children}
      {missing.length ? <Alert tone="blue">{L("املا الحقول اللي عليها نجمة (*) عشان الخطوة تتحسب مكتملة.", "Fill the fields marked * so this step counts as complete.")}</Alert> : null}
      <ErrorText error={err} />
    </div>
  );
}

/** Frequently asked questions: rows of question + answer, add / remove, and a button that fills a few example questions. */
export function FaqEditor({ type, value, onChange }: { type: BizType; value: { q: string; a: string }[]; onChange: (v: { q: string; a: string }[]) => void }) {
  const { L, locale } = useL();
  const examples = exampleFaq(type, locale);
  const first = useRef(true);
  useEffect(() => { first.current = false; }, []);
  const [adding, setAdding] = useState(false);
  return (
    <div className="space-y-2">
      <div className="rounded-[14px] bg-amber-50 px-4 py-3 ring-1 ring-amber-300">
        <p className="text-base font-extrabold text-amber-900">{L("الأسئلة الشائعة", "Frequently asked questions")}</p>
        <p className="text-xs font-medium text-amber-800">{L("بتظهر في موقعك وبتساعد زوارك.", "Shown on your website to help visitors.")}</p>
      </div>
      <div className="space-y-2">
        {value.map((x, i) => (
          <div key={i} className="space-y-2 rounded-[14px] bg-surface-2 p-3 ring-1 ring-line">
            <Input value={x.q} placeholder={L("السؤال", "Question")} onChange={(e) => onChange(value.map((v, k) => (k === i ? { ...v, q: e.target.value } : v)))} />
            <Input value={x.a} placeholder={L("الإجابة", "Answer")} onChange={(e) => onChange(value.map((v, k) => (k === i ? { ...v, a: e.target.value } : v)))} />
            <button type="button" onClick={() => onChange(value.filter((_, k) => k !== i))} className="min-h-9 text-xs font-semibold text-red-600">{L("احذف", "Remove")}</button>
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          <Button size="lg" className="!bg-emerald-600 !text-white shadow-[0_10px_26px_-12px_rgba(5,150,105,.9)] ring-4 ring-emerald-500/20 hover:!bg-emerald-700" onClick={() => setAdding(true)}>+ {L("سؤال", "Question")}</Button>
          {examples.length ? <button type="button" onClick={() => onChange(examples)} className="inline-flex min-h-12 items-center rounded-full border-2 border-amber-500 bg-amber-100 px-5 text-sm font-extrabold text-amber-900 shadow-sm transition hover:bg-amber-200 active:scale-[.98]">{L("اكتب أمثلة", "Write examples")}</button> : null}
        </div>
      </div>
      {adding ? <AddDialog title={L("إضافة سؤال", "Add a question")} fields={[
        { key: "q", label: L("السؤال", "Question"), required: true, placeholder: L("مثال: كيف أحجز استشارة؟", "e.g. How do I book a consultation?") },
        { key: "a", label: L("الإجابة", "Answer"), required: true, multiline: true },
      ]} onClose={() => setAdding(false)} onAdd={(x) => { onChange([...value, { q: x.q, a: x.a }]); setAdding(false); }} /> : null}
    </div>
  );
}
