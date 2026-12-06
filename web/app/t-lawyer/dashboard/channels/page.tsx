"use client";

import { WhatsAppReportCard } from "@/components/lawyer/whatsapp-report";
import { SocialWhyBanner, WhatsAppWhyBanner } from "@/components/lawyer/banners";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api } from "@/lib/client";
import { useAction, useApi, useMe } from "@/components/hooks";
import { useI18n } from "@/components/i18n-provider";
import { Icon } from "@/components/icons";
import { ChannelIcon } from "@/components/channel-icons";
import { Picker } from "@/components/dashboard/ai-channels";
import { Eyebrow } from "@/components/lawyer/kit";
import { ConfirmDialog, Switch } from "@/components/overlay";
import { useToast } from "@/components/toast";
import { SavedChip } from "@/components/saved-chip";
import { useAutosave } from "@/lib/use-autosave";
import { Alert, Badge, Button, Empty, ErrorText, Field, Input, Loading, PageHeader, Section, Tabs, Textarea } from "@/components/ui";

type Tab = "meta" | "whatsapp" | "assistant" | "comments" | "library";
type Channel = { id: string; platform: string; externalId: string; name?: string; status: string };
type Profile = { webChat: boolean; botWeb: boolean; waInbox: boolean; botWhatsapp: boolean; botWhatsappAll: boolean; botMeta: boolean; botWelcome: string; postLibrary: boolean; bookingEnabled: boolean };
type Comments = { publicReply: string; stampText?: string | null; dmEnabled: boolean };
type Handoff = { channel: string; userKey: string; name?: string | null; handedOffAt: string };
type Library = { connected: boolean; signature: string; items: { id: string; kind: string; seq: number; caption: string; imagePath?: string; videoPath?: string }[];
  posts: { id: string; status: string; scheduledAt?: string; postedAt?: string; channels: string[]; kind?: string; seq?: number; imagePath?: string; results: { channel: string; ok: boolean; error?: string }[] }[] };

/**
 * Facebook / Instagram for a law office, with no AI anywhere: connect the page, the free menu assistant (WhatsApp, Messenger, Instagram),
 * fixed replies to comments, and the shared post library (one ready post a day, one reel a week, with the office's own name and number).
 */
export default function ChannelsPage() {
  return <Suspense fallback={<Loading />}><Channels /></Suspense>;
}

function Channels() {
  const { t } = useI18n();
  const sp = useSearchParams();
  const router = useRouter();
  const { canWrite } = useMe();
  const write = canWrite("channels");
  const [tab, setTab] = useState<Tab>((sp.get("tab") as Tab) || "meta");
  // a connect started from «ابدأ موقعك» returns there to pick the page
  useEffect(() => {
    const back = (() => { try { return sessionStorage.getItem("gs-meta-return"); } catch { return null; } })();
    const connect = sp.get("connect"), err = sp.get("metaError");
    if (back && (connect || err)) { try { sessionStorage.removeItem("gs-meta-return"); } catch { /* ignore */ } router.replace(`${back}${connect ? `&connect=${connect}` : ""}${err ? `&metaError=${err}` : ""}`); }
  }, [sp, router]);
  return (
    <div className="space-y-5">
      <PageHeader eyebrow={<Eyebrow>{t("lw.eb.setup")}</Eyebrow>} title={t("lw.nav.channels")} subtitle={t("lw.ch.subtitle")} />
      <Tabs value={tab} onChange={(k) => { setTab(k); router.replace(`/dashboard/channels?tab=${k}`); }}
        tabs={[{ key: "meta", label: t("lw.ch.tab.meta") }, { key: "whatsapp", label: t("lw.ch.tab.whatsapp") }, { key: "assistant", label: t("lw.ch.tab.assistant") }, { key: "comments", label: t("lw.ch.tab.comments") }, { key: "library", label: t("lw.ch.tab.library") }]} />
      {tab === "meta" && <Pages write={write} pendingId={sp.get("connect")} metaError={sp.get("metaError")} />}
      {tab === "whatsapp" && <div className="max-w-3xl space-y-5"><WhatsAppWhyBanner /><WhatsAppReportCard write={write} /></div>}
      {tab === "assistant" && <Assistant write={write} />}
      {tab === "comments" && <CommentsTab write={write} />}
      {tab === "library" && <LibraryTab write={write} />}
    </div>
  );
}

