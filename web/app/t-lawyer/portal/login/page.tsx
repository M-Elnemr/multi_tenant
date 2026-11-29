"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";
import { errorMessage } from "@/lib/error-text";
import { useAction } from "@/components/hooks";
import { useI18n } from "@/components/i18n-provider";
import { Icon } from "@/components/icons";

type Login = { user?: { mustChangePassword?: boolean } };

/** Sign-in with the phone and the password the office gave; the first time, the client chooses their own password. */
export default function PortalLogin() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [f, setF] = useState({ phone: "", password: "" });
  const [change, setChange] = useState<string | null>(null);
  const [next, setNext] = useState("");
  const login = useAction(async () => {
    const r = await api<Login>("lawyer/portal/login", { body: f });
    if (r.user?.mustChangePassword) setChange(f.password);
    else router.replace("/portal");
  });
  const save = useAction(async () => { await api("lawyer/portal/change-password", { body: { currentPassword: change, newPassword: next } }); router.replace("/portal"); });
  const input = "w-full rounded-xl border border-[#14213d]/15 bg-white px-3.5 py-3 text-[15px] outline-none focus:border-[#b08d57]";
  const err = (e: unknown) => (e ? <p className="text-sm font-medium text-red-700" role="alert">{errorMessage(t, locale, e)}</p> : null);
  return (
    <div className="mx-auto mt-6 max-w-sm">
      <div className="rounded-3xl border border-[#14213d]/10 bg-white p-7 shadow-sm">
        <span className="grid h-12 w-12 place-items-center rounded-2xl bg-[#14213d] text-[#d9b97f]"><Icon name="lock" className="h-6 w-6" /></span>
        {change === null ? (
          <form className="mt-5 space-y-4" onSubmit={(e) => { e.preventDefault(); void login.run(); }}>
            <div><h1 className="text-xl font-bold">{t("lwp.signIn")}</h1><p className="mt-1 text-sm text-[#14213d]/60">{t("lwp.signInHint")}</p></div>
            <label className="block space-y-1.5"><span className="text-sm font-bold">{t("lwp.phone")}</span><input className={input} dir="ltr" inputMode="tel" autoComplete="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} required /></label>
            <label className="block space-y-1.5"><span className="text-sm font-bold">{t("lwp.password")}</span><input className={input} type="password" autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required /></label>
            {err(login.error)}
            <button type="submit" disabled={login.loading} className="w-full rounded-xl bg-[#14213d] py-3 font-bold text-white disabled:opacity-60">{login.loading ? "…" : t("lwp.signIn")}</button>
          </form>
        ) : (
          <form className="mt-5 space-y-4" onSubmit={(e) => { e.preventDefault(); void save.run(); }}>
            <div><h1 className="text-xl font-bold">{t("lwp.newPassword")}</h1><p className="mt-1 text-sm text-[#14213d]/60">{t("lwp.newPasswordHint")}</p></div>
            <input className={input} type="password" autoComplete="new-password" minLength={8} value={next} onChange={(e) => setNext(e.target.value)} required />
            {err(save.error)}
            <button type="submit" disabled={save.loading || next.length < 8} className="w-full rounded-xl bg-[#14213d] py-3 font-bold text-white disabled:opacity-60">{t("common.save")}</button>
          </form>
        )}
      </div>
      <p className="mt-4 text-center text-xs text-[#14213d]/55">{t("lwp.noAccount")}</p>
    </div>
  );
}
