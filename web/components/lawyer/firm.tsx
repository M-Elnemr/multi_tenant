"use client";

import { useState } from "react";
import { api } from "@/lib/client";
import { money } from "@/lib/format";
import { useAction, useApi, useMe } from "@/components/hooks";
import { useI18n } from "@/components/i18n-provider";
import { Icon } from "@/components/icons";
import { Alert, Avatar, Button, Empty, ErrorText, Field, Input, Loading, PageHeader, SecretBox, cx } from "@/components/ui";
import { ConfirmDialog, Menu, Sheet } from "@/components/overlay";
import { PhoneInput } from "@/components/inputs";
import { useToast } from "@/components/toast";
import { localPhone } from "@/lib/phone";
import { Eyebrow } from "@/components/lawyer/kit";

export type FirmLawyer = { userId: string; firstName: string; lastName: string; phone: string; userStatus: string; owner: boolean; money: "HIDDEN" | "READ" | "WRITE"; caseCount: number; clientCount: number };
type Seat = { chargedNow: boolean; vatPercent: number; seatPriceMinor: number; seatVatMinor: number; interval: string; currency: string; remainingDays: number; periodDays?: number; netMinor: number; vatMinor: number; totalMinor: number };
type Status = { lawyers: number; planCode: string | null; nextSeat: Seat };
type Level = "HIDDEN" | "READ" | "WRITE";

/** The owner's own list of the office's lawyers (null for everyone else: only the owner can hand work over). */
export function useFirmLawyers() {
  const { can } = useMe();
  const owner = can("legal.firm.manage");
  const r = useApi<FirmLawyer[]>(owner ? "lawyer/firm/lawyers" : null);
  return { lawyers: r.data ?? [], owner, loading: r.loading, reload: r.reload };
}

const fullName = (l: { firstName: string; lastName: string }) => `${l.firstName} ${l.lastName}`.trim();

/**
 * Who works on this case / client: the owner picks any number of the office's lawyers (the owner included) and saves; everyone else only sees the names.
 * `path` is e.g. "lawyer/cases/{id}"; the answer of PUT {path}/lawyers is the new list.
 */
