"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { useApi } from "@/components/hooks";
import { errText } from "@/components/dashboard/marketing/kit";
import { useToast } from "@/components/toast";
import { Alert, Button, Empty, ErrorText, Field, Input, Loading, Modal, PageHeader, Pager, Select, Textarea } from "@/components/ui";
import { type Paged, type Prospect, PlaceSelect, ProspectRow, SelectionBar, TypeSelect, useL } from "@/components/admin/outreach/kit";
import { SendModal } from "@/components/admin/outreach/send-modal";

type GroupInfo = { id: number; name: string; note: string | null; archived: boolean; members: number };

export default function GroupDetail() {
  const { L } = useL();
  const toast = useToast();
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const info = useApi<GroupInfo>(`platform/outreach/groups/${id}`);
  const [q, setQ] = useState(""), [qLive, setQLive] = useState(""), [type, setType] = useState(""), [place, setPlace] = useState(""), [phone, setPhone] = useState(""), [messaged, setMessaged] = useState("");
  const [page, setPage] = useState(1);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [allMatching, setAllMatching] = useState(false);
  const [modal, setModal] = useState<"" | "rename" | "remove" | "delete" | "send">("");
  const [name, setName] = useState(""), [note, setNote] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  useEffect(() => { const t = setTimeout(() => { setQ(qLive); setPage(1); }, 350); return () => clearTimeout(t); }, [qLive]);

  const filter: Record<string, string> = {};
  if (q) filter.q = q; if (type) filter.type = type; if (place) filter.governorate = place; if (phone) filter.hasPhone = phone; if (messaged) filter.messaged = messaged;
  const list = useApi<Paged<Prospect>>(`platform/outreach/groups/${id}/members?${new URLSearchParams({ ...filter, page: String(page), size: "30" })}`);
  // how many members are dimmed (already messaged) in the whole group, whatever the filters
  const dimmed = useApi<Paged<Prospect>>(`platform/outreach/groups/${id}/members?messaged=true&size=1`);
  const rows = list.data?.data ?? [];
  const total = list.data?.meta.total ?? 0;
  const selectedCount = allMatching ? total : sel.size;
  const pageAll = rows.length > 0 && rows.every((r) => sel.has(r.id));
  const change = (fn: () => void) => { fn(); setPage(1); setSel(new Set()); setAllMatching(false); };
  const toggle = (pid: number) => { setAllMatching(false); setSel((s) => { const n = new Set(s); if (n.has(pid)) n.delete(pid); else n.add(pid); return n; }); };
  const refresh = () => { void list.reload(); void info.reload(); void dimmed.reload(); };

  const rename = async () => {
    setBusy(true); setErr("");
    try { await api(`platform/outreach/groups/${id}`, { method: "PATCH", body: { name, note } }); setModal(""); refresh(); } catch (e) { setErr(errText(e, L("فشل الحفظ", "Could not save"))); } finally { setBusy(false); }
  };
  const remove = async () => {
    setBusy(true); setErr("");
    try {
      const r = await api<{ removed: number }>(`platform/outreach/groups/${id}/members/remove`, { method: "POST", body: allMatching ? { filter } : { ids: [...sel] } });
      setModal(""); setSel(new Set()); setAllMatching(false); refresh(); toast(L(`اتشال ${r.removed} من المجموعة`, `${r.removed} removed from the group`));
    } catch (e) { setErr(errText(e, L("فشل", "Failed"))); } finally { setBusy(false); }
  };
  const del = async () => {
    setBusy(true);
    try { await api(`platform/outreach/groups/${id}`, { method: "DELETE" }); router.push("/admin/outreach/groups"); } catch (e) { setErr(errText(e, L("فشل", "Failed"))); setBusy(false); }
  };

  const g = info.data;
  return (
    <>
      <Link href="/admin/outreach/groups" className="mb-2 inline-flex min-h-11 items-center text-sm font-semibold text-brand">{L("← كل المجموعات", "← All groups")}</Link>
      <PageHeader title={g?.name ?? "…"} subtitle={g ? `${g.note ? g.note + " · " : ""}${L(`${g.members} نشاط`, `${g.members} businesses`)}` : ""}
        actions={<div className="flex gap-2"><Button variant="secondary" onClick={() => { setName(g?.name ?? ""); setNote(g?.note ?? ""); setErr(""); setModal("rename"); }}>{L("تعديل", "Edit")}</Button><Button variant="ghost" onClick={() => { setErr(""); setModal("delete"); }}>{L("مسح المجموعة", "Delete group")}</Button></div>} />
      {(dimmed.data?.meta.total ?? 0) > 0 && <div className="mb-3"><Alert tone="blue">{L(`${dimmed.data?.meta.total} من الأنشطة دي اتبعتلهم رسالة قبل كده (باهتين). الرسالة بتتبعت لكل رقم مرة واحدة بس، فهيتخطوا.`, `${dimmed.data?.meta.total} of these were already messaged (dimmed). A number gets one ad only, so they are skipped.`)}</Alert></div>}

      <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Input className="col-span-2 sm:col-span-3 lg:col-span-2" value={qLive} placeholder={L("ابحث بالاسم أو الرقم", "Search name or phone")} onChange={(e) => setQLive(e.target.value)} />
        <TypeSelect value={type} onChange={(v) => change(() => setType(v))} />
        <PlaceSelect value={place} onChange={(v) => change(() => setPlace(v))} />
        <Select value={phone} onChange={(e) => change(() => setPhone(e.target.value))} aria-label={L("الموبايل", "Mobile")}><option value="">{L("أي رقم", "Any phone")}</option><option value="true">{L("برقم موبايل", "Has a mobile")}</option><option value="false">{L("بدون رقم", "No mobile")}</option></Select>
        <Select value={messaged} onChange={(e) => change(() => setMessaged(e.target.value))} aria-label={L("الرسائل", "Messaged")}><option value="">{L("الكل", "All")}</option><option value="false">{L("لسه ما اتبعتلهمش", "Not messaged yet")}</option><option value="true">{L("اتبعتلهم", "Already messaged")}</option></Select>
      </div>

      <ErrorText error={list.error} />
      {list.loading && !list.data ? <Loading variant="list" /> : rows.length === 0 ? <Empty title={L("مفيش أنشطة هنا", "No businesses here")}>{L("غيّر الفلتر أو أضف أنشطة من «العملاء المحتملون».", "Change the filters or add businesses from Prospects.")}</Empty> : (
        <>
          <div className="mb-2 flex flex-wrap items-center gap-3 text-sm">
            <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="h-5 w-5 accent-[var(--brand)]" checked={pageAll} onChange={() => { setAllMatching(false); setSel(pageAll ? new Set() : new Set(rows.map((r) => r.id))); }} />{L("اختار الصفحة", "Select this page")}</label>
            <span className="text-muted">{L(`${total} نشاط`, `${total} businesses`)}</span>
            {pageAll && total > rows.length && !allMatching && <button className="min-h-11 font-semibold text-brand" onClick={() => setAllMatching(true)}>{L(`اختار كل الـ ${total}`, `Select all ${total}`)}</button>}
          </div>
          <div className="space-y-2">{rows.map((p) => <ProspectRow key={p.id} p={p} checked={allMatching || sel.has(p.id)} onToggle={() => toggle(p.id)} />)}</div>
          <Pager meta={list.data?.meta} onPage={setPage} />
        </>
      )}

      {selectedCount > 0 && (
        <SelectionBar>
          <span className="text-sm font-semibold text-ink">{L(`${selectedCount} مختار`, `${selectedCount} selected`)}</span>
          <Button onClick={() => setModal("send")}>{L("ابعت رسالة", "Send a message")}</Button>
          <Button variant="secondary" onClick={() => { setErr(""); setModal("remove"); }}>{L("شيل من المجموعة", "Remove from group")}</Button>
          <Button variant="ghost" onClick={() => { setSel(new Set()); setAllMatching(false); }}>{L("إلغاء الاختيار", "Clear")}</Button>
        </SelectionBar>
      )}

      <SendModal open={modal === "send"} onClose={() => setModal("")} count={selectedCount} ids={[...sel]} groupId={Number(id)} filter={allMatching ? filter : null}
        onStarted={(cid) => { setModal(""); setSel(new Set()); setAllMatching(false); toast(L("الحملة بدأت", "Campaign started"), { action: { label: L("افتح", "Open"), run: () => router.push(`/admin/outreach/campaigns/${cid}`) } }); refresh(); }} />
      <Modal open={modal === "rename"} onClose={() => setModal("")} title={L("تعديل المجموعة", "Edit group")}>
        <div className="space-y-4">
          <Field label={L("الاسم", "Name")}><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label={L("ملاحظة", "Note")}><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          {err && <Alert>{err}</Alert>}
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setModal("")}>{L("إلغاء", "Cancel")}</Button><Button onClick={() => void rename()} loading={busy} disabled={!name.trim()}>{L("حفظ", "Save")}</Button></div>
        </div>
      </Modal>
      <Modal open={modal === "remove"} onClose={() => setModal("")} title={L("شيل من المجموعة", "Remove from group")}>
        <div className="space-y-4">
          <p className="text-sm text-muted">{L(`هيتشال ${selectedCount} نشاط من المجموعة دي فقط. الأنشطة نفسها هتفضل في «العملاء المحتملون».`, `${selectedCount} businesses leave this group only. They stay in Prospects.`)}</p>
          {err && <Alert>{err}</Alert>}
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setModal("")}>{L("إلغاء", "Cancel")}</Button><Button onClick={() => void remove()} loading={busy}>{L("شيل", "Remove")}</Button></div>
        </div>
      </Modal>
      <Modal open={modal === "delete"} onClose={() => setModal("")} title={L("مسح المجموعة", "Delete group")}>
        <div className="space-y-4">
          <p className="text-sm text-muted">{L("هتتمسح المجموعة بس. الأنشطة وسجل اللي اتبعتله رسالة هيفضلوا زي ما هم.", "Only the group is deleted. The businesses and the record of who was messaged stay as they are.")}</p>
          {err && <Alert>{err}</Alert>}
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setModal("")}>{L("إلغاء", "Cancel")}</Button><Button variant="danger" onClick={() => void del()} loading={busy}>{L("امسح", "Delete")}</Button></div>
        </div>
      </Modal>
    </>
  );
}
