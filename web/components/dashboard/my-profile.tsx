"use client";

import { useState } from "react";
import { api } from "@/lib/client";
import { useAction, useApi, useMe } from "../hooks";
import { useI18n } from "../i18n-provider";
import { Icon } from "../icons";
import { useToast } from "../toast";
import { ChangePasswordCard } from "../change-password";
import { Avatar, Button, ErrorText, Field, Input, Loading, PageHeader, Section } from "../ui";

/**
 * «ملفي»: who is signed in (name, login number, e-mail, role) and the password: a forgotten or lost password is reset with a code sent as a WhatsApp message to the account's number
 * (the free platform number), then the person signs in again with the new one.
 */
export default function MyProfile() {
  const { t, locale, tenantType } = useI18n();
  const toast = useToast();
  const { me, ready } = useMe();
  const ar = locale === "ar";
  const [stage, setStage] = useState<"idle" | "code">("idle");
  const [code, setCode] = useState(""), [pw, setPw] = useState(""), [show, setShow] = useState(false);
  // a law office shows the lawyer's own name from the website profile (the account's first name can be a placeholder such as «Platform Owner»)
  const prof = useApi<{ title?: string; displayName?: string }>(tenantType === "LAWYER" ? "lawyer/profile" : null);
  const who = me ? (me.phone || me.email || "") : "";
  const send = useAction(async () => { await api("auth/forgot-password", { body: { identifier: who } }); setCode(""); setPw(""); setStage("code"); });
  const reset = useAction(async () => {
    await api("auth/forgot-password/reset", { body: { identifier: who, code: code.trim(), newPassword: pw } });
    toast(ar ? "اتغيّرت كلمة المرور. سجّل دخول بالجديدة." : "Your password was changed. Sign in with the new one.");
    try { await api("auth/logout", { body: {} }); } catch { /* the sessions were already ended by the reset */ }
    window.location.href = "/login";
  });
  if (!ready) return <Loading />;
  if (!me) return null;
  const own = (prof.data?.displayName ?? "").trim();
  const rawTitle = (prof.data?.title ?? "").trim();
  const name = own ? `${rawTitle && rawTitle !== "المحامي" && ar ? `${rawTitle} ` : ""}${own}` : `${me.firstName} ${me.lastName ?? ""}`.trim();
  const row = (label: string, value: string, ltr?: boolean) => (
    <div className="flex items-center justify-between gap-3 border-b border-line py-3 last:border-0"><span className="text-sm text-muted">{label}</span><b dir={ltr ? "ltr" : undefined} className="min-w-0 truncate text-sm text-ink">{value || "—"}</b></div>
  );
  return (
    <div className="space-y-5">
      <PageHeader title={ar ? "ملفي" : "My profile"} subtitle={ar ? "بيانات دخولك وكلمة المرور." : "Your sign-in details and password."} />
      <div className="grid items-start gap-5 lg:grid-cols-2">
      <Section title={ar ? "بيانات الدخول" : "Sign-in details"} icon="users">
        <div className="mb-3 flex items-center gap-3"><Avatar name={name || "?"} className="h-12 w-12 text-base" /><div className="min-w-0"><p className="truncate font-bold text-ink">{name}</p><p className="text-xs text-muted">{me.roles.map((r) => t(`role.${r}`)).join("، ")}</p></div></div>
        {row(ar ? "رقم الدخول (واتساب)" : "Login number (WhatsApp)", me.phone ?? "", true)}
        {row(ar ? "البريد الإلكتروني" : "Email", me.email ?? "", true)}
      </Section>
      <Section title={ar ? "كلمة المرور" : "Password"} icon="lock">
        <div className="space-y-3">
          <div className="flex items-start gap-3 rounded-2xl bg-emerald-50 p-3.5 ring-1 ring-emerald-300">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-emerald-500 text-white"><Icon name="chat" className="h-5 w-5" /></span>
            <p className="text-sm font-semibold leading-relaxed text-emerald-900">{ar ? "نسيت كلمة المرور أو عايز تغيّرها؟ هنبعتلك كود كرسالة واتساب على رقمك، تكتبه وتختار كلمة مرور جديدة." : "Forgot your password or want a new one? We send a code as a WhatsApp message to your number; enter it and choose a new password."}</p>
          </div>
          {!who ? <p className="text-sm text-amber-800">{ar ? "مفيش رقم أو إيميل على حسابك." : "There is no number or email on your account."}</p> : null}
          {stage === "idle" ? (
            <>
              <ErrorText error={send.error} />
              <Button size="lg" className="!bg-emerald-600 !text-white hover:!bg-emerald-700" loading={send.loading} disabled={!who} onClick={() => void send.run()}><Icon name="chat" className="h-5 w-5" />{ar ? "ابعت كود إعادة التعيين على واتساب" : "Send the reset code on WhatsApp"}</Button>
            </>
          ) : (
            <form noValidate onSubmit={(e) => { e.preventDefault(); void reset.run(); }} className="space-y-3">
              <p className="text-sm font-semibold text-ink">{ar ? "اتبعت الكود على واتساب رقمك. اكتبه وكلمة المرور الجديدة." : "The code was sent to your WhatsApp. Enter it with the new password."}</p>
              <Field label={ar ? "الكود من واتساب" : "Code from WhatsApp"}><Input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} inputMode="numeric" dir="ltr" autoComplete="one-time-code" maxLength={6} autoFocus /></Field>
              <Field label={ar ? "كلمة مرور جديدة" : "New password"} hint={ar ? "8 حروف على الأقل" : "At least 8 characters"}>
                <div className="relative"><Input type={show ? "text" : "password"} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" className="pe-16" />
                  <button type="button" onClick={() => setShow(!show)} className="absolute end-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-muted">{show ? (ar ? "إخفاء" : "Hide") : (ar ? "إظهار" : "Show")}</button></div>
              </Field>
              <ErrorText error={reset.error ?? send.error} />
              <div className="flex flex-wrap gap-2">
                <Button type="submit" size="lg" loading={reset.loading} disabled={code.length < 4 || pw.length < 8}>{ar ? "غيّر كلمة المرور" : "Change password"}</Button>
                <Button type="button" variant="ghost" onClick={() => void send.run()}>{ar ? "ابعت الكود تاني" : "Send the code again"}</Button>
                <Button type="button" variant="ghost" onClick={() => setStage("idle")}>{ar ? "إلغاء" : "Cancel"}</Button>
              </div>
            </form>
          )}
        </div>
      </Section>
      <div id="password"><ChangePasswordCard /></div>
      </div>
    </div>
  );
}
