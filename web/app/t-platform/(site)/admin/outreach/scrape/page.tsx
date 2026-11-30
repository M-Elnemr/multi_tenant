"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { useApi } from "@/components/hooks";
import { errText } from "@/components/dashboard/marketing/kit";
import { useToast } from "@/components/toast";
import { Alert, Badge, Button, Empty, ErrorText, Field, Input, Loading, PageHeader, Pager, Section, Select, Textarea } from "@/components/ui";
import { type Paged, PlaceSelect, TypeSelect, typeLabel, useL } from "@/components/admin/outreach/kit";

type Job = { id: number; tool: string; query: string; typeHint: string | null; area: string | null; maxResults: number; status: string; found: number; created: number; merged: number; message: string | null; createdAt: string; startedAt: string | null; finishedAt: string | null };
type Health = { configured: boolean; ok: boolean; freeMb?: number; running?: number; queued?: number; error?: string };
const TONE: Record<string, "green" | "amber" | "red" | "blue" | "slate"> = { DONE: "green", RUNNING: "blue", IMPORTING: "blue", QUEUED: "amber", FAILED: "red", CANCELLED: "slate" };

export default function ScrapePage() {
  const { L, locale } = useL();
  const toast = useToast();
  const [page, setPage] = useState(1);
  const jobs = useApi<Paged<Job>>(`platform/outreach/scrape-jobs?page=${page}&size=15`);
  const health = useApi<Health>("platform/outreach/scraper/health");
  const active = (jobs.data?.data ?? []).some((j) => ["RUNNING", "QUEUED", "IMPORTING"].includes(j.status));
  const { reload: reloadJobs } = jobs; const { reload: reloadHealth } = health;
  useEffect(() => { if (!active) return; const t = setInterval(() => { void reloadJobs(); void reloadHealth(); }, 4000); return () => clearInterval(t); }, [active, reloadJobs, reloadHealth]);

  const [tool, setTool] = useState("GMAPS"), [query, setQuery] = useState(""), [urls, setUrls] = useState(""), [type, setType] = useState(""), [place, setPlace] = useState(""), [max, setMax] = useState("100");
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const gm = tool === "GMAPS";
  const run = async () => {
    setBusy(true); setErr("");
    try {
      await api("platform/outreach/scrape-jobs", { method: "POST", body: { tool, query: gm ? query : undefined, urls: gm ? undefined : urls.split(/\s+/).filter(Boolean), typeHint: type || undefined, area: place || undefined, max: Number(max) || 100 } });
      toast(L("بدأ الجمع", "Started")); void reloadJobs(); void reloadHealth();
    } catch (e) { setErr(errText(e, L("مقدرتش أبدأ", "Could not start"))); } finally { setBusy(false); }
  };
  const cancel = async (id: number) => { try { await api(`platform/outreach/scrape-jobs/${id}/cancel`, { method: "POST" }); void reloadJobs(); } catch (e) { toast(errText(e, L("فشل", "Failed")), { tone: "error" }); } };
  const h = health.data;
  const toolName = (t: string) => ({ GMAPS: L("جوجل ماب", "Google Maps"), SCRAPY: L("صفحات دليل (Scrapy)", "Directory pages (Scrapy)"), CRAWLEE: L("متصفح (Crawlee)", "Browser (Crawlee)") } as Record<string, string>)[t] ?? t;

  return (
    <>
      <PageHeader title={L("جمع البيانات", "Scrape jobs")} subtitle={L("بتشغّل أدوات مجانية على السيرفر وتحط النتيجة في «العملاء المحتملون». مفيش حاجة بتتبعت.", "Runs free tools on the server and puts the results in Prospects. Nothing is sent.")} />
      {h && !h.configured && <div className="mb-4"><Alert tone="amber">{L("أداة الجمع لسه مش متظبطة على السيرفر (SCRAPER_SECRET). كلم المطور.", "The scraper is not set up on this server yet (SCRAPER_SECRET).")}</Alert></div>}
      {h && h.configured && !h.ok && <div className="mb-4"><Alert tone="red">{L("أداة الجمع مش شغالة دلوقتي.", "The scraper is not running right now.")} {h.error}</Alert></div>}
      {h?.ok && <p className="mb-3 text-xs text-muted">{L(`الذاكرة المتاحة على السيرفر: ${h.freeMb} ميجا. شغلانة المتصفح بتحتاج 450 على الأقل، وبتتأجل لو أقل عشان الموقع نفسه ما يتأثرش.`, `Free memory on the server: ${h.freeMb} MB. Browser jobs need at least 450 and are refused below that so the site itself is never affected.`)}</p>}

      <Section title={L("شغلانة جديدة", "New job")}>
        <div className="space-y-4 p-4 sm:p-5">
          <Field label={L("الأداة", "Tool")} hint={gm ? L("أغنى مصدر للأرقام. بيدور في جوجل ماب (ضد شروطهم: كمية قليلة).", "The richest source of phones. Searches Google Maps (against their terms: keep it small).") : tool === "SCRAPY" ? L("بيقرا صفحات دليل عامة (HTML عادي) ويحترم robots.txt.", "Reads public directory pages (plain HTML) and obeys robots.txt.") : L("متصفح حقيقي للصفحات اللي بتحتاج جافاسكريبت وصفحات فيسبوك العامة (من غير تسجيل دخول). أبطأ وأتقل.", "A real browser for JavaScript pages and public Facebook pages (no login). Slower and heavier.")}>
            <Select value={tool} onChange={(e) => setTool(e.target.value)}><option value="GMAPS">{toolName("GMAPS")}</option><option value="SCRAPY">{toolName("SCRAPY")}</option><option value="CRAWLEE">{toolName("CRAWLEE")}</option></Select>
          </Field>
          {gm ? (
            <Field label={L("اكتب اللي بتدور عليه", "What to search for")} hint={L("مثال: محامي في الزقازيق", "Example: lawyer in Zagazig")}><Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="محامي في الزقازيق" /></Field>
          ) : (
            <Field label={L("عناوين الصفحات (واحد في كل سطر، لحد 10)", "Page addresses (one per line, up to 10)")}><Textarea rows={4} dir="ltr" value={urls} onChange={(e) => setUrls(e.target.value)} placeholder="https://…" /></Field>
          )}
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label={L("النوع", "Type")}><TypeSelect value={type} onChange={setType} allLabel={L("حدده تلقائي", "Detect automatically")} /></Field>
            <Field label={L("المكان (لو الصفحة مفيهاش مكان)", "Place (when a row has none)")}><PlaceSelect value={place} onChange={setPlace} allLabel={L("—", "—")} /></Field>
            <Field label={gm ? L("أقصى عدد نتائج", "Max results") : L("أقصى عدد صفحات", "Max pages")}><Input type="number" inputMode="numeric" min={1} max={gm ? 500 : 100} value={max} onChange={(e) => setMax(e.target.value)} /></Field>
          </div>
          {err && <Alert>{err}</Alert>}
          <div className="flex justify-end"><Button onClick={() => void run()} loading={busy} disabled={!h?.configured || (gm ? query.trim().length < 3 : !urls.trim())}>{L("ابدأ", "Start")}</Button></div>
        </div>
      </Section>

      <div className="mt-6">
        <Section title={L("الشغلانات", "Jobs")} action={<Link href="/admin/outreach" className="text-sm font-semibold text-brand">{L("العملاء المحتملون ←", "Prospects →")}</Link>}>
          <div className="p-3 sm:p-4">
            <ErrorText error={jobs.error} />
            {jobs.loading && !jobs.data ? <Loading variant="list" /> : (jobs.data?.data ?? []).length === 0 ? <Empty compact>{L("لسه مفيش شغلانات", "No jobs yet")}</Empty> : (
              <ul className="space-y-2">
                {(jobs.data?.data ?? []).map((j) => (
                  <li key={j.id} className="rounded-[14px] bg-surface-2 p-3.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={TONE[j.status] ?? "slate"}>{j.status === "DONE" ? L("خلص", "Done") : j.status === "RUNNING" ? L("شغال", "Running") : j.status === "IMPORTING" ? L("بيحفظ", "Saving") : j.status === "FAILED" ? L("فشل", "Failed") : j.status === "CANCELLED" ? L("اتلغى", "Cancelled") : L("مستني", "Queued")}</Badge>
                      <b className="text-sm text-ink">{toolName(j.tool)}</b>
                      {j.typeHint && <Badge tone="slate">{typeLabel(j.typeHint, L)}</Badge>}
                      <span className="ms-auto text-xs text-muted">{new Date(j.createdAt).toLocaleString(locale === "ar" ? "ar-EG" : "en-GB")}</span>
                    </div>
                    <p className="mt-1.5 break-words text-sm text-ink" dir="auto">{j.query}</p>
                    <p className="mt-1 text-xs text-muted">{j.status === "DONE" ? L(`لقينا ${j.found}: ${j.created} جديد، ${j.merged} موجود قبل كده`, `Found ${j.found}: ${j.created} new, ${j.merged} already known`) : j.status === "RUNNING" ? L(`لقينا لحد دلوقتي ${j.found}…`, `${j.found} found so far…`) : j.message ?? ""}</p>
                    {["RUNNING", "QUEUED"].includes(j.status) && <div className="mt-2"><Button size="sm" variant="secondary" onClick={() => void cancel(j.id)}>{L("إيقاف", "Stop")}</Button></div>}
                  </li>
                ))}
              </ul>
            )}
            <Pager meta={jobs.data?.meta} onPage={setPage} />
          </div>
        </Section>
      </div>
    </>
  );
}
