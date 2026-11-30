"use client";

import { useState } from "react";
import { api } from "@/lib/client";
import { useApi } from "../../hooks";
import { errText } from "../../dashboard/marketing/kit";
import { useToast } from "../../toast";
import { Alert, Badge, Button, Field, Input, Modal, SecretBox, Select } from "../../ui";
import { type Group, type Paged, PlaceSelect, TypeSelect, useL } from "./kit";

type Result = { created: number; merged: number; rejected: number; found?: number };

function ResultLine({ r }: { r: Result }) {
  const { L } = useL();
  return (
    <Alert tone="green">
      {L(`تمت الإضافة: ${r.created} جديد، ${r.merged} موجود قبل كده`, `Done: ${r.created} new, ${r.merged} already known`)}
      {r.rejected ? L(`، ${r.rejected} اتجاهل (بدون اسم)`, `, ${r.rejected} skipped (no name)`) : ""}
      {r.found != null ? L(` — لقينا ${r.found}`, ` — found ${r.found}`) : ""}
    </Alert>
  );
}

const FIELD_LABEL = (L: (a: string, e: string) => string): Record<string, string> => ({
  name: L("الاسم", "Name"), category: L("التخصص/النشاط", "Category"), phone: L("موبايل", "Phone"), phone2: L("موبايل 2", "Phone 2"), address: L("العنوان", "Address"),
  city: L("المدينة", "City"), governorate: L("المحافظة", "Governorate"), website: L("الموقع", "Website"), facebook: L("فيسبوك", "Facebook"), instagram: L("انستجرام", "Instagram"),
  email: L("الإيميل", "Email"), type: L("النوع", "Type"),
});

/** CSV or Excel: the server guesses which column is which, you can correct it before importing. */
export function ImportFileModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const { L } = useL();
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<{ columns: string[]; mapping: (string | null)[]; fields: string[]; sample: string[][]; rowCount: number } | null>(null);
  const [mapping, setMapping] = useState<(string | null)[]>([]);
  const [typeHint, setTypeHint] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const labels = FIELD_LABEL(L);

  const reset = () => { setFile(null); setPreview(null); setMapping([]); setErr(""); setResult(null); setTypeHint(""); };
  const pick = async (f: File | null) => {
    setFile(f); setPreview(null); setErr(""); setResult(null);
    if (!f) return;
    setBusy(true);
    try {
      const form = new FormData(); form.append("file", f);
      const p = await api<NonNullable<typeof preview>>("platform/outreach/imports/csv/preview", { method: "POST", form });
      setPreview(p); setMapping(p.mapping);
    } catch (e) { setErr(errText(e, L("مقدرتش أقرأ الملف", "Could not read the file"))); } finally { setBusy(false); }
  };
  const run = async () => {
    if (!file) return;
    setBusy(true); setErr("");
    try {
      const form = new FormData(); form.append("file", file); form.append("mapping", JSON.stringify(mapping)); if (typeHint) form.append("typeHint", typeHint);
      const r = await api<Result>("platform/outreach/imports/csv", { method: "POST", form });
      setResult(r); onDone(); toast(L("تم الاستيراد", "Imported"));
    } catch (e) { setErr(errText(e, L("الاستيراد فشل", "Import failed"))); } finally { setBusy(false); }
  };
  const close = () => { reset(); onClose(); };
  return (
    <Modal open={open} onClose={close} title={L("استيراد من ملف Excel أو CSV", "Import from an Excel or CSV file")} wide>
      <div className="space-y-4">
        <Field label={L("الملف (xlsx أو csv، لحد 8 ميجا)", "File (xlsx or csv, up to 8 MB)")}>
          <input type="file" accept=".csv,.xlsx,.txt" className="block min-h-11 w-full text-sm file:me-3 file:min-h-11 file:rounded-[10px] file:border-0 file:bg-brand file:px-4 file:font-semibold file:text-white" onChange={(e) => void pick(e.target.files?.[0] ?? null)} />
        </Field>
        {busy && !preview && <p className="text-sm text-muted">{L("بقرأ الملف…", "Reading the file…")}</p>}
        {preview && (
          <>
            <p className="text-sm text-muted">{L(`${preview.rowCount} صف. راجع كل عمود هيتحط فين:`, `${preview.rowCount} rows. Check where each column goes:`)}</p>
            <div className="space-y-2">
              {preview.columns.map((c, i) => (
                <div key={i} className="grid grid-cols-[1fr_1fr] items-center gap-2">
                  <div className="min-w-0"><p className="truncate text-sm font-semibold text-ink">{c || L(`عمود ${i + 1}`, `Column ${i + 1}`)}</p><p className="truncate text-xs text-muted">{preview.sample[0]?.[i] ?? ""}</p></div>
                  <Select value={mapping[i] ?? ""} onChange={(e) => setMapping((m) => m.map((x, j) => (j === i ? e.target.value || null : x)))} aria-label={c}>
                    <option value="">{L("تجاهل", "Ignore")}</option>
                    {preview.fields.map((f) => <option key={f} value={f}>{labels[f] ?? f}</option>)}
                  </Select>
                </div>
              ))}
            </div>
            <Field label={L("النوع لو الملف مفيهوش عمود نوع", "Type, when the file has no type column")}><TypeSelect value={typeHint} onChange={setTypeHint} allLabel={L("حدده تلقائي", "Detect automatically")} /></Field>
            {!mapping.includes("name") && <Alert tone="amber">{L("اختار أي عمود هو «الاسم»", "Pick which column is the name")}</Alert>}
          </>
        )}
        {err && <Alert>{err}</Alert>}
        {result && <ResultLine r={result} />}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={close}>{result ? L("تمام", "Close") : L("إلغاء", "Cancel")}</Button>
          {!result && <Button onClick={() => void run()} loading={busy && !!preview} disabled={!preview || !mapping.includes("name")}>{L("استيراد", "Import")}</Button>}
        </div>
      </div>
    </Modal>
  );
}

