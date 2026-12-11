"use client";

import { useState } from "react";
import { api } from "@/lib/client";
import { useAction, useApi, useMe } from "@/components/hooks";
import { useT } from "@/components/i18n-provider";
import { LogoutButton } from "@/components/logout-button";
import { Button, Card, Empty, ErrorText, Field, Input, Loading, PageHeader } from "@/components/ui";
import Link from "next/link";
import { PhoneInput } from "@/components/inputs";

type Addr = { id: string; title?: string; recipientName: string; phone: string; addressLine1: string; city: string; isDefaultShipping: boolean };
type Wish = { id: string; name: string; slug: string };

/** The client's own name and mobile, kept on their account so the next order is pre-filled. */
function ProfileCard() {
  const t = useT();
  const { me } = useMe();
  const profile = useApi<{ gender?: string | null }>("shop/me");
  const [edits, setEdits] = useState<{ name?: string; phone?: string; gender?: string }>({});
  const [saved, setSaved] = useState(false);
  const save = useAction(async () => {
    await api("shop/me", { method: "PUT", body: { name: edits.name ?? me?.firstName ?? "", phone: edits.phone ?? me?.phone ?? "", gender: edits.gender ?? profile.data?.gender ?? undefined } });
    window.dispatchEvent(new Event("auth:changed"));
    setSaved(true);
  });
  return (
    <Card className="mb-6 space-y-3">
      <h2 className="font-medium">{t("account.myDetails")}</h2>
      <p className="text-sm text-slate-500">{me?.email}</p>
      <form onSubmit={(e) => { e.preventDefault(); setSaved(false); void save.run(); }} className="grid gap-3 sm:grid-cols-2">
        <Field label={t("form.name")}><Input value={edits.name ?? me?.firstName ?? ""} onChange={(e) => setEdits({ ...edits, name: e.target.value })} required /></Field>
        <Field label={t("register.phone")}><PhoneInput value={edits.phone ?? me?.phone ?? ""} onValue={(phone) => setEdits({ ...edits, phone })} /></Field>
        <Field label={t("account.gender")} hint={t("account.genderHint")}>
          <div className="flex gap-2">{(["MALE", "FEMALE"] as const).map((g) => <button key={g} type="button" onClick={() => setEdits({ ...edits, gender: g })} className={`flex-1 rounded-xl border px-3 py-2 text-sm font-semibold ${(edits.gender ?? profile.data?.gender) === g ? "border-brand bg-brand/10 text-brand" : "bg-white hover:bg-slate-50"}`}>{t(`gender.${g}`)}</button>)}</div>
        </Field>
        <div className="sm:col-span-2"><ErrorText error={save.error} />{saved && <p className="text-sm text-emerald-700">{t("account.saved")}</p>}<Button type="submit" size="sm" loading={save.loading}>{t("common.save")}</Button></div>
      </form>
    </Card>
  );
}

/** Change the password: the temporary one sent on WhatsApp, or set a first one for an account that signed up with Google. */
function PasswordCard() {
  const t = useT();
  const me = useApi<{ mustChangePassword?: boolean; hasPassword?: boolean }>("shop/me");
  const [f, setF] = useState({ current: "", next: "" });
  const [saved, setSaved] = useState(false);
  const save = useAction(async () => { await api("shop/me/password", { method: "PUT", body: { current: f.current || undefined, newPassword: f.next } }); setF({ current: "", next: "" }); setSaved(true); await me.reload(); });
  if (!me.data) return null;
  return (
    <Card className={`mb-6 space-y-3 ${me.data.mustChangePassword ? "ring-2 ring-amber-300" : ""}`}>
      <h2 className="font-medium">{t("account.password")}</h2>
      {me.data.mustChangePassword && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{t("account.mustChange")}</p>}
      <form onSubmit={(e) => { e.preventDefault(); setSaved(false); void save.run(); }} className="grid gap-3 sm:grid-cols-2">
        {me.data.hasPassword && <Field label={t("account.currentPassword")}><Input type="password" autoComplete="current-password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} required /></Field>}
        <Field label={t("account.newPassword")} hint={t("psi.passwordHint")}><Input type="password" autoComplete="new-password" minLength={8} value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} required /></Field>
        <div className="sm:col-span-2"><ErrorText error={save.error} />{saved && <p className="text-sm text-emerald-700">{t("account.saved")}</p>}<Button type="submit" size="sm" loading={save.loading}>{t("common.save")}</Button></div>
      </form>
    </Card>
  );
}

type Loyalty = { enabled: boolean; earnPercent: number; minRedeem: number; points: number; lifetimePoints: number; type?: "POINTS" | "STAMPS" | "CASHBACK"; stamps?: number; card?: { serial: string; token: string } | null };

