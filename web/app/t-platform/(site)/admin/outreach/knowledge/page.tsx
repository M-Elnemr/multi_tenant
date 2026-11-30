"use client";

import { useState } from "react";
import { api } from "@/lib/client";
import { useApi } from "@/components/hooks";
import { errText } from "@/components/dashboard/marketing/kit";
import { useToast } from "@/components/toast";
import { Alert, Badge, Button, Empty, ErrorText, Field, Input, Loading, Modal, PageHeader, Section, Tabs, Textarea } from "@/components/ui";
import { TYPES, TypeChips, typeLabel, useL } from "@/components/admin/outreach/kit";

type Doc = { id: number; type: string; title: string; body: string; sort: number; active: boolean };
type Price = { id: number; type: string; labelAr: string; amount: number | null; unitAr: string | null; noteAr: string | null; sort: number; active: boolean };

export default function KnowledgePage() {
  const { L } = useL();
  const toast = useToast();
  const data = useApi<{ docs: Doc[]; prices: Price[] }>("platform/outreach/knowledge");
  const [type, setType] = useState<string>("LAWYER");
  const [doc, setDoc] = useState<Partial<Doc> | null>(null);
  const [price, setPrice] = useState<{ id?: number; label: string; amount: string; unit: string; note: string; active: boolean } | null>(null);
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const docs = (data.data?.docs ?? []).filter((d) => d.type === type), prices = (data.data?.prices ?? []).filter((p) => p.type === type);

  const saveDoc = async () => {
    if (!doc) return; setBusy(true); setErr("");
    try { await api("platform/outreach/knowledge/docs", { method: "POST", body: { ...doc, type } }); setDoc(null); void data.reload(); toast(L("اتحفظ", "Saved")); }
    catch (e) { setErr(errText(e, L("فشل الحفظ", "Could not save"))); } finally { setBusy(false); }
  };
  const savePrice = async () => {
    if (!price) return; setBusy(true); setErr("");
    try { await api("platform/outreach/knowledge/prices", { method: "POST", body: { id: price.id, type, label: price.label, amount: price.amount === "" ? null : Number(price.amount), unit: price.unit, note: price.note, active: price.active } }); setPrice(null); void data.reload(); toast(L("اتحفظ", "Saved")); }
    catch (e) { setErr(errText(e, L("فشل الحفظ", "Could not save"))); } finally { setBusy(false); }
  };
  const del = async (kind: "docs" | "prices", id: number) => { try { await api(`platform/outreach/knowledge/${kind}/${id}`, { method: "DELETE" }); void data.reload(); } catch (e) { toast(errText(e, L("فشل", "Failed")), { tone: "error" }); } };

  return (
    <>
      <PageHeader title={L("معلومات وأسعار المساعد", "Assistant knowledge and prices")} subtitle={L("المساعد بيرد من الكلام ده بس، لكل نوع نشاط لوحده. أي رقم يقوله لازم يكون مكتوب هنا في الأسعار.", "The assistant answers from this only, one type at a time. Every number it says must be written here in the prices.")} />
      <div className="mb-4"><Tabs tabs={TYPES.map((k) => ({ key: k, label: typeLabel(k, L) }))} value={type as (typeof TYPES)[number]} onChange={setType} /></div>
      <ErrorText error={data.error} />
      {data.loading && !data.data ? <Loading variant="cards" /> : (
        <div className="space-y-6">
          <Section title={L("الأسعار (المصدر الوحيد للأرقام)", "Prices (the only source of numbers)")} action={<Button size="sm" onClick={() => { setErr(""); setPrice({ label: "", amount: "", unit: "جنيه", note: "", active: true }); }}>{L("سعر جديد", "Add a price")}</Button>}>
            <div className="space-y-2 p-3 sm:p-4">
              {prices.length === 0 ? <Empty compact>{L("مفيش أسعار: المساعد مش هيذكر أي رقم.", "No prices: the assistant will not state any number.")}</Empty> : prices.map((p) => (
                <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] bg-surface-2 p-3 text-sm">
                  <span className="min-w-0 flex-1"><b className="text-ink">{p.labelAr}</b><span className="block text-xs text-muted">{p.amount != null ? `${p.amount} ${p.unitAr ?? ""}` : L("من غير رقم", "no number")}{p.noteAr ? ` · ${p.noteAr}` : ""}</span></span>
                  {!p.active && <Badge tone="slate">{L("موقوف", "Off")}</Badge>}
                  <span className="flex gap-1"><Button size="sm" variant="secondary" onClick={() => { setErr(""); setPrice({ id: p.id, label: p.labelAr, amount: p.amount == null ? "" : String(p.amount), unit: p.unitAr ?? "", note: p.noteAr ?? "", active: p.active }); }}>{L("تعديل", "Edit")}</Button><Button size="sm" variant="ghost" onClick={() => void del("prices", p.id)}>{L("مسح", "Delete")}</Button></span>
                </div>
              ))}
            </div>
          </Section>
          <Section title={L("المعلومات", "Knowledge")} action={<Button size="sm" onClick={() => { setErr(""); setDoc({ title: "", body: "", active: true }); }}>{L("معلومة جديدة", "Add a document")}</Button>}>
            <div className="space-y-2 p-3 sm:p-4">
              {docs.length === 0 ? <Empty compact>{L("مفيش معلومات لهذا النوع.", "No documents for this type.")}</Empty> : docs.map((d) => (
                <div key={d.id} className="rounded-[12px] bg-surface-2 p-3 text-sm">
                  <div className="flex items-center justify-between gap-2"><b className="text-ink">{d.title}</b>{!d.active && <Badge tone="slate">{L("موقوف", "Off")}</Badge>}</div>
                  <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-xs text-muted" dir="auto">{d.body}</p>
                  <div className="mt-2 flex gap-1"><Button size="sm" variant="secondary" onClick={() => { setErr(""); setDoc(d); }}>{L("تعديل", "Edit")}</Button><Button size="sm" variant="ghost" onClick={() => void del("docs", d.id)}>{L("مسح", "Delete")}</Button></div>
                </div>
              ))}
            </div>
          </Section>
          <TestBox />
        </div>
      )}

      <Modal open={doc !== null} onClose={() => setDoc(null)} title={doc?.id ? L("تعديل معلومة", "Edit document") : L("معلومة جديدة", "New document")}>
        <div className="space-y-4">
          <Field label={L("العنوان", "Title")}><Input value={doc?.title ?? ""} onChange={(e) => setDoc((d) => ({ ...d, title: e.target.value }))} /></Field>
          <Field label={L("النص (اكتب الحقايق بس)", "Text (facts only)")}><Textarea rows={7} value={doc?.body ?? ""} onChange={(e) => setDoc((d) => ({ ...d, body: e.target.value }))} /></Field>
          <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5 accent-[var(--brand)]" checked={doc?.active !== false} onChange={(e) => setDoc((d) => ({ ...d, active: e.target.checked }))} />{L("شغّالة", "Active")}</label>
          {err && <Alert>{err}</Alert>}
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setDoc(null)}>{L("إلغاء", "Cancel")}</Button><Button onClick={() => void saveDoc()} loading={busy} disabled={!doc?.title?.trim() || !doc?.body?.trim()}>{L("حفظ", "Save")}</Button></div>
        </div>
      </Modal>
      <Modal open={price !== null} onClose={() => setPrice(null)} title={price?.id ? L("تعديل سعر", "Edit price") : L("سعر جديد", "New price")}>
        <div className="space-y-4">
          <Field label={L("ده سعر إيه؟", "What is it for?")}><Input value={price?.label ?? ""} onChange={(e) => setPrice((p) => p && { ...p, label: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={L("المبلغ (فاضي = مجاني)", "Amount (empty = free)")}><Input type="number" inputMode="decimal" min={0} step="0.1" value={price?.amount ?? ""} onChange={(e) => setPrice((p) => p && { ...p, amount: e.target.value })} /></Field>
            <Field label={L("الوحدة", "Unit")}><Input value={price?.unit ?? ""} onChange={(e) => setPrice((p) => p && { ...p, unit: e.target.value })} /></Field>
          </div>
          <Field label={L("ملاحظة", "Note")}><Input value={price?.note ?? ""} onChange={(e) => setPrice((p) => p && { ...p, note: e.target.value })} /></Field>
          <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5 accent-[var(--brand)]" checked={price?.active !== false} onChange={(e) => setPrice((p) => p && { ...p, active: e.target.checked })} />{L("شغّال", "Active")}</label>
          {err && <Alert>{err}</Alert>}
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setPrice(null)}>{L("إلغاء", "Cancel")}</Button><Button onClick={() => void savePrice()} loading={busy} disabled={!price?.label.trim()}>{L("حفظ", "Save")}</Button></div>
        </div>
      </Modal>
    </>
  );
}