function Pages({ write, pendingId, metaError }: { write: boolean; pendingId: string | null; metaError: string | null }) {
  const { t } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const { data, reload } = useApi<{ channels: Channel[]; loginAvailable: boolean }>("lawyer/social/channels");
  const [confirm, setConfirm] = useState<Channel | null>(null);
  const start = useAction(async () => { const r = await api<{ url: string }>("lawyer/social/meta/start", { body: {} }); window.location.assign(r.url); });
  const remove = useAction(async (id: string) => { await api(`lawyer/social/channels/${id}`, { method: "DELETE" }); setConfirm(null); await reload(); toast(t("kit.channelRemoved")); });
  const list = (data?.channels ?? []).filter((c) => c.platform === "FACEBOOK" || c.platform === "INSTAGRAM");
  return (
    <div className="max-w-3xl space-y-5">
      <SocialWhyBanner />
      {metaError && <Alert tone="red">{t(`ai.metaError.${metaError}`)}</Alert>}
      {write && pendingId && <Picker base="lawyer/social" pendingId={pendingId} onDone={() => { router.replace("/dashboard/channels?tab=meta"); void reload(); }} />}
      {write && (
        <Section title={t("lw.ch.connect")} icon="link" subtitle={data && !data.loginAvailable ? t("ai.loginNotReady") : t("lw.ch.connectHint")}>
          <Button onClick={() => void start.run()} loading={start.loading} disabled={!data?.loginAvailable}>{t("ai.loginFacebook")}</Button>
          <ErrorText error={start.error ?? remove.error} />
        </Section>
      )}
      {!data ? <Loading /> : list.length === 0 ? <Empty icon="chat" title={t("ai.noChannels")} /> : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {list.map((c) => (
            <li key={c.id} className="flex items-center gap-3 rounded-[16px] bg-surface p-4 ring-1 ring-line">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px] bg-surface-2 ring-1 ring-inset ring-line"><ChannelIcon channel={c.platform} className="h-5 w-5" /></span>
              <div className="min-w-0 flex-1"><p className="truncate text-[13.5px] font-semibold text-ink">{c.name || t(`ai.platform.${c.platform}`)}</p><p className="truncate text-xs text-muted">{t(`ai.platform.${c.platform}`)}</p></div>
              {write && <button type="button" onClick={() => setConfirm(c)} aria-label={t("ai.disconnect")} className="grid h-9 w-9 place-items-center rounded-[9px] text-faint hover:bg-red-50 hover:text-red-600"><Icon name="close" className="h-4 w-4" /></button>}
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog open={!!confirm} onClose={() => setConfirm(null)} onConfirm={() => confirm && void remove.run(confirm.id)} loading={remove.loading} danger
        title={t("ai.disconnect")} body={confirm ? `${t(`ai.platform.${confirm.platform}`)} · ${confirm.name ?? ""}` : undefined} confirmLabel={t("ai.disconnect")} cancelLabel={t("common.cancel")} />
    </div>
  );
}

function Assistant({ write }: { write: boolean }) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const p = useApi<Profile>("lawyer/profile");
  const handoffs = useApi<Handoff[]>("lawyer/bot/handoffs");
  const [welcome, setWelcome] = useState<string | null>(null);
  const toggle = useAction(async (body: Partial<Profile>) => { await api("lawyer/profile", { method: "PATCH", body }); await p.reload(); });
  const saveWelcome = useAction(async () => { await api("lawyer/profile", { method: "PATCH", body: { botWelcome: welcome ?? "" } }); setWelcome(null); await p.reload(); toast(t("lw.web.saved")); });
  const resume = useAction(async (h: Handoff) => { await api("lawyer/bot/handoffs/resume", { body: { channel: h.channel, userKey: h.userKey } }); await handoffs.reload(); });
  if (!p.data) return <Loading />;
  const d = p.data;
  const fmt = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { dateStyle: "short", timeStyle: "short" });
  const preview = [t("lw.bot.pv.greet"), ...((welcome ?? d.botWelcome) ? [welcome ?? d.botWelcome] : []), t("lw.bot.pv.pick"), ...(d.bookingEnabled ? ["1) حجز استشارة"] : []),
    `${d.bookingEnabled ? 2 : 1}) متابعة حجز أو قضية`, `${d.bookingEnabled ? 3 : 2}) العنوان والمواعيد`, `${d.bookingEnabled ? 4 : 3}) المجالات والأتعاب`, `${d.bookingEnabled ? 5 : 4}) التحدث مع المحامي`].filter(Boolean);
  const row = (k: keyof Profile, title: string, hint: string, disabled = false) => (
    <label className="flex items-center justify-between gap-3 rounded-[14px] bg-surface-2 p-4 ring-1 ring-line">
      <span><b className="block text-ink">{title}</b><span className="text-sm text-muted">{hint}</span></span>
      <Switch disabled={!write || toggle.loading || disabled} label={title} checked={!!d[k]} onChange={(on) => void toggle.run({ [k]: on })} />
    </label>
  );
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <div className="space-y-5">
        <Section title={t("lw.bot.title")} icon="chat" subtitle={t("lw.bot.what")}>
          <div className="space-y-2">
            {row("webChat", t("lw.bot.webChat"), t("lw.bot.webChat.d"))}
            {row("botWeb", t("lw.bot.web"), t("lw.bot.web.d"), !d.webChat)}
            {row("waInbox", t("lw.bot.waInbox"), t("lw.bot.waInbox.d"))}
            {row("botMeta", t("lw.bot.meta"), t("lw.bot.meta.d"))}
            {row("botWhatsapp", t("lw.bot.wa"), t("lw.bot.wa.d"))}
          </div>
          <p className="mt-3 text-xs text-muted">{t("lw.bot.price")}</p>
          <ErrorText error={toggle.error} />
        </Section>
        <Section title={t("lw.bot.welcome")} icon="edit">
          <Field label={t("lw.bot.welcomeLabel")} hint={t("lw.bot.welcomeHint")}><Textarea rows={2} maxLength={300} value={welcome ?? d.botWelcome ?? ""} onChange={(e) => setWelcome(e.target.value)} disabled={!write} /></Field>
          {write && <Button className="mt-3" size="sm" disabled={welcome === null} loading={saveWelcome.loading} onClick={() => void saveWelcome.run()}>{t("common.save")}</Button>}
          <ErrorText error={saveWelcome.error} />
        </Section>
        <Section title={t("lw.bot.handoffs")} icon="users" flush>
          {!handoffs.data?.length ? <div className="p-4"><Empty compact icon="check">{t("lw.bot.noHandoffs")}</Empty></div> : (
            <ul className="divide-y divide-line">{handoffs.data.map((h) => (
              <li key={h.channel + h.userKey} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                <span className="flex min-w-0 items-center gap-2"><ChannelIcon channel={h.channel} className="h-4 w-4" /><span className="truncate text-[13.5px] font-semibold text-ink">{h.name || (h.channel === "WHATSAPP" ? `+${h.userKey}` : t(`ai.platform.${h.channel}`))}</span><span className="text-xs text-muted">{fmt.format(new Date(h.handedOffAt))}</span></span>
                <span className="flex items-center gap-2">
                  {h.channel === "WHATSAPP" && <a href={`https://wa.me/${h.userKey}`} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-brand hover:underline">WhatsApp</a>}
                  {write && <Button size="sm" variant="secondary" loading={resume.loading} onClick={() => void resume.run(h)}>{t("lw.bot.resume")}</Button>}
                </span>
              </li>
            ))}</ul>
          )}
        </Section>
      </div>
      <aside className="lg:sticky lg:top-20 lg:self-start">
        <div className="overflow-hidden rounded-[18px] bg-[#e5ddd5] shadow-card ring-1 ring-line">
          <div className="bg-[#075e54] px-4 py-3 text-sm font-semibold text-white">{t("lw.bot.preview")}</div>
          <div className="p-4"><div className="max-w-[90%] whitespace-pre-line rounded-[12px] rounded-tr-none bg-white p-3 text-[13.5px] leading-relaxed text-[#111] shadow-sm" dir="rtl">{preview.join("\n")}</div>
            <div className="mt-3 flex flex-wrap gap-1.5" dir="rtl">{["حجز استشارة", "العنوان والمواعيد", "التحدث مع المحامي"].map((b) => <span key={b} className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-[#0b7ad1] shadow-sm">{b}</span>)}</div>
            <p className="mt-3 text-[11.5px] text-[#555]">{t("lw.bot.previewHint")}</p></div>
        </div>
      </aside>
    </div>
  );
}

function CommentsTab({ write }: { write: boolean }) {
  const { t } = useI18n();
  const s = useApi<Comments>("lawyer/social/comments/settings");
  const { v: raw, set, status, error } = useAutosave<Comments>("lawyer/social/comments/settings", s.data, { method: "PUT" });
  if (!s.data || !raw) return <Loading />;
  const v = { ...raw, publicReply: raw.publicReply === "STAMP" ? "STAMP" : "OFF" };
  return (
    <Section title={t("lw.cmt.title")} icon="chat" subtitle={t("lw.cmt.what")} className="max-w-3xl">
      <div className="space-y-4">
        <div className="flex justify-end"><SavedChip status={status} /></div>
        <label className="flex items-center justify-between gap-3 rounded-[14px] bg-surface-2 p-4 ring-1 ring-line">
          <span><b className="block text-ink">{t("lw.cmt.public")}</b><span className="text-sm text-muted">{t("lw.cmt.public.d")}</span></span>
          <Switch disabled={!write} label={t("lw.cmt.public")} checked={v.publicReply === "STAMP"} onChange={(on) => set({ publicReply: on ? "STAMP" : "OFF" }, true)} />
        </label>
        {v.publicReply === "STAMP" && <Field label={t("lw.cmt.stamp")}><Input maxLength={300} value={v.stampText ?? ""} placeholder={t("lw.cmt.stampPh")} onChange={(e) => set({ stampText: e.target.value })} disabled={!write} /></Field>}
        <label className="flex items-center justify-between gap-3 rounded-[14px] bg-surface-2 p-4 ring-1 ring-line">
          <span><b className="block text-ink">{t("lw.cmt.dm")}</b><span className="text-sm text-muted">{t("lw.cmt.dm.d")}</span></span>
          <Switch disabled={!write} label={t("lw.cmt.dm")} checked={v.dmEnabled} onChange={(on) => set({ dmEnabled: on }, true)} />
        </label>
        <ErrorText error={error} />
      </div>
    </Section>
  );
}

function LibraryTab({ write }: { write: boolean }) {
  const { t, locale } = useI18n();
  const lib = useApi<Library>("lawyer/social/library");
  const p = useApi<Profile>("lawyer/profile");
  const toggle = useAction(async (on: boolean) => { await api("lawyer/profile", { method: "PATCH", body: { postLibrary: on } }); await p.reload(); await lib.reload(); });
  if (!lib.data || !p.data) return <Loading />;
  const fmt = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { dateStyle: "medium", timeStyle: "short" });
  return (
    <div className="space-y-5">
      <Section title={t("lw.lib.title")} icon="calendar" subtitle={t("lw.lib.what")}>
        <label className="flex items-center justify-between gap-3 rounded-[14px] bg-surface-2 p-4 ring-1 ring-line">
          <span><b className="block text-ink">{t("lw.lib.on")}</b><span className="text-sm text-muted">{t("lw.lib.on.d")}</span></span>
          <Switch disabled={!write || toggle.loading} label={t("lw.lib.on")} checked={p.data.postLibrary} onChange={(on) => void toggle.run(on)} />
        </label>
        {!lib.data.connected && <div className="mt-3"><Alert tone="amber">{t("lw.lib.needPage")}</Alert></div>}
        <ErrorText error={toggle.error} />
        <p className="mt-4 text-sm font-semibold text-ink">{t("lw.lib.signature")}</p>
        <pre className="mt-1 whitespace-pre-wrap rounded-[12px] bg-surface-2 p-3 font-sans text-[13px] text-ink-2 ring-1 ring-line" dir="rtl">{lib.data.signature.trim()}</pre>
      </Section>
      <Section title={t("lw.lib.items", { n: lib.data.items.length })} icon="grid">
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {lib.data.items.map((i) => (
            <li key={i.id} className="overflow-hidden rounded-[14px] bg-surface ring-1 ring-line">
              {i.videoPath
                ? <video src={i.videoPath} className="aspect-[4/5] w-full bg-black object-cover" muted playsInline controls preload="none" poster={i.imagePath} />
                /* eslint-disable-next-line @next/next/no-img-element */
                : i.imagePath ? <img src={i.imagePath} alt="" loading="lazy" className="aspect-[4/5] w-full object-cover" /> : null}
              <div className="p-2.5"><Badge tone={i.kind === "REEL" ? "amber" : "slate"}>{i.kind === "REEL" ? t("lw.lib.reel") : t("lw.lib.post")} {i.seq}</Badge><p className="mt-1.5 line-clamp-2 text-xs text-muted">{i.caption.split("\n")[0]}</p></div>
            </li>
          ))}
        </ul>
      </Section>
      <Section title={t("lw.lib.mine")} icon="clock" flush>
        {lib.data.posts.length === 0 ? <div className="p-4"><Empty compact icon="calendar">{t("lw.lib.none")}</Empty></div> : (
          <ul className="divide-y divide-line">{lib.data.posts.map((x) => (
            <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
              <span className="min-w-0 font-semibold text-ink">{x.kind === "REEL" ? t("lw.lib.reel") : t("lw.lib.post")} {x.seq} · <span className="font-normal text-muted">{x.postedAt ?? x.scheduledAt ? fmt.format(new Date((x.postedAt ?? x.scheduledAt)!)) : "—"}</span></span>
              <span className="flex items-center gap-2">{x.channels.map((c) => <ChannelIcon key={c} channel={c} className="h-4 w-4" />)}
                <Badge tone={x.status === "POSTED" ? "green" : x.status === "FAILED" ? "red" : "amber"}>{t(`lw.lib.s.${x.status}`)}</Badge></span>
              {x.results.some((r) => !r.ok && r.error) && <p className="w-full text-xs text-red-700">{x.results.filter((r) => !r.ok).map((r) => `${r.channel}: ${r.error}`).join(" · ")}</p>}
            </li>
          ))}</ul>
        )}
      </Section>
    </div>
  );
}
