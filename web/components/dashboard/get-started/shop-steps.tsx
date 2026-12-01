"use client";

import { useState } from "react";
import { api } from "@/lib/client";
import { useApi } from "../../hooks";
import { useI18n } from "../../i18n-provider";
import { Icon } from "../../icons";
import { Switch } from "../../overlay";
import { useToast } from "../../toast";
import { Alert, Button, ErrorText, Loading } from "../../ui";
import EvolutionCard from "../evolution-card";
import { MarketingCard, type StoreProfile } from "../store-identity";
import WaReportCard from "../wa-report";
import type { StepCtx } from "./fields-step";
import { useL } from "./kit";
import { VisibilityChecklist } from "./visibility";

const link = "inline-flex min-h-11 items-center gap-2 rounded-full bg-surface-2 px-4 text-sm font-semibold text-ink ring-1 ring-line transition hover:bg-surface";
type Domain = { id: string; host: string; verified: boolean; primary: boolean };

// ---------------------------------------------------------------------------------------------------------------------------- shop: payment and delivery
type Pm = { method: string; enabled: boolean };
/** Which ways customers can pay (switches) and a pointer to the delivery methods and zones, which have their own screen. */
export function SalesStep({ ctx }: { ctx: StepCtx }) {
  const { L } = useL();
  const { t } = useI18n();
  const toast = useToast();
  const methods = useApi<Pm[]>("store/payment-methods");
  const ships = useApi<unknown[]>("store/shipping-methods");
  const [err, setErr] = useState<unknown>(null);
  if (!methods.data) return methods.error ? <ErrorText error={methods.error} /> : <Loading variant="detail" />;
  const set = async (method: string, enabled: boolean) => { setErr(null); try { await api("store/payment-methods", { method: "PUT", body: { method, enabled } }); await methods.reload(); await ctx.markDone(); toast(L("اتحفظ", "Saved")); } catch (e) { setErr(e); } };
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <p className="text-sm font-semibold text-ink">{L("طرق الدفع", "Payment methods")}</p>
        {methods.data.map((m) => (
          <label key={m.method} className="flex items-center justify-between gap-3 rounded-[14px] bg-surface-2 p-3.5 ring-1 ring-line"><span className="text-sm font-medium text-ink">{t(`pay.${m.method}`)}</span><Switch checked={m.enabled} onChange={(v) => void set(m.method, v)} label={t(`pay.${m.method}`)} /></label>
        ))}
      </div>
      <div className="rounded-[16px] bg-surface-2 p-4 ring-1 ring-line">
        <p className="text-sm text-muted">{L("طرق الشحن عندك", "Delivery methods you have")}</p>
        <p className="font-display text-3xl font-semibold text-ink tnum">{Array.isArray(ships.data) ? ships.data.length : "…"}</p>
        <div className="mt-3 flex flex-wrap gap-2"><a href="/dashboard/settings?tab=sales" target="_blank" rel="noopener" className={link}><Icon name="truck" className="h-4 w-4" />{L("ضيف وعدّل طرق الشحن والمناطق", "Add and edit delivery methods and zones")}</a><Button variant="secondary" onClick={() => void ships.reload()}>{L("حدّث", "Refresh")}</Button></div>
      </div>
      <ErrorText error={err} />
      <Button variant="secondary" onClick={() => void ctx.markDone()}>{L("تمام، كمّل", "Done, continue")}</Button>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------------------- shop / service: Google, tracking and the directory
function CopyUrl({ path }: { path: string }) {
  const { L } = useL();
  const toast = useToast();
  return (
    <div className="flex items-center justify-between gap-3 rounded-[12px] bg-surface p-3 ring-1 ring-line">
      <code dir="ltr" className="min-w-0 truncate text-[13px] text-ink-2">{path}</code>
      <button type="button" onClick={() => { void navigator.clipboard?.writeText(`${window.location.origin}${path}`); toast(L("اتنسخ الرابط", "Link copied")); }} className="shrink-0 rounded-full bg-surface-2 px-3 py-1.5 text-xs font-semibold text-ink ring-1 ring-line hover:bg-surface">{L("انسخ", "Copy")}</button>
    </div>
  );
}

/** What gets the shop found and measured: address, directory categories, Google Business Profile, product feeds for Google and Meta, and the tracking pixels. */
export function StoreGoogleStep({ ctx }: { ctx: StepCtx }) {
  const { L } = useL();
  const shop = ctx.type === "STORE";
  const profile = useApi<StoreProfile & Record<string, unknown>>("store/profile");
  const domains = useApi<Domain[]>("tenant/domains");
  if (!profile.data) return profile.error ? <ErrorText error={profile.error} /> : <Loading variant="detail" />;
  const p = profile.data;
  const verified = (domains.data ?? []).some((d) => d.verified);
  const has = (k: string) => typeof p[k] === "string" && String(p[k]).trim().length > 0;
  const cats = Array.isArray(p.categories) ? (p.categories as unknown[]).length : 0;
  return (
    <div className="space-y-5">
      <VisibilityChecklist title={L("جاهزيتك للظهور والقياس", "Your readiness to be found and measured")} checks={[
        { ok: has("shortDescription") && has("about"), label: L("وصف قصير ونبذة عنك", "A short description and an about text"), fix: { href: "/dashboard/start?tab=identity", label: L("الهوية", "Identity") } },
        { ok: has("addressText") || has("mapsUrl"), label: L("عنوان أو رابط خريطة", "An address or map link"), fix: { href: "/dashboard/start?tab=contact", label: L("التواصل", "Contact") } },
        { ok: cats > 0, label: L("نشاطك مصنّف في الدليل", "Your business is categorised in the directory"), fix: { href: "/dashboard/settings?tab=profile", label: L("التصنيف", "Categories") } },
        { ok: verified, label: L("عندك عنوان موقع مفعّل", "You have an active website address"), fix: { href: "/dashboard/domains", label: L("العناوين", "Addresses") } },
        { ok: has("metaPixelId") || has("gaId") || has("tiktokPixelId"), label: L("متابعة الزوار (بيكسل أو جوجل أناليتكس)", "Visitor tracking (a pixel or Google Analytics)") },
      ]} />
      <MarketingCard profile={p} reload={() => void profile.reload()} />
      {shop ? (
        <div className="space-y-2 rounded-[16px] bg-surface-2 p-4 ring-1 ring-line">
          <h3 className="font-display text-base font-semibold text-ink">{L("ملفات المنتجات لجوجل وفيسبوك", "Product feeds for Google and Facebook")}</h3>
          <p className="text-sm text-muted">{L("الصق الرابط في Google Merchant Center أو Meta Commerce Manager وهتظهر منتجاتك في الإعلانات والمتاجر من غير ما تضيفها يدوي.", "Paste the link in Google Merchant Center or Meta Commerce Manager and your products show in ads and shops without adding them by hand.")}</p>
          <CopyUrl path="/feeds/google.xml" /><CopyUrl path="/feeds/facebook.csv" />
          <div className="flex flex-wrap gap-2"><a href="https://merchants.google.com" target="_blank" rel="noopener noreferrer" className={link}>Google Merchant Center</a><a href="https://business.facebook.com/commerce" target="_blank" rel="noopener noreferrer" className={link}>Meta Commerce Manager</a></div>
        </div>
      ) : null}
      <div className="rounded-[16px] bg-surface-2 p-4 ring-1 ring-line">
        <h3 className="font-display text-base font-semibold text-ink">{L("ملفك على Google Business", "Your Google Business Profile")}</h3>
        <p className="mt-1 text-sm text-muted">{L("ده أهم سبب لظهورك في خرائط جوجل. استخدم نفس الاسم والعنوان والتليفون الموجودين هنا، وضيف رابط موقعك.", "This is the main reason a business shows on Google Maps. Use the same name, address and phone as here, and add your website link.")}</p>
        <div className="mt-3 flex flex-wrap gap-2"><a href="https://business.google.com/create" target="_blank" rel="noopener noreferrer" className={link}><Icon name="pin" className="h-4 w-4" />{L("افتح Google Business", "Open Google Business")}</a><a href="/dashboard/domains" target="_blank" rel="noopener" className={link}><Icon name="globe" className="h-4 w-4" />{L("عنوان الموقع", "Website address")}</a></div>
      </div>
      <Button variant="secondary" onClick={() => void ctx.markDone()}>{L("تمام، كمّل", "Done, continue")}</Button>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------------------- shop / service: WhatsApp
export function StoreWhatsAppStep({ ctx }: { ctx: StepCtx }) {
  const { L } = useL();
  return (
    <div className="space-y-5">
      <Alert tone="blue">{L("اربط رقم واتساب نشاطك بالـ QR (مجاناً) وفعّل التقرير اليومي بملخص شغلك.", "Link your business WhatsApp number with the QR code (free) and turn on the daily report with a summary of your day.")}</Alert>
      <EvolutionCard write />
      <WaReportCard />
      <Button variant="secondary" onClick={() => void ctx.markDone()}>{L("تمام، كمّل", "Done, continue")}</Button>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------------------- shop / service: social posts with approval
/** Posts prepared for the shop wait for its approval on the marketing screen; this step shows whether a page is connected and opens that screen. */
export function StorePostsStep({ ctx }: { ctx: StepCtx }) {
  const { L } = useL();
  const ch = useApi<{ channels: { platform: string }[] }>("tenant/channels");
  if (!ch.data) return ch.error ? <ErrorText error={ch.error} /> : <Loading variant="detail" />;
  const pages = ch.data.channels.filter((c) => c.platform === "FACEBOOK" || c.platform === "INSTAGRAM").length;
  return (
    <div className="space-y-4">
      {pages === 0
        ? <Alert tone="amber">{L("اربط صفحة فيسبوك أو إنستجرام الأول من الخطوة اللي فاتت، وبعدين فعّل الخطة.", "Connect a Facebook or Instagram page in the previous step first, then use the plan.")}</Alert>
        : <Alert tone="blue">{L(`عندك ${pages} صفحة مربوطة. المنشورات بتتجهز لك وبتنزل بعد موافقتك.`, `You have ${pages} connected page(s). Posts are prepared for you and go out after you approve them.`)}</Alert>}
      <p className="text-sm text-muted">{L("في خطة المنشورات بتشوف كل بوست قبل نزوله، وتوافق عليه أو تعدّله أو تتخطاه. ولا حاجة بتنزل من غير موافقتك.", "In the posts plan you see each post before it goes out and approve, edit or skip it. Nothing is published without your approval.")}</p>
      <div className="flex flex-wrap gap-2"><a href="/dashboard/marketing?tab=plan" target="_blank" rel="noopener" className={link}><Icon name="sparkles" className="h-4 w-4 text-amber-600" />{L("افتح خطة المنشورات", "Open the posts plan")}</a><Button variant="secondary" onClick={() => void ch.reload()}>{L("حدّث", "Refresh")}</Button></div>
      <Button variant="secondary" onClick={() => void ctx.markDone()}>{L("تمام، خلصت", "Done, finish")}</Button>
    </div>
  );
}