/** Try what a number with these types would answer, with the same guards, without sending anything. */
function TestBox() {
  const { L } = useL();
  const [types, setTypes] = useState<string[]>(["LAWYER"]), [text, setText] = useState(""), [bot, setBot] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const [res, setRes] = useState<{ text: string; human: boolean; problem: string } | null>(null);
  const run = async () => {
    setBusy(true); setErr(""); setRes(null);
    try { setRes(await api("platform/outreach/assistant/test", { method: "POST", body: { types, text, bot } })); } catch (e) { setErr(errText(e, L("فشلت التجربة", "The test failed"))); } finally { setBusy(false); }
  };
  return (
    <Section title={L("جرّب المساعد", "Try the assistant")}>
      <div className="space-y-3 p-3 sm:p-4">
        <Field label={L("كأنه رقم بالأنواع دي", "As a number with these types")}><TypeChips value={types} onChange={setTypes} /></Field>
        <Field label={L("رسالة من عميل", "A message from a business")}><Textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder={L("مثلاً: بكام الاشتراك؟", "e.g. how much is it?")} /></Field>
        <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5 accent-[var(--brand)]" checked={bot} onChange={(e) => setBot(e.target.checked)} />{L("البوت المجاني بدل الذكاء الاصطناعي (اكتب 1 أو 2 أو 3 أو 4)", "The free bot instead of the AI (type 1, 2, 3 or 4)")}</label>
        {err && <Alert>{err}</Alert>}
        <Button onClick={() => void run()} loading={busy} disabled={types.length === 0 || !text.trim()}>{L("جرّب", "Try")}</Button>
        {res && <div className="space-y-2"><div className="whitespace-pre-wrap rounded-[14px] bg-[#dcf8c6] p-3 text-[13px] text-black" dir="auto">{res.text}</div>{res.human && <Alert tone="amber">{L("هيحوّل المحادثة لشخص.", "It would hand the chat to a person.")}</Alert>}{res.problem && <Alert tone="red">{L("الرد المرفوض بسبب:", "A model answer was rejected because:")} {res.problem}</Alert>}</div>}
      </div>
    </Section>
  );
}
