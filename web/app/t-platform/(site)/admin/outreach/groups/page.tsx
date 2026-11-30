"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { useApi } from "@/components/hooks";
import { errText } from "@/components/dashboard/marketing/kit";
import { useToast } from "@/components/toast";
import { Alert, Badge, Button, Empty, ErrorText, Field, Input, Loading, Modal, PageHeader, Pager, Select, Textarea, cx } from "@/components/ui";
import { type Group, type Paged, SelectionBar, TypeSelect, useL } from "@/components/admin/outreach/kit";

export default function GroupsPage() {
  const { L, locale } = useL();
  const toast = useToast();
  const [q, setQ] = useState(""), [qLive, setQLive] = useState(""), [type, setType] = useState(""), [archived, setArchived] = useState(false), [page, setPage] = useState(1);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [modal, setModal] = useState<"" | "new" | "merge">("");
  useEffect(() => { const t = setTimeout(() => { setQ(qLive); setPage(1); }, 350); return () => clearTimeout(t); }, [qLive]);
  const list = useApi<Paged<Group>>(`platform/outreach/groups?page=${page}&size=30&archived=${archived}&q=${encodeURIComponent(q)}&type=${type}`);
  const groups = list.data?.data ?? [];

  // new group
  const [name, setName] = useState(""), [note, setNote] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const create = async () => {
    setBusy(true); setErr("");
    try { await api("platform/outreach/groups", { method: "POST", body: { name, note } }); setModal(""); setName(""); setNote(""); void list.reload(); toast(L("اتعملت المجموعة", "Group created")); }
    catch (e) { setErr(errText(e, L("مقدرتش أعمل المجموعة", "Could not create the group"))); } finally { setBusy(false); }
  };

  // merge
  const chosen = groups.filter((g) => sel.has(g.id));
  const [target, setTarget] = useState(""), [del, setDel] = useState(false);
  const merge = async () => {
    setBusy(true); setErr("");
    try {
      const r = await api<{ members: number }>(`platform/outreach/groups/${target}/merge`, { method: "POST", body: { sourceIds: chosen.map((g) => g.id).filter((id) => String(id) !== target), deleteSources: del } });
      setModal(""); setSel(new Set()); void list.reload(); toast(L(`اتدمجت: ${r.members} نشاط في المجموعة`, `Merged: ${r.members} businesses in the group`));
    } catch (e) { setErr(errText(e, L("الدمج فشل", "Merge failed"))); } finally { setBusy(false); }
  };

  return (
    <>
      <PageHeader title={L("المجموعات", "Groups")} subtitle={L("كل مجموعة قايمة بتجمعها بإيدك: «محامين الزقازيق»، «عيادات مصر»… افتحها في أي وقت وابعتلها.", "Each group is a list you build by hand: «Lawyers in Zagazig», «Clinics in Egypt»… open it any time and message it.")}
        actions={<Button onClick={() => { setErr(""); setModal("new"); }}>{L("مجموعة جديدة", "New group")}</Button>} />
      <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Input className="col-span-2" value={qLive} placeholder={L("ابحث في المجموعات", "Search groups")} onChange={(e) => setQLive(e.target.value)} />
        <TypeSelect value={type} onChange={(v) => { setType(v); setPage(1); setSel(new Set()); }} allLabel={L("كل الأنواع", "Any type")} />
        <Select value={archived ? "1" : ""} onChange={(e) => { setArchived(e.target.value === "1"); setPage(1); setSel(new Set()); }} aria-label={L("المؤرشف", "Archived")}><option value="">{L("الشغالة", "Active")}</option><option value="1">{L("المؤرشفة (بعد الدمج)", "Archived (after a merge)")}</option></Select>
      </div>
      <ErrorText error={list.error} />
      {list.loading && !list.data ? <Loading variant="cards" /> : groups.length === 0 ? (
        <Empty title={L("مفيش مجموعات", "No groups")}>{L("افتح «العملاء المحتملون» واختار ناس وأضفهم لمجموعة جديدة.", "Open Prospects, select some and add them to a new group.")}</Empty>
      ) : (
        <>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {groups.map((g) => (
              <div key={g.id} className={cx("flex items-start gap-3 rounded-[16px] bg-surface p-3.5 ring-1", sel.has(g.id) ? "ring-brand bg-brand/5" : "ring-line")}>
                <input type="checkbox" aria-label={g.name} className="mt-1 h-5 w-5 shrink-0 accent-[var(--brand)]" checked={sel.has(g.id)} onChange={() => setSel((s) => { const n = new Set(s); if (n.has(g.id)) n.delete(g.id); else n.add(g.id); return n; })} />
                <Link href={`/admin/outreach/groups/${g.id}`} className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-semibold text-ink">{g.name}</p>
                  {g.note && <p className="truncate text-xs text-muted">{g.note}</p>}
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <Badge tone="blue">{L(`${g.members} نشاط`, `${g.members} businesses`)}</Badge>
                    <Badge tone="green">{L(`${g.withPhone} برقم`, `${g.withPhone} with a mobile`)}</Badge>
                    {g.messaged > 0 && <Badge tone="slate">{L(`${g.messaged} اتبعتلهم`, `${g.messaged} messaged`)}</Badge>}
                  </div>
                  <p className="mt-1.5 text-[11px] text-faint">{new Date(g.createdAt).toLocaleDateString(locale === "ar" ? "ar-EG" : "en-GB")}</p>
                </Link>
              </div>
            ))}
          </div>
          <Pager meta={list.data?.meta} onPage={setPage} />
        </>
      )}

      {sel.size > 0 && (
        <SelectionBar>
          <span className="text-sm font-semibold text-ink">{L(`${sel.size} مجموعة مختارة`, `${sel.size} groups selected`)}</span>
          <Button disabled={sel.size < 2} onClick={() => { setErr(""); setTarget(String(chosen[0]?.id ?? "")); setDel(false); setModal("merge"); }}>{L("دمج", "Merge")}</Button>
          <Button variant="ghost" onClick={() => setSel(new Set())}>{L("إلغاء الاختيار", "Clear")}</Button>
          {sel.size < 2 && <span className="text-xs text-muted">{L("اختار مجموعتين على الأقل للدمج", "Pick at least two to merge")}</span>}
        </SelectionBar>
      )}

      <Modal open={modal === "new"} onClose={() => setModal("")} title={L("مجموعة جديدة", "New group")}>
        <div className="space-y-4">
          <Field label={L("الاسم", "Name")}><Input value={name} placeholder={L("مثلاً: عيادات الزقازيق", "e.g. Clinics in Zagazig")} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label={L("ملاحظة (اختياري)", "Note (optional)")}><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          {err && <Alert>{err}</Alert>}
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setModal("")}>{L("إلغاء", "Cancel")}</Button><Button onClick={() => void create()} loading={busy} disabled={!name.trim()}>{L("إنشاء", "Create")}</Button></div>
        </div>
      </Modal>

      <Modal open={modal === "merge"} onClose={() => setModal("")} title={L("دمج المجموعات", "Merge groups")}>
        <div className="space-y-4">
          <p className="text-sm text-muted">{L("كل الأنشطة هتتجمع في مجموعة واحدة (النشاط الموجود في أكتر من مجموعة بيظهر مرة واحدة).", "Every business goes into one group (a business in several of them appears once).")}</p>
          <Field label={L("ادمجهم جوه", "Merge into")}><Select value={target} onChange={(e) => setTarget(e.target.value)}>{chosen.map((g) => <option key={g.id} value={g.id}>{g.name} ({g.members})</option>)}</Select></Field>
          <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5 accent-[var(--brand)]" checked={del} onChange={(e) => setDel(e.target.checked)} />{L("امسح المجموعات التانية بدل ما تتأرشف", "Delete the other groups instead of archiving them")}</label>
          {err && <Alert>{err}</Alert>}
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setModal("")}>{L("إلغاء", "Cancel")}</Button><Button onClick={() => void merge()} loading={busy} disabled={!target}>{L("ادمج", "Merge")}</Button></div>
        </div>
      </Modal>
    </>
  );
}
