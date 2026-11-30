"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { useApi } from "@/components/hooks";
import { errText } from "@/components/dashboard/marketing/kit";
import { useToast } from "@/components/toast";
import { Alert, Badge, Button, ErrorText, KpiStrip, Loading, Modal, PageHeader, Pager, Select } from "@/components/ui";
import { type Paged, useL } from "@/components/admin/outreach/kit";
import { CAMPAIGN_TONE, statusText } from "../page";

type Detail = { id: number; name: string; status: string; total: number; sent: number; failed: number; skipped: number; pending: number; message: string | null; template: string; channelName: string; skipReasons: { reason: string; n: number }[] };
type Rec = { id: number; status: string; skipReason: string | null; error: string | null; sentAt: string | null; phone: string; name: string };

export default function CampaignDetail() {
  const { L, locale } = useL();
  const toast = useToast();
  const { id } = useParams<{ id: string }>();
  const c = useApi<Detail>(`platform/outreach/campaigns/${id}`);
  const [status, setStatus] = useState(""), [page, setPage] = useState(1);
  const recs = useApi<Paged<Rec>>(`platform/outreach/campaigns/${id}/recipients?status=${status}&page=${page}&size=25`);
  const [cancel, setCancel] = useState(false), [err, setErr] = useState("");
  const d = c.data;
  const live = d?.status === "RUNNING";
  const { reload: rc } = c; const { reload: rr } = recs;
  useEffect(() => { if (!live) return; const t = setInterval(() => { void rc(); void rr(); }, 5000); return () => clearInterval(t); }, [live, rc, rr]);
  const act = async (what: "pause" | "resume" | "cancel") => {
    setErr("");
    try { await api(`platform/outreach/campaigns/${id}/${what}`, { method: "POST" }); setCancel(false); void rc(); void rr(); toast(what === "pause" ? L("اتوقفت", "Paused") : what === "resume" ? L("كملت", "Resumed") : L("اتلغت", "Cancelled")); }
    catch (e) { setErr(errText(e, L("فشل", "Failed"))); }
  };
  const why = (r: string | null) => ({ ALREADY_MESSAGED: L("اتبعتله قبل كده", "already messaged"), OPTED_OUT: L("طلب التوقف", "asked to stop"), NO_MOBILE: L("مفيش موبايل", "no mobile"), TYPE_MISMATCH: L("نوع مش مناسب للرقم", "type not for this number"), ALREADY_QUEUED: L("في حملة تانية", "in another campaign"), CANCELLED: L("اتلغت", "cancelled"), DUPLICATE_NUMBER: L("رقم مكرر", "duplicate") } as Record<string, string>)[r ?? ""] ?? r ?? "";
  return (
    <>
      <Link href="/admin/outreach/campaigns" className="mb-2 inline-flex min-h-11 items-center text-sm font-semibold text-brand">{L("← الحملات", "← Campaigns")}</Link>
      {!d ? <Loading variant="detail" /> : (
        <>
          <PageHeader title={d.name} badge={<Badge tone={CAMPAIGN_TONE[d.status] ?? "slate"}>{statusText(d.status, L)}</Badge>} subtitle={d.channelName}
            actions={<div className="flex gap-2">
              {d.status === "RUNNING" && <Button variant="secondary" onClick={() => void act("pause")}>{L("إيقاف مؤقت", "Pause")}</Button>}
              {d.status === "PAUSED" && <Button onClick={() => void act("resume")}>{L("كمّل", "Resume")}</Button>}
              {(d.status === "RUNNING" || d.status === "PAUSED") && <Button variant="ghost" onClick={() => setCancel(true)}>{L("إلغاء الحملة", "Cancel")}</Button>}
            </div>} />
          {d.message && <div className="mb-3"><Alert tone="amber">{d.message}</Alert></div>}
          {err && <div className="mb-3"><Alert>{err}</Alert></div>}
          <KpiStrip items={[{ label: L("اتبعت", "Sent"), value: d.sent }, { label: L("مستني", "Waiting"), value: d.pending }, { label: L("فشل", "Failed"), value: d.failed }, { label: L("اتخطى", "Skipped"), value: d.skipped }]} className="mb-4" />
          <div className="mb-4 whitespace-pre-wrap rounded-[16px] bg-surface-2 p-3.5 text-[13px] text-ink" dir="auto">{d.template}</div>
          {d.skipReasons.length > 0 && <ul className="mb-4 space-y-0.5 text-xs text-muted">{d.skipReasons.map((s) => <li key={s.reason}>• {s.n} — {why(s.reason)}</li>)}</ul>}
          <div className="mb-2 max-w-xs"><Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label={L("الحالة", "Status")}>
            <option value="">{L("الكل", "All")}</option><option value="SENT">{L("اتبعت", "Sent")}</option><option value="PENDING">{L("مستني", "Waiting")}</option><option value="FAILED">{L("فشل", "Failed")}</option><option value="SKIPPED">{L("اتخطى", "Skipped")}</option></Select></div>
          <ErrorText error={recs.error} />
          <ul className="divide-y divide-line rounded-[16px] bg-surface ring-1 ring-line">
            {(recs.data?.data ?? []).map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-sm">
                <span className="min-w-0"><b className="block truncate text-ink">{r.name}</b><bdi dir="ltr" className="text-xs text-muted">{r.phone}</bdi></span>
                <span className="text-xs text-muted">{r.status === "SENT" ? <>{L("اتبعت", "Sent")} {r.sentAt ? new Date(r.sentAt).toLocaleTimeString(locale === "ar" ? "ar-EG" : "en-GB", { hour: "2-digit", minute: "2-digit" }) : ""}</> : r.status === "SKIPPED" ? why(r.skipReason) : r.status === "FAILED" ? r.error : L("مستني", "Waiting")}</span>
              </li>
            ))}
          </ul>
          <Pager meta={recs.data?.meta} onPage={setPage} />
        </>
      )}
      <Modal open={cancel} onClose={() => setCancel(false)} title={L("إلغاء الحملة", "Cancel the campaign")}>
        <div className="space-y-4">
          <p className="text-sm text-muted">{L("اللي لسه مستني مش هيتبعتله، وأرقامهم مش هتتحسب إنها اتبعتلها، فتقدر تستخدمها في حملة تانية. اللي اتبعت خلاص فات.", "Those still waiting are not sent anything and their numbers are NOT counted as messaged, so a later campaign can use them. What was already sent stays sent.")}</p>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setCancel(false)}>{L("رجوع", "Back")}</Button><Button variant="danger" onClick={() => void act("cancel")}>{L("ألغي الحملة", "Cancel campaign")}</Button></div>
        </div>
      </Modal>
    </>
  );
}
