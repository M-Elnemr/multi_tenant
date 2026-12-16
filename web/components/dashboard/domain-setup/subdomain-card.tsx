"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { useAction, useApi } from "../../hooks";
import { useT } from "../../i18n-provider";
import { Alert, Button, ErrorText, Field, Input } from "../../ui";
import { Icon } from "../../icons";
import { useToast } from "../../toast";
import { SettingsCard } from "../kit";

type Sub = { slug: string; host: string; root: string; canChange: boolean; nextChangeAt?: string | null };

/** The free address (name.elmanassa.shop): change the name with a live availability check, and buy / connect your own domain. */
export function SubdomainCard({ onChanged }: { onChanged: () => void }) {
  const t = useT();
  const toast = useToast();
  const { data, reload } = useApi<Sub>("tenant/domains/subdomain");
  const [typed, setSlug] = useState<string | null>(null);
  const slug = typed ?? data?.slug ?? "";
  const [check, setCheck] = useState<{ slug: string; state: "ok" | "taken" | "invalid" }>({ slug: "", state: "ok" });
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (!data || slug === data.slug || slug.length < 3) return;
    const h = setTimeout(async () => {
      try { const r = await api<{ available: boolean }>(`tenant/domains/subdomain/available?slug=${encodeURIComponent(slug)}`); setCheck({ slug, state: r.available ? "ok" : "taken" }); }
      catch { setCheck({ slug, state: "invalid" }); }
    }, 400);
    return () => clearTimeout(h);
  }, [slug, data]);
  const state: "idle" | "checking" | "ok" | "taken" | "invalid" = !data || slug === data.slug ? "idle" : slug.length < 3 ? "invalid" : check.slug === slug ? check.state : "checking";

  const save = useAction(async () => {
    await api("tenant/domains/subdomain", { method: "PATCH", body: { slug } });
    setConfirming(false); await reload(); onChanged(); toast(t("subdomain.saved"));
  });
  if (!data) return null;
  const changed = slug !== data.slug;
  const msg = state === "ok" ? `✓ ${t("register.available")}` : state === "taken" ? t("register.taken") : state === "invalid" ? t("register.invalidSlug") : state === "checking" ? t("register.checking") : " ";

  return (
    <SettingsCard className="mb-6 max-w-3xl" icon="globe" title={t("subdomain.title")}>
      <p className="mb-3 text-sm text-muted">{t("subdomain.hint")}</p>
      <Field label={t("reg2.yourAddress")}>
        <div dir="ltr" className="flex items-center overflow-hidden rounded-xl border border-black/10 bg-white">
          <Input value={slug} disabled={!data.canChange} maxLength={40} autoCapitalize="none" spellCheck={false}
            onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))} className="!border-0 font-mono" />
          <span className="shrink-0 whitespace-nowrap border-s border-black/[.06] bg-slate-50 px-3 py-3 font-mono text-sm text-slate-500">.{data.root}</span>
        </div>
      </Field>
      <p className={`mt-1.5 text-xs ${state === "ok" ? "text-emerald-600" : state === "taken" || state === "invalid" ? "text-red-600" : "text-muted"}`}>{msg}</p>
      {!data.canChange && data.nextChangeAt && <Alert tone="amber">{t("subdomain.cooldown", { date: new Date(data.nextChangeAt).toLocaleDateString() })}</Alert>}
      {confirming && <Alert tone="amber">{t("subdomain.warn", { old: data.host, next: `${slug}.${data.root}` })}</Alert>}
      <ErrorText error={save.error} />
      <div className="mt-3 flex flex-wrap gap-2">
        {!confirming
          ? <Button disabled={!changed || state !== "ok" || !data.canChange} onClick={() => setConfirming(true)}>{t("subdomain.change")}</Button>
          : <><Button loading={save.loading} onClick={() => void save.run()}>{t("subdomain.confirm")}</Button><Button variant="ghost" onClick={() => setConfirming(false)}>{t("common.cancel")}</Button></>}
        <a href="https://www.godaddy.com/domains" target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold ring-1 ring-line hover:bg-black/[.03]">
          <Icon name="globe" className="h-4 w-4" />{t("subdomain.buy")}
        </a>
      </div>
      <p className="mt-2 text-xs text-muted">{t("subdomain.buyHint")}</p>
    </SettingsCard>
  );
}
