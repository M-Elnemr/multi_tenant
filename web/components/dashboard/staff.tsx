"use client";

import { localPhone } from "@/lib/phone";
import { useState } from "react";
import { api } from "@/lib/client";
import { useAction, useApi } from "../hooks";
import { useI18n } from "../i18n-provider";
import { Alert, Avatar, Button, Empty, ErrorText, Field, Input, Loading, PageHeader, SecretBox, StatusBadge, cx } from "../ui";
import { Icon } from "../icons";
import { ConfirmDialog, Menu, Sheet } from "../overlay";
import { useToast } from "../toast";
import { PhoneInput } from "@/components/inputs";

type Level = "HIDDEN" | "READ" | "WRITE";
type Access = Record<string, Level>;
type Member = { userId: string; firstName: string; lastName: string; phone: string; roles: string; userStatus: string; screens?: Record<string, "READ" | "WRITE"> };
type ScreenDef = { key: string; writable: boolean; type?: string };

/** The label of a screen; a business type may word it its own way (a law office calls the settings screen "booking settings"). */
function useScreenLabel() {
  const { t, tenantType } = useI18n();
  return (key: string) => {
    const own = `screen.${(tenantType ?? "").toLowerCase()}.${key}`;
    const v = t(own);
    return v === own ? t(`screen.${key}`) : v;
  };
}

const LEVEL_STYLE = (l: Level) => (l === "HIDDEN" ? "bg-ink text-surface" : l === "READ" ? "bg-amber-500 text-white" : "bg-emerald-600 text-white");

function Segmented({ label, levels, value, onChange }: { label: string; levels: Level[]; value: Level; onChange: (l: Level) => void }) {
  const { t } = useI18n();
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex overflow-hidden rounded-[10px] text-xs font-semibold ring-1 ring-line-strong">
      {levels.map((l) => <button key={l} type="button" role="radio" aria-checked={value === l} onClick={() => onChange(l)} className={`px-3 py-2 transition ${value === l ? LEVEL_STYLE(l) : "bg-surface text-ink-2 hover:bg-surface-2"}`}>{t(`access.${l}`)}</button>)}
    </div>
  );
}

/**
 * Hide / read only / read & write for every screen the owner can allow; screens that cannot be written (reports) offer only the first two.
 * Money is its own block on top: whether this person sees any amount (fees, payments, prices, totals) anywhere in the app. Hidden amounts show «—».
 */
