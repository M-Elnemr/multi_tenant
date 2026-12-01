"use client";

import { useState, type ReactNode } from "react";
import { useI18n } from "../../i18n-provider";
import { Icon } from "../../icons";
import { Alert, Button, Field, Input, Textarea, cx } from "../../ui";

/** Arabic / English chooser for the strings of this module (they live next to the screens that use them). */
export function useL() {
  const { locale } = useI18n();
  return { L: (ar: string, en: string) => (locale === "ar" ? ar : en), locale };
}

/** The big, hard-to-miss button that opens the owner's own site in a new tab, so every change can be seen at once. */
export function SiteButton({ href = "/", label, className }: { href?: string; label?: string; className?: string }) {
  const { L } = useL();
  return (
    <a href={href} target="_blank" rel="noopener noreferrer"
      className={cx("inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[linear-gradient(135deg,#f59e0b,#ef4444)] px-5 text-sm font-bold text-white shadow-[0_8px_24px_-8px_rgba(239,68,68,.6)] ring-2 ring-white/40 transition hover:brightness-110 active:scale-[.98]", className)}>
      <Icon name="eye" className="h-[18px] w-[18px]" />{label ?? L("شاهد موقعك", "See your website")}<Icon name="external" className="h-4 w-4 opacity-80" />
    </a>
  );
}

/** Shown while any text on the step is still example text. */
export function DemoNotice() {
  const { L } = useL();
  return <div data-demo-anchor><Alert tone="amber">{L("ده محتوى تجريبي (مثال). لازم تعدله بكلامك قبل ما تعتمد عليه، لأنه ظاهر لزوارك على الموقع.", "This is example (demo) content. Change it to your own words before you rely on it: your visitors can see it on your website.")}</Alert></div>;
}

/** The little «مثال» badge on a field that still holds the example text. */
export function DemoChip() {
  const { L } = useL();
  return <span data-demo-anchor className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">{L("مثال: عدّله", "Example: edit it")}</span>;
}

/**
 * One input with its «اكتب مثال» button. The button fills the field with the ready example text (when this kind of business has one for it); the field then wears a
 * «مثال» badge until the owner changes the text.
 */
export function ExampleField({ label, hint, value, onChange, example, demo, multiline, ltr, placeholder, maxLength, inputMode }: {
  label: string; hint?: string; value: string; onChange: (v: string) => void; example?: string | null; demo?: boolean; multiline?: boolean; ltr?: boolean; placeholder?: string; maxLength?: number; inputMode?: "text" | "numeric" | "tel" | "url";
}) {
  const { L } = useL();
  const isDemo = demo && !!example && value === example;
  return (
    <Field label={label} hint={hint}>
      <div className="space-y-1.5">
        {multiline
          ? <Textarea rows={4} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} maxLength={maxLength} dir={ltr ? "ltr" : undefined} />
          : <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} maxLength={maxLength} dir={ltr ? "ltr" : undefined} inputMode={inputMode} />}
        <div className="flex min-h-9 flex-wrap items-center justify-between gap-2">
          {example ? <button type="button" onClick={() => onChange(example)} className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-surface-2 px-3 text-xs font-semibold text-ink ring-1 ring-line transition hover:bg-surface"><Icon name="sparkles" className="h-3.5 w-3.5 text-amber-600" />{L("اكتب مثال", "Write an example")}</button> : <span />}
          {isDemo ? <DemoChip /> : null}
        </div>
      </div>
    </Field>
  );
}

/** The frame of one step: its title and hint, the prominent site button, then the step's own content. */
export function StepShell({ title, hint, siteHref, children }: { title: string; hint: string; siteHref?: string; children: ReactNode }) {
  return (
    <section className="rounded-[20px] bg-surface p-4 shadow-card ring-1 ring-line sm:p-6">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-xl font-semibold text-ink">{title}</h2>
          <p className="mt-1 text-sm text-muted">{hint}</p>
        </div>
        <SiteButton href={siteHref} />
      </div>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

/** A Save button that remembers it just saved. */
export function SaveBar({ onSave, saving, saved, disabled, label }: { onSave: () => void; saving: boolean; saved: boolean; disabled?: boolean; label?: string }) {
  const { L } = useL();
  const [clicked, setClicked] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-3 pt-1">
      <Button onClick={() => { setClicked(true); onSave(); }} loading={saving} disabled={disabled}>{label ?? L("حفظ", "Save")}</Button>
      {saved && clicked && !saving ? <span className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-700"><Icon name="check" className="h-4 w-4" />{L("اتحفظ", "Saved")}</span> : null}
    </div>
  );
}
