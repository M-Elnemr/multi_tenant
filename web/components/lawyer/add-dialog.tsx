"use client";

import { useState } from "react";
import { useFieldErrors } from "@/lib/use-field-errors";
import { useI18n } from "../i18n-provider";
import { Icon } from "../icons";
import { Button, Field, Input, Modal, Textarea } from "../ui";

export type AddField = { key: string; label: string; placeholder?: string; multiline?: boolean; ltr?: boolean; required?: boolean; hint?: string; render?: (value: string, set: (v: string) => void) => React.ReactNode };

/**
 * «Add one» as a small popup: a few fields, the required ones are marked yellow and scrolled to when empty, and the new item is handed back only when it is complete.
 * Used for reviews, FAQ, achievements and qualifications so adding is one focused step instead of an empty row appearing in a long page.
 */
export function AddDialog({ title, intro, fields, initial, onClose, onAdd }: { title: string; intro?: string; fields: AddField[]; initial?: Record<string, string>; onClose: () => void; onAdd: (values: Record<string, string>) => void }) {
  const { locale } = useI18n();
  const fe = useFieldErrors();
  const [v, setV] = useState<Record<string, string>>(() => ({ ...Object.fromEntries(fields.map((f) => [f.key, ""])), ...initial }));
  const need = locale === "ar" ? "الحقل ده مطلوب" : "This field is required";
  const submit = () => {
    const local: Record<string, string | false> = {};
    for (const f of fields) if (f.required) local[f.key] = !(v[f.key] ?? "").trim() && need;
    if (!fe.check(local)) return;
    onAdd(Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x.trim()])));
  };
  return (
    <Modal open onClose={onClose} title={title}>
      <form noValidate onSubmit={(e) => { e.preventDefault(); submit(); }} className="space-y-3">
        {intro ? <p className="rounded-[12px] bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 ring-1 ring-amber-200">{intro}</p> : null}
        {fields.map((f, i) => (
          <Field key={f.key} name={f.key} error={fe.err(f.key)} label={`${f.label}${f.required ? " *" : ""}`} hint={f.hint}>
            {f.render ? f.render(v[f.key] ?? "", (x) => { setV((o) => ({ ...o, [f.key]: x })); fe.clear(f.key); })
              : f.multiline ? <Textarea rows={3} autoFocus={i === 0} placeholder={f.placeholder} value={v[f.key] ?? ""} onChange={(e) => { setV((o) => ({ ...o, [f.key]: e.target.value })); fe.clear(f.key); }} />
              : <Input autoFocus={i === 0} dir={f.ltr ? "ltr" : undefined} placeholder={f.placeholder} value={v[f.key] ?? ""} onChange={(e) => { setV((o) => ({ ...o, [f.key]: e.target.value })); fe.clear(f.key); }} />}
          </Field>
        ))}
        <div className="flex gap-2 pt-1">
          <Button type="submit" size="lg" className="flex-1"><Icon name="check" className="h-4 w-4" />{locale === "ar" ? "إضافة" : "Add"}</Button>
          <Button type="button" variant="secondary" size="lg" onClick={onClose}>{locale === "ar" ? "إلغاء" : "Cancel"}</Button>
        </div>
      </form>
    </Modal>
  );
}