export function LawyerAssign({ path, current, onSaved }: { path: string; current: { id: string; name: string }[]; onSaved: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const { lawyers, owner } = useFirmLawyers();
  const [picked, setPicked] = useState<string[] | null>(null);
  const ids = picked ?? current.map((c) => c.id);
  const save = useAction(async () => { await api(`${path}/lawyers`, { method: "PUT", body: { userIds: ids } }); setPicked(null); onSaved(); toast(t("firm.assigned")); });
  if (!owner) {
    if (current.length === 0) return null;
    return <p className="flex flex-wrap items-center gap-2 text-[13px] text-muted"><Icon name="users" className="h-4 w-4" />{t("firm.workingOn")}: {current.map((c) => <span key={c.id} className="rounded-full bg-surface-2 px-2.5 py-1 font-semibold text-ink ring-1 ring-line">{c.name}</span>)}</p>;
  }
  if (lawyers.length < 2) return null;   // a one-lawyer office has nothing to hand over
  const toggle = (id: string) => setPicked(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
  const dirty = picked !== null && (picked.length !== current.length || picked.some((x) => !current.some((c) => c.id === x)));
  return (
    <section className="rounded-[16px] bg-surface p-4 ring-1 ring-line">
      <p className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-ink"><Icon name="users" className="h-4 w-4 text-muted" />{t("firm.assignTitle")}</p>
      <div className="flex flex-wrap gap-2">
        {lawyers.map((l) => {
          const on = ids.includes(l.userId);
          return (
            <button key={l.userId} type="button" onClick={() => toggle(l.userId)} aria-pressed={on} className={cx("inline-flex min-h-10 items-center gap-2 rounded-full px-3.5 text-[13px] font-semibold ring-1 transition", on ? "bg-ink text-surface ring-ink" : "bg-surface-2 text-ink-2 ring-line hover:ring-line-strong")}>
              {on && <Icon name="check" className="h-3.5 w-3.5" />}{fullName(l)}{l.owner ? ` (${t("firm.you")})` : ""}
            </button>
          );
        })}
      </div>
      {dirty && <div className="mt-3 flex items-center gap-3"><Button size="sm" onClick={() => void save.run()} loading={save.loading}>{t("common.save")}</Button><button type="button" className="text-[13px] font-semibold text-muted" onClick={() => setPicked(null)}>{t("common.cancel")}</button></div>}
      <ErrorText error={save.error} />
    </section>
  );
}

const LEVELS: Level[] = ["HIDDEN", "READ", "WRITE"];

function MoneyPicker({ value, onChange }: { value: Level; onChange: (l: Level) => void }) {
  const { t } = useI18n();
  return (
    <div role="radiogroup" aria-label={t("staff.money.title")} className="inline-flex overflow-hidden rounded-[10px] text-xs font-semibold ring-1 ring-line-strong">
      {LEVELS.map((l) => <button key={l} type="button" role="radio" aria-checked={value === l} onClick={() => onChange(l)} className={cx("px-3 py-2 transition", value === l ? (l === "HIDDEN" ? "bg-ink text-surface" : l === "READ" ? "bg-amber-500 text-white" : "bg-emerald-600 text-white") : "bg-surface text-ink-2 hover:bg-surface-2")}>{t(`staff.money.${l}`)}</button>)}
    </div>
  );
}

/** The new page «محامو المكتب»: add lawyers under the office, choose whether each sees money, remove them. Owner only. */
export default function FirmLawyersPage() {
  const { t, locale } = useI18n();
  const toast = useToast();
  const list = useApi<FirmLawyer[]>("lawyer/firm/lawyers");
  const status = useApi<Status>("lawyer/firm/status");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ firstName: "", lastName: "", phone: "", money: "HIDDEN" as Level });
  const [pin, setPin] = useState<{ pin: string; name: string; sent: boolean } | null>(null);
  const [charge, setCharge] = useState<{ total: number; days: number; currency: string } | null>(null);
  const [del, setDel] = useState<FirmLawyer | null>(null);
  const add = useAction(async () => {
    const r = await api<{ activationPin?: string; sentOnWhatsApp?: boolean; seatCharge?: { amountMinor: number; prorateDays: number; currency: string } | null }>("lawyer/firm/lawyers", { body: form });
    setPin(r.activationPin ? { pin: r.activationPin, name: form.firstName, sent: !!r.sentOnWhatsApp } : null);
    setCharge(r.seatCharge ? { total: r.seatCharge.amountMinor, days: r.seatCharge.prorateDays, currency: r.seatCharge.currency } : null);
    setOpen(false); setForm({ firstName: "", lastName: "", phone: "", money: "HIDDEN" });
    await Promise.all([list.reload(), status.reload()]); toast(t("firm.added"));
  });
  const setMoney = useAction(async (l: FirmLawyer, money: Level) => { await api(`lawyer/firm/lawyers/${l.userId}`, { method: "PUT", body: { money } }); await list.reload(); toast(t("auto.saved")); });
  const pinFor = useAction(async (l: FirmLawyer) => { const r = await api<{ activationPin: string; sentOnWhatsApp?: boolean }>(`lawyer/firm/lawyers/${l.userId}/pin`, { body: {} }); setPin({ pin: r.activationPin, name: l.firstName, sent: !!r.sentOnWhatsApp }); });
  const remove = useAction(async (l: FirmLawyer) => { const r = await api<{ casesWithoutLawyer: number }>(`lawyer/firm/lawyers/${l.userId}`, { method: "DELETE" }); setDel(null); await Promise.all([list.reload(), status.reload()]); toast(r.casesWithoutLawyer > 0 ? t("firm.removedOrphans", { n: r.casesWithoutLawyer }) : t("firm.removed")); });
  const s = status.data;
  const startAdd = () => setOpen(true);
  const seat = s?.nextSeat;
  const cur = seat?.currency ?? "EGP";
  if (list.loading && !list.data) return <Loading />;
  return (
    <>
      <PageHeader eyebrow={<Eyebrow>{t("lw.eb.setup")}</Eyebrow>} title={t("firm.title")} subtitle={t("firm.subtitle")} stats={list.data ? [{ label: t("firm.title"), value: list.data.length }] : undefined} actions={<Button onClick={startAdd}><Icon name="plus" className="h-4 w-4" />{t("firm.add")}</Button>} />
      {pin && <div className="mb-5 max-w-xl"><SecretBox label={t("staff.pinFor", { name: pin.name })} value={pin.pin} /><p className="mt-2 text-[13px] text-muted">{pin.sent ? t("firm.pinSent") : t("firm.pinHow")}</p></div>}
      <ErrorText error={list.error ?? pinFor.error ?? remove.error ?? setMoney.error} />
      {charge && <div className="mb-5 max-w-3xl"><Alert tone="amber"><b>{t("firm.charged", { total: money(charge.total, charge.currency, locale), days: charge.days })}</b><br />{t("firm.chargedBody")}</Alert></div>}
      <div className="grid gap-3 lg:grid-cols-2">
        {(list.data ?? []).map((l) => (
          <article key={l.userId} className="rounded-[20px] bg-surface p-4 shadow-card ring-1 ring-line">
            <div className="flex items-start gap-3">
              <Avatar name={fullName(l)} className="h-11 w-11 text-sm" />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-display text-[1.05rem] font-semibold text-ink">{fullName(l)}{l.owner ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">{t("firm.owner")}</span> : l.userStatus === "INVITED" ? <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-semibold text-sky-800">{t("firm.notYet")}</span> : null}</p>
                <p dir="ltr" className="text-start text-[13px] text-muted tnum">{localPhone(l.phone)}</p>
                <p className="mt-1 text-[13px] text-ink-2">{t("firm.counts", { cases: l.caseCount, clients: l.clientCount })}</p>
              </div>
              {!l.owner && (
                <Menu label={l.firstName} trigger={({ toggle }) => <button type="button" onClick={toggle} aria-label={l.firstName} className="grid h-9 w-9 place-items-center rounded-[10px] text-muted transition hover:bg-surface-2 hover:text-ink pointer-coarse:h-11 pointer-coarse:w-11"><Icon name="more" className="h-5 w-5" /></button>}
                  items={[{ label: t("staff.newPin"), icon: "lock", onSelect: () => void pinFor.run(l) }, "divider", { label: t("common.delete"), icon: "close", danger: true, onSelect: () => setDel(l) }]} />
              )}
            </div>
            {!l.owner && (
              <div className="mt-3 border-t border-line pt-3">
                <p className="mb-1.5 text-[12.5px] font-semibold text-muted">{t("staff.money.title")}</p>
                <MoneyPicker value={l.money} onChange={(m) => void setMoney.run(l, m)} />
              </div>
            )}
          </article>
        ))}
      </div>
      {list.data && list.data.length <= 1 && <div className="mt-4 max-w-3xl"><Empty icon="users" action={<Button onClick={startAdd}>{t("firm.add")}</Button>}>{t("firm.empty")}</Empty></div>}
      <div className="mt-5 max-w-3xl space-y-3"><Alert tone="blue">{t("firm.explain")}</Alert>{s && seat && <p className="text-[13px] text-muted">{t("firm.planLine", { n: s.lawyers, seat: money(seat.seatPriceMinor, cur, locale), vat: String(seat.vatPercent) })}</p>}</div>

      <Sheet open={open} onClose={() => setOpen(false)} title={t("firm.add")} width="30rem" footer={<Button className="w-full" loading={add.loading} disabled={!form.firstName.trim() || form.phone.trim().length < 8} onClick={() => void add.run()}>{t("firm.create")}</Button>}>
        <form onSubmit={(e) => { e.preventDefault(); void add.run(); }} className="space-y-4">
          {seat && (
            <div className="rounded-[14px] bg-amber-50 p-3.5 text-[13px] text-amber-950 ring-1 ring-amber-200">
              <p className="font-semibold">{t("firm.seat.title", { seat: money(seat.seatPriceMinor, cur, locale), per: seat.interval === "YEAR" ? t("billing.perYear") : t("pricing.month") })}</p>
              {seat.chargedNow
                ? <p className="mt-1">{t("firm.seat.now", { days: seat.remainingDays, net: money(seat.netMinor, cur, locale), vat: money(seat.vatMinor, cur, locale), total: money(seat.totalMinor, cur, locale), pct: String(seat.vatPercent) })}</p>
                : <p className="mt-1">{t("firm.seat.free")}</p>}
            </div>
          )}
          <Field label={t("firm.firstName")}><Input value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} required maxLength={100} /></Field>
          <Field label={t("firm.lastName")}><Input value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} maxLength={100} /></Field>
          <Field label={t("firm.phone")} hint={t("firm.phoneHint")}><PhoneInput value={form.phone} onValue={(phone) => setForm({ ...form, phone })} required /></Field>
          <div><p className="mb-1 text-sm font-semibold text-ink">{t("staff.money.title")}</p><p className="mb-2 text-[13px] text-muted">{t("firm.moneyHint")}</p><MoneyPicker value={form.money} onChange={(money) => setForm({ ...form, money })} /></div>
          <ErrorText error={add.error} />
        </form>
      </Sheet>
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} danger loading={remove.loading} onConfirm={() => del && void remove.run(del)} title={t("firm.removeTitle")} body={del ? t("firm.removeBody", { name: fullName(del) }) : undefined} confirmLabel={t("common.delete")} cancelLabel={t("common.cancel")} />
    </>
  );
}

