"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useApi } from "@/components/hooks";
import { useToast } from "@/components/toast";
import { Button, Empty, ErrorText, Input, KpiStrip, Loading, PageHeader, Pager, Select } from "@/components/ui";
import { type Paged, type Prospect, PlaceSelect, ProspectRow, SelectionBar, TypeSelect, useL } from "@/components/admin/outreach/kit";
import { AddToGroupModal, ImportFileModal, OsmModal, TokensModal } from "@/components/admin/outreach/import-tools";
import { SendModal } from "@/components/admin/outreach/send-modal";

type Stats = { prospects: number; withPhone: number; messaged: number; optedOut: number; groups: number };

export default function ProspectsPage() {
  const { L } = useL();
  const toast = useToast();
  const router = useRouter();
  const [q, setQ] = useState(""), [qLive, setQLive] = useState("");
  const [type, setType] = useState(""), [place, setPlace] = useState(""), [phone, setPhone] = useState(""), [messaged, setMessaged] = useState("");
  const [page, setPage] = useState(1);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [allMatching, setAllMatching] = useState(false);
  const [modal, setModal] = useState<"" | "file" | "osm" | "keys" | "group" | "send">("");

  useEffect(() => { const t = setTimeout(() => { setQ(qLive); setPage(1); }, 350); return () => clearTimeout(t); }, [qLive]);
  const filter: Record<string, string> = {};
  if (q) filter.q = q; if (type) filter.type = type; if (place) filter.governorate = place; if (phone) filter.hasPhone = phone; if (messaged) filter.messaged = messaged;
  const qs = new URLSearchParams({ ...filter, page: String(page), size: "30" }).toString();
  const list = useApi<Paged<Prospect>>(`platform/outreach/prospects?${qs}`);
  const stats = useApi<Stats>("platform/outreach/stats");
  const rows = list.data?.data ?? [];
  const total = list.data?.meta.total ?? 0;

  const changeFilter = (fn: () => void) => { fn(); setPage(1); setSel(new Set()); setAllMatching(false); };
  const toggle = (id: number) => { setAllMatching(false); setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; }); };
  const pageAll = rows.length > 0 && rows.every((r) => sel.has(r.id));
  const selectedCount = allMatching ? total : sel.size;
  const refresh = () => { void list.reload(); void stats.reload(); };

  return (
    <>
      <PageHeader title={L("العملاء المحتملون", "Prospects")} subtitle={L("كل الأنشطة اللي جمعناها: محامين، عيادات، متاجر، خدمات. اجمعهم في مجموعات وابعتلهم يدوي.", "Every business collected: lawyers, clinics, shops, services. Group them, then message them by hand.")}
        actions={<Link href="/admin/outreach/groups" className="inline-flex min-h-11 items-center rounded-[10px] bg-surface-2 px-4 text-sm font-semibold text-ink">{L("المجموعات", "Groups")}</Link>} />
      <KpiStrip items={[
        { label: L("إجمالي", "Total"), value: stats.data?.prospects ?? "—" }, { label: L("برقم موبايل", "With a mobile"), value: stats.data?.withPhone ?? "—" },
        { label: L("اتبعتلهم", "Messaged"), value: stats.data?.messaged ?? "—" }, { label: L("المجموعات", "Groups"), value: stats.data?.groups ?? "—" },
      ]} className="mb-4" />

      <div className="mb-4 flex flex-wrap gap-2">
        <Button onClick={() => setModal("file")}>{L("استيراد ملف Excel / CSV", "Import Excel / CSV")}</Button>
        <Button variant="secondary" onClick={() => setModal("osm")}>{L("من الخريطة (OpenStreetMap)", "From the map (OpenStreetMap)")}</Button>
        <Link href="/admin/outreach/scrape" className="inline-flex min-h-11 items-center rounded-[10px] bg-surface-2 px-4 text-sm font-semibold text-ink">{L("جمع من جوجل ماب / مواقع", "Scrape Google Maps / sites")}</Link>
        <Button variant="ghost" onClick={() => setModal("keys")}>{L("مفاتيح الاستيراد", "Import keys")}</Button>
      </div>

      <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Input className="col-span-2 sm:col-span-3 lg:col-span-2" value={qLive} placeholder={L("ابحث بالاسم أو الرقم أو التخصص", "Search name, phone or category")} onChange={(e) => setQLive(e.target.value)} />
        <TypeSelect value={type} onChange={(v) => changeFilter(() => setType(v))} />
        <PlaceSelect value={place} onChange={(v) => changeFilter(() => setPlace(v))} />
        <Select value={phone} onChange={(e) => changeFilter(() => setPhone(e.target.value))} aria-label={L("الموبايل", "Mobile")}><option value="">{L("أي رقم", "Any phone")}</option><option value="true">{L("برقم موبايل", "Has a mobile")}</option><option value="false">{L("بدون رقم", "No mobile")}</option></Select>
        <Select value={messaged} onChange={(e) => changeFilter(() => setMessaged(e.target.value))} aria-label={L("الرسائل", "Messaged")}><option value="">{L("الكل", "All")}</option><option value="false">{L("لسه ما اتبعتلهمش", "Not messaged yet")}</option><option value="true">{L("اتبعتلهم", "Already messaged")}</option></Select>
      </div>

      <ErrorText error={list.error} />
      {list.loading && !list.data ? <Loading variant="list" /> : rows.length === 0 ? (
        <Empty title={L("مفيش نتائج", "No prospects")}>{L("استورد ملف أو اجلب من الخريطة عشان تبدأ.", "Import a file or pull from the map to start.")}</Empty>
      ) : (
        <>
          <div className="mb-2 flex flex-wrap items-center gap-3 text-sm">
            <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="h-5 w-5 accent-[var(--brand)]" checked={pageAll} onChange={() => { setAllMatching(false); setSel(pageAll ? new Set() : new Set(rows.map((r) => r.id))); }} />{L("اختار الصفحة", "Select this page")}</label>
            <span className="text-muted">{L(`${total} نتيجة`, `${total} results`)}</span>
            {pageAll && total > rows.length && !allMatching && <button className="min-h-11 font-semibold text-brand" onClick={() => setAllMatching(true)}>{L(`اختار كل الـ ${total} نتيجة`, `Select all ${total} matching`)}</button>}
          </div>
          <div className="space-y-2">{rows.map((p) => <ProspectRow key={p.id} p={p} checked={allMatching || sel.has(p.id)} onToggle={() => toggle(p.id)} />)}</div>
          <Pager meta={list.data?.meta} onPage={(p) => setPage(p)} />
        </>
      )}

      {selectedCount > 0 && (
        <SelectionBar>
          <span className="text-sm font-semibold text-ink">{L(`${selectedCount} مختار`, `${selectedCount} selected`)}</span>
          <Button onClick={() => setModal("group")}>{L("أضف لمجموعة", "Add to a group")}</Button>
          <Button variant="secondary" onClick={() => setModal("send")}>{L("ابعت رسالة", "Send a message")}</Button>
          <Button variant="ghost" onClick={() => { setSel(new Set()); setAllMatching(false); }}>{L("إلغاء الاختيار", "Clear")}</Button>
        </SelectionBar>
      )}

      <ImportFileModal open={modal === "file"} onClose={() => setModal("")} onDone={refresh} />
      <OsmModal open={modal === "osm"} onClose={() => setModal("")} onDone={refresh} />
      <TokensModal open={modal === "keys"} onClose={() => setModal("")} />
      <SendModal open={modal === "send"} onClose={() => setModal("")} count={selectedCount} ids={[...sel]} filter={allMatching ? filter : null}
        onStarted={(cid) => { setModal(""); setSel(new Set()); setAllMatching(false); toast(L("الحملة بدأت", "Campaign started"), { action: { label: L("افتح", "Open"), run: () => router.push(`/admin/outreach/campaigns/${cid}`) } }); refresh(); }} />
      <AddToGroupModal open={modal === "group"} onClose={() => setModal("")} count={selectedCount} ids={[...sel]} filter={allMatching ? filter : null}
        onDone={(gid, added) => { setModal(""); setSel(new Set()); setAllMatching(false); toast(L(`اتضاف ${added} للمجموعة`, `${added} added to the group`), { action: { label: L("افتح", "Open"), run: () => router.push(`/admin/outreach/groups/${gid}`) } }); }} />
    </>
  );
}
