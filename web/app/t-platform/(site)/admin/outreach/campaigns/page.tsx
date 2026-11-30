"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { useApi } from "@/components/hooks";
import { errText } from "@/components/dashboard/marketing/kit";
import { useToast } from "@/components/toast";
import { Alert, Badge, Button, Empty, ErrorText, Input, Loading, PageHeader, Pager, Section } from "@/components/ui";
import { type Paged, useL } from "@/components/admin/outreach/kit";

export type Campaign = { id: number; name: string; status: string; total: number; sent: number; failed: number; skipped: number; message: string | null; createdAt: string; channelName: string };
export const CAMPAIGN_TONE: Record<string, "green" | "amber" | "red" | "blue" | "slate"> = { RUNNING: "blue", PAUSED: "amber", COMPLETED: "green", CANCELLED: "slate" };
type Blocked = { phone: string; reason: string; at: string; name: string | null };

export function statusText(s: string, L: (a: string, e: string) => string) {
  return ({ RUNNING: L("شغالة", "Running"), PAUSED: L("متوقفة", "Paused"), COMPLETED: L("خلصت", "Completed"), CANCELLED: L("ملغية", "Cancelled") } as Record<string, string>)[s] ?? s;
}

export default function CampaignsPage() {
  const { L, locale } = useL();
  const [page, setPage] = useState(1);
  const list = useApi<Paged<Campaign>>(`platform/outreach/campaigns?page=${page}&size=15`);
  const rows = list.data?.data ?? [];
  const running = rows.some((c) => c.status === "RUNNING");
  const { reload } = list;
  useEffect(() => { if (!running) return; const t = setInterval(() => void reload(), 5000); return () => clearInterval(t); }, [running, reload]);
  return (
    <>
      <PageHeader title={L("الحملات", "Campaigns")} subtitle={L("كل حملة بتبدأها بإيدك من مجموعة. الرسالة بتتبعت لكل رقم مرة واحدة بس.", "Each campaign is started by hand from a group. Every number gets one ad only.")} />
      <ErrorText error={list.error} />
      {list.loading && !list.data ? <Loading variant="cards" /> : rows.length === 0 ? <Empty title={L("مفيش حملات", "No campaigns")}>{L("افتح مجموعة، اختار ناس، واضغط «ابعت رسالة».", "Open a group, select people and press Send a message.")}</Empty> : (
        <>
          <ul className="space-y-2">
            {rows.map((c) => {
              const done = c.sent + c.failed;
              const pct = c.total > 0 ? Math.min(100, Math.round((done / c.total) * 100)) : 100;
              return (
                <li key={c.id}>
                  <Link href={`/admin/outreach/campaigns/${c.id}`} className="block rounded-[16px] bg-surface p-3.5 ring-1 ring-line transition hover:bg-surface-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={CAMPAIGN_TONE[c.status] ?? "slate"}>{statusText(c.status, L)}</Badge>
                      <b className="min-w-0 flex-1 truncate text-[15px] text-ink">{c.name}</b>
                      <span className="text-xs text-muted">{new Date(c.createdAt).toLocaleDateString(locale === "ar" ? "ar-EG" : "en-GB")}</span>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} /></div>
                    <p className="mt-1.5 text-xs text-muted">{L(`اتبعت ${c.sent} من ${c.total} · فشل ${c.failed} · اتخطى ${c.skipped} · ${c.channelName}`, `Sent ${c.sent} of ${c.total} · failed ${c.failed} · skipped ${c.skipped} · ${c.channelName}`)}</p>
                    {c.message && <p className="mt-1 text-xs text-amber-700">{c.message}</p>}
                  </Link>
                </li>
              );
            })}
          </ul>
          <Pager meta={list.data?.meta} onPage={setPage} />
        </>
      )}
      <div className="mt-8"><BlockedNumbers /></div>
    </>
  );
}

/** Numbers that never get an ad: everyone already messaged, everyone who said stop, and numbers the admin blocks by hand. */
function BlockedNumbers() {
  const { L, locale } = useL();
  const toast = useToast();
  const [q, setQ] = useState(""), [page, setPage] = useState(1), [phone, setPhone] = useState(""), [err, setErr] = useState("");
  const list = useApi<Paged<Blocked>>(`platform/outreach/suppression?page=${page}&size=15&q=${encodeURIComponent(q)}`);
  const block = async () => {
    setErr("");
    try { await api("platform/outreach/suppression", { method: "POST", body: { phone } }); setPhone(""); void list.reload(); toast(L("اتحظر الرقم", "Number blocked")); }
    catch (e) { setErr(errText(e, L("الرقم مش صحيح", "Not a valid number"))); }
  };
  const reasonText = (r: string) => (r === "SENT" ? L("اتبعتله", "Messaged") : r === "OPT_OUT" ? L("طلب التوقف", "Asked to stop") : L("محظور يدوي", "Blocked by hand"));
  return (
    <Section title={L("الأرقام اللي ما بتستقبلش إعلانات", "Numbers that get no more ads")}>
      <div className="space-y-3 p-3 sm:p-4">
        <div className="grid gap-2 sm:grid-cols-2">
          <Input value={q} placeholder={L("ابحث برقم", "Search a number")} inputMode="tel" onChange={(e) => { setQ(e.target.value); setPage(1); }} />
          <div className="flex gap-2"><Input value={phone} placeholder={L("احظر رقم يدوي", "Block a number by hand")} inputMode="tel" onChange={(e) => setPhone(e.target.value)} /><Button variant="secondary" onClick={() => void block()} disabled={phone.trim().length < 8}>{L("احظر", "Block")}</Button></div>
        </div>
        {err && <Alert>{err}</Alert>}
        <ErrorText error={list.error} />
        <ul className="divide-y divide-line">
          {(list.data?.data ?? []).map((b) => (
            <li key={b.phone} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
              <span className="min-w-0"><bdi dir="ltr" className="font-semibold text-ink">{b.phone}</bdi>{b.name && <span className="ms-2 text-muted">{b.name}</span>}</span>
              <span className="flex items-center gap-2"><Badge tone={b.reason === "SENT" ? "slate" : "amber"}>{reasonText(b.reason)}</Badge><span className="text-xs text-faint">{new Date(b.at).toLocaleDateString(locale === "ar" ? "ar-EG" : "en-GB")}</span></span>
            </li>
          ))}
        </ul>
        <Pager meta={list.data?.meta} onPage={setPage} />
      </div>
    </Section>
  );
}