/** Free OpenStreetMap data through the Overpass API. */
export function OsmModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const { L } = useL();
  const [type, setType] = useState("CLINIC"), [place, setPlace] = useState(""), [max, setMax] = useState("300");
  const [busy, setBusy] = useState(false), [err, setErr] = useState(""), [result, setResult] = useState<Result | null>(null);
  const run = async () => {
    setBusy(true); setErr(""); setResult(null);
    try { setResult(await api<Result>("platform/outreach/imports/osm", { method: "POST", body: { type, place, max: Number(max) || 300 } })); onDone(); }
    catch (e) { setErr(errText(e, L("فشل الجلب من الخريطة", "The map import failed"))); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title={L("جلب من OpenStreetMap (مجاني)", "Import from OpenStreetMap (free)")}>
      <div className="space-y-4">
        <p className="text-sm text-muted">{L("بيجيب الأنشطة اللي ليها رقم موبايل مسجل في الخريطة. ممكن ياخد لحد دقيقة. الخريطة بتغطي جزء بس من الأنشطة، فكمّل بمصادر تانية.", "Fetches businesses that have a phone number on the map. It can take up to a minute. The map only covers part of the businesses: add other sources too.")}</p>
        <Field label={L("النوع", "Type")}><TypeSelect value={type} onChange={(v) => setType(v || "CLINIC")} allLabel={L("اختار", "Pick")} /></Field>
        <Field label={L("المكان", "Place")}><PlaceSelect value={place} onChange={setPlace} allLabel={L("اختار المكان", "Pick a place")} /></Field>
        <Field label={L("أقصى عدد", "Maximum")}><Input type="number" inputMode="numeric" min={1} max={1000} value={max} onChange={(e) => setMax(e.target.value)} /></Field>
        {err && <Alert>{err}</Alert>}
        {result && <ResultLine r={result} />}
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>{L("إغلاق", "Close")}</Button><Button onClick={() => void run()} loading={busy} disabled={!place || !type}>{L("ابدأ الجلب", "Start")}</Button></div>
      </div>
    </Modal>
  );
}

type Token = { id: number; name: string; revoked: boolean; createdAt: string; lastUsedAt: string | null };