function AccessPicker({ screens, value, onChange }: { screens: ScreenDef[]; value: Access; onChange: (a: Access) => void }) {
  const { t } = useI18n();
  const label = useScreenLabel();
  const money = screens.find((s) => s.key === "money");
  const rest = screens.filter((s) => s.key !== "money");
  const set = (k: string, l: Level) => onChange({ ...value, [k]: l });
  const all = (l: Level) => onChange({ ...Object.fromEntries(rest.map((s) => [s.key, l === "WRITE" && !s.writable ? "READ" : l])), ...(money ? { money: value.money ?? "HIDDEN" } : {}) });
  return (
    <div className="space-y-5">
      {money && (
        <section className="rounded-[14px] bg-amber-50 p-3.5 ring-1 ring-amber-200 dark:bg-amber-500/10 dark:ring-amber-500/30">
          <p className="flex items-center gap-2 text-[14px] font-semibold text-ink"><Icon name="wallet" className="h-4 w-4 text-amber-700" />{t("staff.money.title")}</p>
          <p className="mb-2.5 mt-1 text-[13px] text-ink-2">{t("staff.money.hint")}</p>
          <Segmented label={t("staff.money.title")} levels={["HIDDEN", "READ", "WRITE"]} value={(value.money ?? "HIDDEN") as Level} onChange={(l) => set("money", l)} />
          <p className="mt-2 text-[12.5px] text-muted">{t(`staff.money.${value.money ?? "HIDDEN"}.note`)}</p>
        </section>
      )}
      <div>
        <p className="mb-3 text-[13px] text-muted">{t("staff.accessHint")}</p>
        <div className="mb-2 flex flex-wrap gap-2">
          {(["HIDDEN", "READ", "WRITE"] as Level[]).map((l) => <Button key={l} type="button" size="sm" variant="ghost" onClick={() => all(l)}>{t(`staff.all.${l}`)}</Button>)}
        </div>
        <ul className="divide-y divide-line rounded-[14px] ring-1 ring-line">
          {rest.map((s) => (
            <li key={s.key} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <span className="min-w-0 text-[13.5px] font-semibold text-ink">{label(s.key)}</span>
              <Segmented label={label(s.key)} levels={(["HIDDEN", "READ", "WRITE"] as Level[]).filter((l) => l !== "WRITE" || s.writable)} value={(value[s.key] ?? "HIDDEN") as Level} onChange={(l) => set(s.key, l)} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Add a doctor/receptionist/staff member: they get a one-time PIN to create their own password. No SMS needed. */
export default function StaffPage() {
  const { t } = useI18n();
  const toast = useToast();
  const [confirm, setConfirm] = useState<Member | null>(null);
  const { data, loading, reload, error } = useApi<Member[]>("tenant/members");
  const catalogue = useApi<ScreenDef[]>("tenant/members/screens");
  const screenLabel = useScreenLabel();
  const screens = catalogue.data ?? [];
  const [open, setOpen] = useState(false);
  const [access, setAccess] = useState<Access>({});
  const [editing, setEditing] = useState<Member | null>(null);
  const [form, setForm] = useState({ firstName: "", lastName: "", phone: "", email: "" });
  const [pin, setPin] = useState<{ pin: string; name: string; sent?: boolean } | null>(null);
  const invite = useAction(async () => {
    const r = await api<{ activationPin?: string; sentOnWhatsApp?: boolean }>("tenant/members", { body: { ...form, access } });
    setPin(r.activationPin ? { pin: r.activationPin, name: form.firstName, sent: !!r.sentOnWhatsApp } : null);
    setOpen(false);
    setForm({ firstName: "", lastName: "", phone: "", email: "" });
    setAccess({});
    await reload();
    toast(t("staff.create"));
  });
  const saveAccess = useAction(async () => {
    await api(`tenant/members/${editing!.userId}/access`, { method: "PUT", body: { access } });
    setEditing(null);
    await reload();
    toast(t("staff.saveAccess"));
  });
  const chosen = Object.entries(access).some(([k, l]) => k !== "money" && l !== "HIDDEN");
  const reissue = useAction(async (m: Member) => {
    const r = await api<{ activationPin: string; sentOnWhatsApp?: boolean }>(`tenant/members/${m.userId}/activation-pin`, { body: {} });
    setPin({ pin: r.activationPin, name: m.firstName, sent: !!r.sentOnWhatsApp });
  });
  const remove = useAction(async (id: string) => { await api(`tenant/members/${id}`, { method: "DELETE" }); setConfirm(null); await reload(); toast(t("common.delete")); });

  const accessText = (m: Member) => m.roles.includes("_OWNER") ? t("staff.fullAccess") : Object.keys(m.screens ?? {}).length ? Object.entries(m.screens ?? {}).map(([k, l]) => `${screenLabel(k)} (${t(`access.${l}`)})`).join("، ") : t("staff.noScreens");
  const actions = (m: Member) => m.roles.includes("_OWNER") ? null : (
    <Menu label={m.firstName} trigger={({ toggle }) => <button type="button" onClick={toggle} aria-label={m.firstName} className="grid h-9 w-9 place-items-center rounded-[10px] text-muted transition hover:bg-surface-2 hover:text-ink pointer-coarse:h-11 pointer-coarse:w-11"><Icon name="sliders" className="h-[18px] w-[18px]" /></button>}
      items={[
        { label: t("staff.editAccess"), icon: "shield", onSelect: () => { setAccess(m.screens ?? {}); setEditing(m); } },
        { label: t("staff.newPin"), icon: "lock", onSelect: () => void reissue.run(m) },
        "divider",
        { label: t("common.delete"), icon: "close", danger: true, onSelect: () => setConfirm(m) },
      ]} />
  );
  const footer = (on: () => void, loading: boolean, label: string, disabled?: boolean) => <Button onClick={on} loading={loading} disabled={disabled} className="w-full">{label}</Button>;

  return (
    <>
      <PageHeader eyebrow={t("nav.settings")} title={t("staff.title")} subtitle={t("staff.subtitle")} stats={data ? [{ label: t("staff.title"), value: data.length }] : undefined} actions={<Button onClick={() => { setAccess({}); setOpen(true); }}><Icon name="plus" className="h-4 w-4" />{t("staff.add")}</Button>} />
      {pin && <div className="mb-5 max-w-xl"><SecretBox label={t("staff.pinFor", { name: pin.name })} value={pin.pin} /><p className={`mt-2 text-[13px] ${pin.sent ? "font-semibold text-emerald-700" : "text-muted"}`}>{pin.sent ? t("staff.pinSentWa") : t("staff.pinHow")}</p></div>}
      <ErrorText error={error ?? reissue.error ?? remove.error} />
      {loading && !data ? <Loading variant="table" /> : data && data.length === 0 ? <Empty icon="users" action={<Button onClick={() => { setAccess({}); setOpen(true); }}>{t("staff.add")}</Button>}>{t("staff.explain")}</Empty> : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {data?.map((m) => (
            <li key={m.userId} className="flex flex-col gap-4 rounded-[20px] bg-surface p-5 shadow-card transition hover:shadow-lift">
              <div className="flex items-start gap-3.5">
                <Avatar name={`${m.firstName} ${m.lastName}`} className="h-12 w-12 text-base" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-display text-[1.05rem] font-semibold text-ink">{m.firstName} {m.lastName}</p>
                  <p dir="ltr" className="mt-0.5 text-start text-[13px] text-muted tnum">{localPhone(m.phone)}</p>
                </div>
                <StatusBadge status={m.userStatus === "INVITED" ? "PENDING" : "ACTIVE"} />
              </div>
              <p className="rounded-[12px] bg-surface-2 px-3.5 py-2.5 text-[13px] leading-relaxed text-ink-2"><span className="font-semibold text-ink">{t("staff.access")}: </span>{accessText(m)}</p>
              <div className="mt-auto flex justify-end">{actions(m)}</div>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-5 max-w-3xl"><Alert tone="blue">{t("staff.explain")}</Alert></div>

      <Sheet open={open} onClose={() => setOpen(false)} title={t("staff.add")} width="30rem" footer={footer(() => void invite.run(), invite.loading, t("staff.create"), !chosen || !form.firstName || !form.phone)}>
        <form id="staff-invite" onSubmit={(e) => { e.preventDefault(); void invite.run(); }} className="space-y-4">
          <Field label={t("form.name")}><Input value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} required maxLength={100} /></Field>
          <Field label={t("register.phone")}><PhoneInput value={form.phone} onValue={(phone) => setForm({ ...form, phone })} required /></Field>
          <AccessPicker screens={screens} value={access} onChange={setAccess} />
          {!chosen && <p className={cx("text-[13px] text-amber-700")}>{t("staff.pickOne")}</p>}
          <ErrorText error={invite.error} />
        </form>
      </Sheet>
      <Sheet open={!!editing} onClose={() => setEditing(null)} title={`${t("staff.editAccess")}: ${editing?.firstName ?? ""}`} width="30rem" footer={footer(() => void saveAccess.run(), saveAccess.loading, t("staff.saveAccess"))}>
        <div className="space-y-4">
          <AccessPicker screens={screens} value={access} onChange={setAccess} />
          <ErrorText error={saveAccess.error} />
        </div>
      </Sheet>
      <ConfirmDialog open={!!confirm} onClose={() => setConfirm(null)} danger loading={remove.loading} onConfirm={() => confirm && void remove.run(confirm.userId)}
        title={t("common.delete")} body={confirm ? `${confirm.firstName} ${confirm.lastName}` : undefined} confirmLabel={t("common.delete")} cancelLabel={t("common.cancel")} />
    </>
  );
}
