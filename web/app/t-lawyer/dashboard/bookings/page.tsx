"use client";

import { useState } from "react";
import { api } from "@/lib/client";
import { money } from "@/lib/format";
import { statusTone, type Booking } from "@/lib/lawyer";
import { Page, useAction, useApi, useMe } from "@/components/hooks";
import { useI18n } from "@/components/i18n-provider";
import { Icon } from "@/components/icons";
import { BookingLawyer } from "@/components/lawyer/firm";
import { Menu } from "@/components/overlay";
import { useToast } from "@/components/toast";
import { Chips, SearchBox } from "@/components/dashboard/filters";
import { DateRangePicker, rangeQuery, type DateRange } from "@/components/date-range";
import { BookingSheet } from "@/components/lawyer/booking-sheet";
import { ContactButtons, DateTile, DotsButton, Eyebrow, ListSkeleton, Rise, useIntl } from "@/components/lawyer/kit";
import { Badge, Button, Empty, ErrorText, KpiStrip, PageHeader, Pager, cx } from "@/components/ui";

type Res = Page<Booking> & { counts: { pending: number; approved: number } };

export default function Bookings() {
  const { t, locale, currency } = useI18n();
  const intl = useIntl();
  const toast = useToast();
  const { canWrite } = useMe();
  const write = canWrite("bookings");
  const [status, setStatus] = useState<string[]>(["PENDING"]);
  const [range, setRange] = useState<DateRange>({});
  const [q, setQ] = useState("");
  const [upcoming, setUpcoming] = useState(true);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Booking | null>(null);
  const qs = rangeQuery(new URLSearchParams({ page: String(page), upcoming: String(upcoming) }), range);
  if (status.length) qs.set("status", status.join(","));
  if (q.trim()) qs.set("q", q.trim());
  const { data, loading, error, reload } = useApi<Res>(`lawyer/bookings?${qs}`);
  const meta = useApi<{ practiceAreas: { key: string; nameAr: string; nameEn: string }[] }>("lawyer/meta");
  const areaName = (k: string) => { const a = meta.data?.practiceAreas.find((x) => x.key === k); return a ? (locale === "ar" ? a.nameAr : a.nameEn) : k; };
  const convert = useAction(async (b: Booking) => { await api(`lawyer/bookings/${b.id}/convert-client`, { body: {} }); await reload(); toast(t("lw.bk.converted")); });
  const decide = useAction(async (b: Booking, s: string) => { await api(`lawyer/bookings/${b.id}`, { method: "PUT", body: { status: s, notifyClient: true } }); await reload(); toast(t(`lw.bkToast.${s}`)); });
  const [now] = useState(() => Date.now());
  const filtered = status.length > 0 || q.trim() !== "" || !!range.from || !!range.to;
  return (
    <div className="space-y-4">
      <PageHeader eyebrow={<Eyebrow>{t("lw.eb.office")}</Eyebrow>} title={t("lw.nav.bookings")} subtitle={t("lw.bk.subtitle")} />
      <KpiStrip items={[
        { label: t("lw.bks.PENDING"), value: data?.counts.pending ?? 0, icon: "clock", tone: (data?.counts.pending ?? 0) > 0 ? "amber" : "slate" },
        { label: t("lw.bks.APPROVED"), value: data?.counts.approved ?? 0, icon: "check", tone: "green" },
      ]} />
      <div className="flex flex-wrap items-center gap-2.5 rounded-[18px] bg-surface p-2.5 shadow-card">
        <SearchBox value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder={t("lw.bk.search")} />
        <DateRangePicker future value={range} onChange={(r) => { setRange(r); setPage(1); }} />
        <Chips options={[{ value: "up", label: t("lw.bk.upcomingOnly") }]} value={upcoming ? ["up"] : []} onChange={(v) => { setUpcoming(v.length > 0); setPage(1); }} />
      </div>
      <Chips allLabel={t("orders.allStatuses")} multi options={[
        { value: "PENDING", label: t("lw.bks.PENDING"), count: data?.counts.pending, dot: "#f59e0b" }, { value: "APPROVED", label: t("lw.bks.APPROVED"), count: data?.counts.approved, dot: "#10b981" },
        { value: "DONE", label: t("lw.bks.DONE") }, { value: "DENIED", label: t("lw.bks.DENIED") }, { value: "CANCELLED", label: t("lw.bks.CANCELLED") }, { value: "NO_SHOW", label: t("lw.bks.NO_SHOW") },
      ]} value={status} onChange={(v) => { setStatus(v); setPage(1); }} />
      <ErrorText error={error ?? decide.error ?? convert.error} />
      {loading && !data ? <ListSkeleton /> : data && data.data.length === 0 ? (
        <Empty icon="calendar" title={t("lw.bk.none")} action={filtered ? <Button variant="secondary" onClick={() => { setStatus([]); setQ(""); setRange({}); setPage(1); }}>{t("filter.clearAll")}</Button> : undefined}>{t("lw.bk.noneHint")}</Empty>
      ) : (
        <Rise className="grid gap-3 lg:grid-cols-2">
          {data?.data.map((b) => {
            const d = new Date(b.startsAt);
            const pend = b.status === "PENDING";
            const canClose = write && b.status === "APPROVED" && d.getTime() < now;
            const items = [
              ...(write && (pend || b.status === "APPROVED") ? [{ label: t("lw.bk.move"), icon: "calendar", onSelect: () => setOpen(b) }] : []),
              ...(canClose ? [{ label: t("lw.bks.DONE"), icon: "check", onSelect: () => void decide.run(b, "DONE") }, { label: t("lw.bks.NO_SHOW"), icon: "xcircle", onSelect: () => void decide.run(b, "NO_SHOW"), danger: true }] : []),
            ];
            return (
              <article key={b.id} role="button" tabIndex={0} onClick={() => setOpen(b)} onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) setOpen(b); }} className={cx("relative flex cursor-pointer gap-3.5 overflow-hidden rounded-[18px] bg-surface p-4 shadow-card transition hover:shadow-lift active:scale-[.995] sm:gap-4", pend && "ring-1 ring-amber-500/30")}>
                {pend && <span className="absolute inset-y-0 start-0 w-1 bg-amber-400" aria-hidden />}
                <DateTile date={d} tone={pend ? "amber" : b.status === "APPROVED" ? "emerald" : "slate"} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-[15px] font-semibold text-ink">{b.guestName}</p>
                      <p className="mt-0.5 truncate text-[13px] text-muted tnum">{new Intl.DateTimeFormat(intl, { hour: "numeric", minute: "2-digit" }).format(d)} · {b.serviceName ?? t("lw.bk.session")}{b.priceMinor ? ` · ${money(b.priceMinor, currency, locale)}` : ""}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1"><Badge tone={statusTone[b.status]}>{t(`lw.bks.${b.status}`)}</Badge>
                      {items.length > 0 && <span onClick={(e) => e.stopPropagation()}><Menu items={items} label={t("common.more")} trigger={({ toggle, open }) => <DotsButton onClick={toggle} open={open} label={t("common.more")} />} /></span>}</div>
                  </div>
                  {b.caseType && <p className="mt-2 inline-flex rounded-full bg-surface-2 px-2.5 py-0.5 text-[12px] font-semibold text-ink-2 ring-1 ring-line">{t("lws.caseType")}: {areaName(b.caseType)}</p>}
                  {b.topic && <p className="mt-2.5 line-clamp-3 rounded-[10px] bg-surface-2 px-3 py-2 text-[13px] leading-relaxed text-ink-2">“{b.topic}”</p>}
                  {b.decisionNote && <p className="mt-1.5 text-xs text-muted">{b.decisionNote}</p>}
                  <BookingLawyer bookingId={b.id} assignedTo={b.assignedTo} lawyerName={b.lawyerName} onChanged={() => void reload()} />
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span onClick={(e) => e.stopPropagation()}><ContactButtons phone={b.guestPhone} waText={t("lw.bk.waText", { name: b.guestName, code: b.code })} /></span>
                    <span dir="ltr" className="text-xs text-muted tnum">{b.guestPhone}</span>
                    {write && !b.clientId && (b.status === "PENDING" || b.status === "APPROVED") && <Button size="sm" variant="secondary" loading={convert.loading} onClick={(e) => { e.stopPropagation(); void convert.run(b); }}><Icon name="users" className="h-3.5 w-3.5" />{t("lw.bk.convert")}</Button>}
                    {b.clientId && <a href={`/dashboard/clients/${b.clientId}`} onClick={(e) => e.stopPropagation()} className="text-xs font-semibold text-brand hover:underline">{t("lw.bk.isClient")}</a>}
                    {write && pend && (
                      <span className="ms-auto flex gap-1.5">
                        <Button size="sm" variant="secondary" onClick={(e) => { e.stopPropagation(); setOpen(b); }}>{t("lw.bk.deny")}</Button>
                        <Button size="sm" loading={decide.loading} onClick={(e) => { e.stopPropagation(); void decide.run(b, "APPROVED"); }}><Icon name="check" className="h-3.5 w-3.5" />{t("lw.bk.approve")}</Button>
                      </span>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </Rise>
      )}
      <Pager meta={data?.meta} onPage={setPage} />
      <BookingSheet b={open} write={write} areaName={areaName} onClose={() => setOpen(null)} onChanged={async (m) => { setOpen(null); toast(m); await reload(); }} />
    </div>
  );
}