/** On a booking: the owner picks which lawyer takes the appointment; the lawyer it was handed to is shown to everyone. */
export function BookingLawyer({ bookingId, assignedTo, lawyerName, onChanged }: { bookingId: string; assignedTo?: string | null; lawyerName?: string | null; onChanged: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const { lawyers, owner } = useFirmLawyers();
  const set = useAction(async (userId: string) => { await api(`lawyer/bookings/${bookingId}/lawyer`, { method: "PUT", body: { userId: userId || null } }); onChanged(); toast(t("firm.assigned")); });
  if (!owner || lawyers.length < 2) return lawyerName ? <p className="mt-2 inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-ink-2"><Icon name="users" className="h-3.5 w-3.5 text-muted" />{lawyerName}</p> : null;
  return (
    <label className="mt-2 inline-flex items-center gap-2 text-[12.5px] font-semibold text-ink-2" onClick={(e) => e.stopPropagation()}>
      <Icon name="users" className="h-3.5 w-3.5 text-muted" />{t("firm.bookingLawyer")}
      <select value={assignedTo ?? ""} disabled={set.loading} onChange={(e) => void set.run(e.target.value)} className="min-h-9 rounded-[10px] bg-surface-2 px-2 text-[13px] ring-1 ring-line">
        <option value="">{t("firm.unassigned")}</option>
        {lawyers.map((l) => <option key={l.userId} value={l.userId}>{fullName(l)}{l.owner ? ` (${t("firm.you")})` : ""}</option>)}
      </select>
    </label>
  );
}