/** Keys that let an outside tool post rows to the import API. The key is shown once. */
export function TokensModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { L } = useL();
  const list = useApi<Token[]>(open ? "platform/outreach/import-tokens" : null);
  const [name, setName] = useState(""), [secret, setSecret] = useState(""), [err, setErr] = useState("");
  const create = async () => {
    setErr("");
    try { const r = await api<{ token: string }>("platform/outreach/import-tokens", { method: "POST", body: { name } }); setSecret(r.token); setName(""); void list.reload(); }
    catch (e) { setErr(errText(e, L("مقدرتش أعمل مفتاح", "Could not create the key"))); }
  };
  const revoke = async (id: number) => { try { await api(`platform/outreach/import-tokens/${id}`, { method: "DELETE" }); void list.reload(); } catch (e) { setErr(errText(e, L("فشل", "Failed"))); } };
  return (
    <Modal open={open} onClose={() => { setSecret(""); onClose(); }} title={L("مفاتيح الاستيراد", "Import keys")}>
      <div className="space-y-4">
        <p className="text-sm text-muted">{L("لو عندك أداة برّه السيرفر (سكريبت أو برنامج جمع) تقدر تبعت بيانات للمنصة بمفتاح. الأدوات اللي على السيرفر مش محتاجة مفتاح.", "If a tool outside the server (a script or a collector) should send data to the platform, give it a key. The tools on the server do not need one.")}</p>
        <code className="block rounded-[10px] bg-surface-2 p-2 text-xs" dir="ltr">POST /api/v1/platform/outreach/import/batch{"\n"}X-Outreach-Token: …</code>
        <div className="flex gap-2"><Input value={name} placeholder={L("اسم المفتاح (مثلاً: لابتوب)", "Key name (e.g. laptop)")} onChange={(e) => setName(e.target.value)} /><Button onClick={() => void create()}>{L("مفتاح جديد", "New key")}</Button></div>
        {secret && <SecretBox label={L("انسخه دلوقتي: مش هيظهر تاني", "Copy it now: it will not be shown again")} value={secret} />}
        {err && <Alert>{err}</Alert>}
        <ul className="space-y-2">
          {(list.data ?? []).map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-2 rounded-[12px] bg-surface-2 p-3 text-sm">
              <span className="min-w-0"><b className="block truncate">{t.name}</b><span className="text-xs text-muted">{t.lastUsedAt ? L("آخر استخدام ", "Last used ") + new Date(t.lastUsedAt).toLocaleString() : L("لسه ما اتستخدمش", "Never used")}</span></span>
              {t.revoked ? <Badge tone="slate">{L("متلغي", "Revoked")}</Badge> : <Button size="sm" variant="secondary" onClick={() => void revoke(t.id)}>{L("إلغاء المفتاح", "Revoke")}</Button>}
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  );
}

/** Put the selected businesses (or everything matching the filter) into an existing group or a new one. */
export function AddToGroupModal({ open, onClose, count, ids, filter, onDone }: { open: boolean; onClose: () => void; count: number; ids: number[]; filter: Record<string, string> | null; onDone: (groupId: number, added: number) => void }) {
  const { L } = useL();
  const [q, setQ] = useState("");
  const groups = useApi<Paged<Group>>(open ? `platform/outreach/groups?size=100&q=${encodeURIComponent(q)}` : null);
  const [groupId, setGroupId] = useState(""), [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const run = async () => {
    setBusy(true); setErr("");
    try {
      let gid = Number(groupId);
      if (newName.trim()) gid = (await api<{ id: number }>("platform/outreach/groups", { method: "POST", body: { name: newName.trim() } })).id;
      const r = await api<{ added: number }>(`platform/outreach/groups/${gid}/members`, { method: "POST", body: filter ? { filter } : { ids } });
      onDone(gid, r.added); setNewName(""); setGroupId("");
    } catch (e) { setErr(errText(e, L("فشلت الإضافة", "Could not add"))); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title={L(`إضافة ${count} للمجموعة`, `Add ${count} to a group`)}>
      <div className="space-y-4">
        <Field label={L("مجموعة جديدة", "New group")}><Input value={newName} placeholder={L("مثلاً: محامين الزقازيق", "e.g. Lawyers in Zagazig")} onChange={(e) => { setNewName(e.target.value); if (e.target.value) setGroupId(""); }} /></Field>
        <p className="text-center text-xs text-muted">{L("أو اختار مجموعة موجودة", "or pick an existing group")}</p>
        <Input value={q} placeholder={L("ابحث في المجموعات", "Search groups")} onChange={(e) => setQ(e.target.value)} />
        <Select value={groupId} onChange={(e) => { setGroupId(e.target.value); if (e.target.value) setNewName(""); }} aria-label={L("المجموعة", "Group")}>
          <option value="">{L("— اختار —", "— pick —")}</option>
          {(groups.data?.data ?? []).map((g) => <option key={g.id} value={g.id}>{g.name} ({g.members})</option>)}
        </Select>
        {err && <Alert>{err}</Alert>}
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>{L("إلغاء", "Cancel")}</Button><Button onClick={() => void run()} loading={busy} disabled={!groupId && !newName.trim()}>{L("أضف", "Add")}</Button></div>
      </div>
    </Modal>
  );
}