/** Points earned on delivered orders; turned into a one-time coupon on request. Only shown when the shop uses points. */
function LoyaltyCard() {
  const t = useT();
  const l = useApi<Loyalty>("shop/loyalty");
  const [pts, setPts] = useState("");
  const [code, setCode] = useState<string | null>(null);
  const redeem = useAction(async () => { const r = await api<{ couponCode: string }>("shop/loyalty/redeem", { body: { points: Number(pts) } }); setCode(r.couponCode); setPts(""); await l.reload(); });
  const take = useAction(async () => { const c = await api<{ serial: string; token: string }>("shop/loyalty/join/me", { body: { ok: true } }); window.location.href = `/loyalty/card?s=${c.serial}&t=${c.token}`; });
  if (!l.data || !l.data.enabled) return null;
  const d = l.data;
  const cardLink = d.card ? `/loyalty/card?s=${d.card.serial}&t=${d.card.token}` : null;
  const cardRow = (
    <div className="flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 p-3 text-sm">
      <span className="flex-1">{t("lc.accountCard")}</span>
      {cardLink ? <Link href={cardLink} className="font-semibold text-brand hover:underline">{t("lc.openCard")}</Link> : <Button size="sm" loading={take.loading} onClick={() => void take.run()}>{t("lc.getCard")}</Button>}
      <ErrorText error={take.error} />
    </div>
  );
  if (d.type === "STAMPS") return (
    <Card className="mb-6 space-y-3">
      <h2 className="font-medium">{t("lc.stamps")}</h2>
      <p className="text-3xl font-extrabold">{d.stamps ?? 0}</p>
      {cardRow}
    </Card>
  );
  return (
    <Card className="mb-6 space-y-3">
      <h2 className="font-medium">{t("loyalty.title")}</h2>
      <p className="text-sm text-slate-500">{t("loyalty.hint", { percent: d.earnPercent })}</p>
      <p className="text-3xl font-extrabold">{d.points} <span className="text-base font-semibold text-slate-500">{t("loyalty.points")}</span></p>
      {d.points >= d.minRedeem ? (
        <form onSubmit={(e) => { e.preventDefault(); void redeem.run(); }} className="flex flex-wrap items-end gap-3">
          <Field label={t("loyalty.redeemHow", { min: d.minRedeem })}><Input dir="ltr" inputMode="numeric" value={pts} onChange={(e) => setPts(e.target.value)} placeholder={String(d.minRedeem)} /></Field>
          <Button type="submit" size="sm" loading={redeem.loading}>{t("loyalty.redeem")}</Button>
        </form>
      ) : <p className="text-xs text-slate-500">{t("loyalty.needMore", { min: d.minRedeem })}</p>}
      <ErrorText error={redeem.error} />
      {code && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{t("loyalty.yourCode")}: <b dir="ltr">{code}</b></p>}
      {cardRow}
    </Card>
  );
}

export default function Account() {
  const t = useT();
  const { me, ready } = useMe();
  const addrs = useApi<Addr[]>(me ? "shop/addresses" : null);
  const wish = useApi<Wish[]>(me ? "shop/wishlist" : null);
  const [f, setF] = useState({ title: "", recipientName: "", phone: "", addressLine1: "", city: "" });
  const add = useAction(async () => {
    await api("shop/addresses", { body: { title: f.title || undefined, makeDefault: (addrs.data?.length ?? 0) === 0, address: { recipientName: f.recipientName, phone: f.phone, addressLine1: f.addressLine1, city: f.city } } });
    setF({ title: "", recipientName: "", phone: "", addressLine1: "", city: "" });
    await addrs.reload();
  });
  const unwish = useAction(async (id: string) => { await api(`shop/wishlist/${id}`, { method: "DELETE" }); await wish.reload(); });
  if (!ready) return <Loading />;
  return (
    <>
      <PageHeader title={t("account.title")} subtitle={me ? `${me.firstName} ${me.phone ? "· " + me.phone : ""}` : ""} actions={<><Link href="/orders" className="rounded-lg border bg-white px-3 py-2 text-sm">{t("orders.mine")}</Link><LogoutButton /></>} />
      <ProfileCard />
      <PasswordCard />
      <LoyaltyCard />
      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <h2 className="mb-3 font-medium">{t("account.addresses")}</h2>
          {addrs.data?.length === 0 && <p className="mb-3 text-sm text-slate-500">{t("account.noAddresses")}</p>}
          <ul className="mb-4 space-y-2 text-sm">{addrs.data?.map((a) => <li key={a.id} className="rounded-lg border p-3"><b>{a.title ?? a.recipientName}</b><br />{a.addressLine1}, {a.city}<br /><span dir="ltr">{a.phone}</span></li>)}</ul>
          <form onSubmit={(e) => { e.preventDefault(); void add.run(); }} className="space-y-3 border-t pt-4">
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("checkout.recipient")}><Input value={f.recipientName} onChange={(e) => setF({ ...f, recipientName: e.target.value })} required /></Field>
              <Field label={t("register.phone")}><PhoneInput value={f.phone} onValue={(phone) => setF({ ...f, phone })} required /></Field>
            </div>
            <Field label={t("checkout.address")}><Input value={f.addressLine1} onChange={(e) => setF({ ...f, addressLine1: e.target.value })} required /></Field>
            <Field label={t("checkout.city")}><Input value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} required /></Field>
            <ErrorText error={add.error} />
            <Button type="submit" loading={add.loading} size="sm">{t("account.addAddress")}</Button>
          </form>
        </Card>
        <Card>
          <h2 className="mb-3 font-medium">{t("shop.wishlist")}</h2>
          {wish.data?.length === 0 ? <Empty>{t("account.noWishlist")}</Empty> : (
            <ul className="space-y-2 text-sm">{wish.data?.map((w) => <li key={w.id} className="flex items-center justify-between rounded-lg border p-3"><Link href={`/products/${w.slug}`} className="font-medium hover:text-brand">{w.name}</Link><button onClick={() => unwish.run(w.id)} className="text-red-600">{t("common.delete")}</button></li>)}</ul>
          )}
        </Card>
      </div>
    </>
  );
}
