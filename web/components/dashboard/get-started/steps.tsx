"use client";

import { useState, type ReactNode } from "react";
import LawyerHours from "@/app/t-lawyer/dashboard/hours/page";
import LawyerServices from "@/app/t-lawyer/dashboard/services/page";
import ClinicServices from "@/app/t-clinic/dashboard/services/page";
import { CLINIC_LOOKS, CLINIC_TEMPLATE_IDS } from "@/components/clinic/templates";
import { api } from "@/lib/client";
import { LAWYER_LOOKS, LAWYER_TEMPLATE_IDS } from "@/lib/lawyer-templates";
import { fileUrl } from "@/lib/media";
import { exampleServices, type BizType } from "@/lib/get-started/example-content";
import { useApi } from "../../hooks";
import { Icon, type IconName } from "../../icons";
import { useToast } from "../../toast";
import { Alert, Button, ErrorText, Field, Loading } from "../../ui";
import { ImageUploader } from "../../uploader";
import { AddDialog } from "@/components/lawyer/add-dialog";
import { TemplateGallery } from "../template-gallery";
import TemplatePicker from "../template-picker";
import { DoctorsWebsiteCard as DoctorsCard } from "../clinic-website";
import { FieldsStep, useStepSave, type FieldDef, type SaveResult, type StepCtx } from "./fields-step";
import { DemoNotice, useL } from "./kit";
import { STEP_KEYS } from "@/lib/get-started/step-keys";
import { ConnectStep } from "./connect-step";
import BrandingCard from "../branding";
import { BookingStep, CredentialsStep, GoogleStep, ProofStep, WhatsAppStep } from "./lawyer-steps";
import { SalesStep, StoreGoogleStep, StorePostsStep, StoreWhatsAppStep } from "./shop-steps";
import { ClinicBookingStep, ClinicDirectoryStep, ClinicWebsiteStep } from "./clinic-steps";
import ClinicSchedule from "@/app/t-clinic/dashboard/schedule/page";

type Pair = [string, string];
export type StepDef = { key: string; title: Pair; hint: Pair; icon: IconName; siteHref?: string | ((ctx: StepCtx, state: { template?: string }) => string); render: (ctx: StepCtx) => ReactNode };

const PROFILE: Record<BizType, string> = { STORE: "store/profile", SERVICE: "store/profile", CLINIC: "clinic/profile", LAWYER: "lawyer/profile" };

// ---------------------------------------------------------------------------------------------------------------------------- logo / photo and cover
function MediaStep({ ctx }: { ctx: StepCtx }) {
  const { L } = useL();
  const toast = useToast();
  const lawyer = ctx.type === "LAWYER";
  const branding = useApi<{ logoFileId?: string }>(lawyer ? null : "tenant/branding");
  const profile = useApi<Record<string, unknown>>(PROFILE[ctx.type]);
  const [err, setErr] = useState<unknown>(null);
  const mainUrl = lawyer ? (profile.data?.photoUrl as string | null | undefined) : branding.data?.logoFileId ? fileUrl(branding.data.logoFileId, "thumb") : null;
  const coverUrl = lawyer ? (profile.data?.coverUrl as string | null | undefined) : profile.data?.coverFileId ? fileUrl(String(profile.data.coverFileId), "thumb") : null;
  const run = async (fn: () => Promise<unknown>, done?: boolean) => {
    setErr(null);
    try { await fn(); await Promise.all([branding.reload(), profile.reload()]); if (done) await ctx.markDone(); toast(L("اتحفظ", "Saved")); } catch (e) { setErr(e); }
  };
  if (profile.loading && !profile.data) return <Loading variant="detail" />;
  return (
    <div className="space-y-5">
      <Alert tone="amber"><b>{L("ارفع صورتك الحقيقية، لأنها اللي هتبني ثقة زوارك.", "Upload your real picture, because it is what builds your visitors' trust.")}</b></Alert>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={lawyer ? L("صورتك الشخصية", "Your photo") : L("الشعار", "Logo")}>
          <div className="space-y-2">
            <div className="grid h-32 w-32 place-items-center overflow-hidden rounded-[16px] bg-surface-2 ring-1 ring-line">
              {/* eslint-disable-next-line @next/next/no-img-element -- the owner's own uploaded picture */}
              {mainUrl ? <img src={mainUrl} alt="" className="h-full w-full object-cover" /> : <Icon name="camera" className="h-8 w-8 text-faint" />}
            </div>
            <ImageUploader category="LOGO" aspect={lawyer ? 4 / 5 : 1} label={lawyer ? L("ارفع صورتك", "Upload your photo") : L("ارفع الشعار", "Upload the logo")}
              onUploaded={(id) => void run(() => (lawyer ? api("lawyer/profile", { method: "PATCH", body: { photoUrl: fileUrl(id, "medium") } }) : api("tenant/branding", { method: "PATCH", body: { logoFileId: id } })), true)} />
          </div>
        </Field>
        <Field label={L("صورة الغلاف", "Cover picture")}>
          <div className="space-y-2">
            <div className="grid h-32 w-full place-items-center overflow-hidden rounded-[16px] bg-surface-2 ring-1 ring-line">
              {/* eslint-disable-next-line @next/next/no-img-element -- the owner's own uploaded picture */}
              {coverUrl ? <img src={coverUrl} alt="" className="h-full w-full object-cover" /> : <Icon name="camera" className="h-8 w-8 text-faint" />}
            </div>
            <ImageUploader category={lawyer ? "LOGO" : "PRODUCT_IMAGE"} aspect={16 / 7} label={L("ارفع الغلاف", "Upload the cover")}
              onUploaded={(id) => void run(() => (lawyer ? api("lawyer/profile", { method: "PATCH", body: { coverUrl: fileUrl(id, "original") } }) : api(PROFILE[ctx.type], { method: "PATCH", body: { coverFileId: id } })))} />
          </div>
        </Field>
      </div>
      <ErrorText error={err} />
      {!mainUrl ? <Button variant="ghost" onClick={() => void ctx.markDone()}>{L("هكمّلها بعدين", "I will add it later")}</Button> : null}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------------------- services (lawyer / clinic)
/** The existing services screen, plus a button that adds a few example services the owner then edits (no prices are invented). */
function ServicesStep({ ctx }: { ctx: StepCtx }) {
  const { L, locale } = useL();
  const toast = useToast();
  const toggle = useApi<unknown[]>(ctx.type === "LAWYER" ? "lawyer/services" : "clinic/services");
  const [busy, setBusy] = useState(false), [err, setErr] = useState<unknown>(null), [key, setKey] = useState(0);
  const demo = ctx.saved?.demo?.includes("services");
  const addExamples = async () => {
    setBusy(true); setErr(null);
    try {
      const have = new Set(((toggle.data ?? []) as { name: string }[]).map((s) => s.name));
      for (const ex of exampleServices(ctx.type, locale)) {
        if (have.has(ex.name)) continue;
        if (ctx.type === "LAWYER") await api("lawyer/services", { body: { name: ex.name, description: ex.description, durationMinutes: 30, priceMinor: null, mode: "OFFICE", active: true } });
        else await api("clinic/services", { body: { name: ex.name, durationMinutes: 30 } });
      }
      await ctx.setDemo(["services"], []);
      await toggle.reload(); setKey((k) => k + 1); toast(L("أضفنا أمثلة: عدّلها", "Examples added: edit them"));
    } catch (e) { setErr(e); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-4">
      {demo ? <DemoNotice /> : null}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => void addExamples()} disabled={busy} className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-surface-2 px-4 text-sm font-semibold text-ink ring-1 ring-line transition hover:bg-surface disabled:opacity-60"><Icon name="sparkles" className="h-4 w-4 text-amber-600" />{L("اكتب أمثلة للخدمات", "Add example services")}</button>
        {demo ? <Button variant="secondary" onClick={() => void ctx.setDemo([], ["services"])}>{L("عدّلت الأمثلة", "I have edited the examples")}</Button> : null}
        <Button variant="ghost" onClick={() => void ctx.markDone()}>{L("تمام، كمّل", "Done, continue")}</Button>
      </div>
      <ErrorText error={err} />
      <div key={key}>{ctx.type === "LAWYER" ? <LawyerServices /> : <ClinicServices />}</div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------------------- the pages that already do the job
function Embedded({ ctx, children, doneLabel, auto }: { ctx: StepCtx; children: ReactNode; doneLabel?: string; auto?: boolean }) {
  const { L } = useL();
  useStepSave(ctx, async () => true, !!auto);
  return (
    <div className="space-y-4">
      <div>{children}</div>
      {auto ? null : <Button variant="secondary" onClick={() => void ctx.markDone()}>{doneLabel ?? L("تمام، كمّل", "Done, continue")}</Button>}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------------------- shop: products (the complex form stays where it is)
function ProductsStep({ ctx }: { ctx: StepCtx }) {
  const { L } = useL();
  const products = useApi<{ meta?: { total: number } }>("store/products?pageSize=1");
  const total = products.data?.meta?.total;
  const link = "inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold ring-1 ring-line transition hover:bg-surface";
  return (
    <div className="space-y-4">
      <div className="rounded-[16px] bg-surface-2 p-4 ring-1 ring-line">
        <p className="text-sm text-muted">{L("المنتجات عندك دلوقتي", "Products you have now")}</p>
        <p className="font-display text-3xl font-semibold text-ink tnum">{total ?? "…"}</p>
      </div>
      <Alert tone="blue">{L("إضافة المنتج فيها صور وأسعار ومقاسات، فبتتم من شاشة المنتجات. افتحها في تبويب جديد وارجع هنا لما تخلص.", "Adding a product involves photos, prices and sizes, so it is done on the products screen. Open it in a new tab and come back here when you are done.")}</Alert>
      <div className="flex flex-wrap gap-2">
        <a href="/dashboard/products/new" target="_blank" rel="noopener" className={`${link} bg-brand text-white ring-0 hover:brightness-110`}><Icon name="plus" className="h-4 w-4" />{L("أضف منتج", "Add a product")}</a>
        <a href="/dashboard/welcome" target="_blank" rel="noopener" className={`${link} bg-surface-2 text-ink`}><Icon name="sparkles" className="h-4 w-4 text-amber-600" />{L("المساعد الذكي لإضافة المنتجات (بنقاط)", "Smart assistant to add products (uses points)")}</a>
        <a href="/dashboard/products" target="_blank" rel="noopener" className={`${link} bg-surface-2 text-ink`}>{L("كل المنتجات", "All products")}</a>
        <Button variant="secondary" onClick={() => void products.reload()}>{L("حدّث العدد", "Refresh the count")}</Button>
      </div>
      <Button onClick={() => void ctx.markDone()} disabled={(total ?? 0) === 0}>{L("تمام، كمّل", "Done, continue")}</Button>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------------------- service business: services
function ServiceBizServicesStep({ ctx }: { ctx: StepCtx }) {
  const { L } = useL();
  const list = useApi<unknown[]>("store/services");
  const link = "inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold ring-1 ring-line transition hover:bg-surface";
  return (
    <div className="space-y-4">
      <div className="rounded-[16px] bg-surface-2 p-4 ring-1 ring-line">
        <p className="text-sm text-muted">{L("الخدمات عندك دلوقتي", "Services you have now")}</p>
        <p className="font-display text-3xl font-semibold text-ink tnum">{Array.isArray(list.data) ? list.data.length : "…"}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <a href="/dashboard/bookings?tab=services" target="_blank" rel="noopener" className={`${link} bg-brand text-white ring-0 hover:brightness-110`}><Icon name="plus" className="h-4 w-4" />{L("أضف وعدّل الخدمات", "Add and edit services")}</a>
        <a href="/dashboard/bookings?tab=hours" target="_blank" rel="noopener" className={`${link} bg-surface-2 text-ink`}><Icon name="clock" className="h-4 w-4" />{L("مواعيد الحجز", "Booking hours")}</a>
        <Button variant="secondary" onClick={() => void list.reload()}>{L("حدّث", "Refresh")}</Button>
      </div>
      <Button onClick={() => void ctx.markDone()}>{L("تمام، كمّل", "Done, continue")}</Button>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------------------- lawyer: practice areas and design
type Area = { key: string; title: string; description: string; icon: string };
function AreasStep({ ctx }: { ctx: StepCtx }) {
  const { L, locale } = useL();
  const toast = useToast();
  const profile = useApi<{ practiceAreas?: Area[] }>("lawyer/profile");
  const meta = useApi<{ practiceAreas: { key: string; nameAr: string; nameEn: string; icon: string }[] }>("lawyer/meta");
  const [otherOpen, setOtherOpen] = useState(false);
  const [areas, setAreas] = useState<Area[] | null>(null), [err, setErr] = useState<unknown>(null);
  useStepSave(ctx, save);
  const cur = areas ?? profile.data?.practiceAreas ?? [];
  const toggle = (a: { key: string; nameAr: string; nameEn: string; icon: string }) => {
    if (a.key === "other" && !cur.some((x) => x.key === "other")) { setOtherOpen(true); return; }   // «other» needs the exact specialty written first
    setAreas(cur.some((x) => x.key === a.key) ? cur.filter((x) => x.key !== a.key) : [...cur, { key: a.key, title: locale === "ar" ? a.nameAr : a.nameEn, description: "", icon: a.icon }]); };
  async function save(): Promise<SaveResult> {
    if (areas === null) return cur.length > 0 ? true : "partial";   // nothing changed
    if (cur.some((x) => x.key === "other" && !x.title.trim())) { setOtherOpen(true); return false; }
    setErr(null);
    try { await api("lawyer/profile", { method: "PATCH", body: { practiceAreas: cur } }); setAreas(null); await profile.reload(); toast(L("اتحفظ", "Saved")); return cur.length > 0 ? true : "partial"; } catch (e) { setErr(e); return false; }
  }
  if (!profile.data || !meta.data) return <Loading variant="cards" />;
  return (
    <div className="space-y-4">
      <Alert tone="amber"><b>{L("اختار تخصصاتك. بتظهر في موقعك لموكلينك.", "Pick your practice areas. They show on your website to your clients.")}</b></Alert>
      <div className="flex flex-wrap gap-2">
        {meta.data.practiceAreas.map((a) => { const on = cur.some((x) => x.key === a.key); return <button key={a.key} type="button" aria-pressed={on} onClick={() => toggle(a)} className={`min-h-11 rounded-full px-4 text-sm font-semibold ring-1 transition ${on ? "bg-ink text-white ring-ink" : "bg-surface text-ink ring-line hover:bg-surface-2"}`}>{on ? "✓ " : ""}{on && a.key === "other" ? cur.find((x) => x.key === "other")?.title : locale === "ar" ? a.nameAr : a.nameEn}</button>; })}
      </div>
      {otherOpen ? <AddDialog title={L("اكتب تخصصك بالظبط", "Write your exact specialty")} intro={L("اختيار «أخرى» لازم يتكتب فيه التخصص، وهو اللي هيظهر في موقعك لموكلينك.", "«Other» needs your exact specialty; it is what shows on your website to your clients.")}
        fields={[{ key: "title", label: L("التخصص", "Specialty"), required: true, placeholder: L("مثال: قانون الملاحة البحرية", "e.g. Maritime law") }]}
        onClose={() => setOtherOpen(false)}
        onAdd={(x) => { setAreas([...cur, { key: "other", title: x.title, description: "", icon: "📁" }]); setOtherOpen(false); }} /> : null}
      <ErrorText error={err} />
    </div>
  );
}

const LAWYER_DESIGNS = LAWYER_TEMPLATE_IDS.filter((id) => !id.startsWith("ln-"));
function LawyerDesignStep({ ctx }: { ctx: StepCtx }) {
  const { L } = useL();
  const toast = useToast();
  const profile = useApi<{ template?: string }>("lawyer/profile");
  const [err, setErr] = useState<unknown>(null);
  const pick = async (id: string) => { setErr(null); try { await api("lawyer/profile", { method: "PATCH", body: { template: id } }); await profile.reload(); await ctx.markDone(); toast(L("اتغيّر التصميم", "Design changed")); } catch (e) { setErr(e); } };
  if (!profile.data) return <Loading variant="cards" />;
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">{L("اختار تصميم موقعك وبعدين اضغط «شاهد موقعك» تشوفه.", "Pick your website design, then press «See your website».")}</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {LAWYER_DESIGNS.map((id) => {
          const look = LAWYER_LOOKS[id], on = profile.data?.template === id;
          return (
            <button key={id} type="button" onClick={() => void pick(id)} className={`overflow-hidden rounded-2xl text-start ring-2 transition ${on ? "ring-amber-500" : "ring-line hover:ring-line-strong"}`}>
              <div className="relative h-24 p-4" style={{ background: look.bg }}>
                <div className="h-2 w-14 rounded-full" style={{ background: look.accent }} /><div className="mt-3 h-3 w-28 rounded-full bg-white/70" /><div className="mt-2 h-2 w-20 rounded-full bg-white/40" />
                {on ? <span className="absolute start-3 top-3 grid h-6 w-6 place-items-center rounded-full bg-white text-[#14213d] shadow"><Icon name="check" className="h-4 w-4" /></span> : null}
              </div>
              <div className="bg-surface p-3 text-sm font-semibold capitalize text-ink">{id}</div>
            </button>
          );
        })}
      </div>
      <ErrorText error={err} />
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------------------- field lists
const T = (ar: string, en: string): Pair => [ar, en];
const f = (key: string, ar: string, en: string, o: Partial<FieldDef> = {}): FieldDef => ({ key, label: T(ar, en), ...o });
const SOCIAL: FieldDef[] = [
  f("facebookUrl", "رابط فيسبوك", "Facebook link", { ltr: true, placeholder: T("https://facebook.com/...", "https://facebook.com/...") }),
  f("instagramUrl", "رابط إنستجرام", "Instagram link", { ltr: true, placeholder: T("https://instagram.com/...", "https://instagram.com/...") }),
  f("tiktokUrl", "رابط تيك توك", "TikTok link", { ltr: true }),
];

function storeSteps(service: boolean): StepDef[] {
  const label = service ? T("اسم النشاط", "Business name") : T("اسم المتجر", "Shop name");
  return [
    { key: "identity", title: T("هويتك", "Your identity"), hint: T("اسمك ووصف قصير يظهر أول ما الزائر يفتح موقعك.", "Your name and a short description visitors see first."), icon: "home",
      render: (c) => <FieldsStep ctx={c} endpoint="store/profile" fields={[f("storeName", label[0], label[1], { required: true }), f("shortDescription", "وصف قصير", "Short description"), f("about", "عنّا", "About us", { multiline: true }), f("announcement", "إعلان أعلى الموقع", "Announcement bar")]} /> },
    { key: "media", title: T("الشعار والغلاف", "Logo and cover"), hint: T("الصور اللي بتعرّف الناس بيك.", "The pictures that make you recognisable."), icon: "camera", render: (c) => <MediaStep ctx={c} /> },
    { key: "contact", title: T("التواصل والمواعيد", "Contact and hours"), hint: T("إزاي العميل يوصلك، وإمتى تكون فاتح.", "How customers reach you, and when you are open."), icon: "phone",
      render: (c) => <FieldsStep ctx={c} endpoint="store/profile" hours fields={[f("whatsapp", "رقم الواتساب", "WhatsApp number", { ltr: true }), f("addressText", "العنوان", "Address"), f("mapsUrl", "رابط الخريطة", "Map link", { ltr: true }), ...SOCIAL, f("closedMessage", "رسالة وقت الإغلاق", "Message when closed")]} /> },
    { key: "policies", title: T("السياسات", "Policies"), hint: T(service ? "الخصوصية والشروط اللي بتظهر لعملائك." : "الشحن والاسترجاع والخصوصية والشروط اللي بتظهر لعملائك.", service ? "The privacy and terms your customers see." : "The shipping, return, privacy and terms texts your customers see."), icon: "shield", siteHref: "/",
      render: (c) => <FieldsStep ctx={c} endpoint="store/profile" fields={service ? [f("privacyPolicy", "سياسة الخصوصية", "Privacy policy", { multiline: true }), f("termsText", "الشروط والأحكام", "Terms", { multiline: true })] : [f("shippingPolicy", "سياسة الشحن", "Shipping policy", { multiline: true }), f("returnPolicy", "سياسة الاسترجاع", "Return policy", { multiline: true }), f("privacyPolicy", "سياسة الخصوصية", "Privacy policy", { multiline: true }), f("termsText", "الشروط والأحكام", "Terms", { multiline: true })]} /> },
    service
      ? { key: "services", title: T("الخدمات", "Services"), hint: T("الخدمات اللي بتقدمها ومواعيد الحجز.", "The services you offer and the booking hours."), icon: "services", render: (c) => <ServiceBizServicesStep ctx={c} /> }
      : { key: "products", title: T("المنتجات", "Products"), hint: T("ضيف أول منتجاتك عشان المتجر يبان كامل.", "Add your first products so the shop looks complete."), icon: "box", render: (c) => <ProductsStep ctx={c} /> },
    ...(service ? [] : [{ key: "sales", title: T("الدفع والتوصيل", "Payment and delivery"), hint: T("طرق الدفع وطرق الشحن.", "How customers pay and how you deliver."), icon: "billing" as IconName, render: (c: StepCtx) => <SalesStep ctx={c} /> }]),
    { key: "design", title: T("القالب والألوان", "Design and colours"), hint: T("اختار شكل موقعك. بعد المنتجات عشان القوالب بتتأثر بعددها.", "Pick how your site looks. After the products, because designs depend on how many you have."), icon: "palette",
      render: (c) => <Embedded ctx={c}><TemplatePicker /></Embedded> },
    { key: "google", title: T("جوجل والتتبع", "Google and tracking"), hint: T("ظهورك في جوجل ومتابعة الزوار وملفات المنتجات.", "Being found on Google, tracking visitors and product feeds."), icon: "globe", render: (c) => <StoreGoogleStep ctx={c} /> },
    { key: "whatsapp", title: T("واتساب والتقرير", "WhatsApp and report"), hint: T("اربط واتساب وفعّل التقرير اليومي.", "Link WhatsApp and turn on the daily report."), icon: "chat", render: (c) => <StoreWhatsAppStep ctx={c} /> },
    { key: "connect", title: T("الربط والرد الآلي", "Connect and auto-reply"), hint: T("اربط فيسبوك وإنستجرام وحدد الرد الآلي.", "Connect Facebook and Instagram and set the auto-replies."), icon: "chat", render: (c) => <ConnectStep ctx={c} /> },
    { key: "posts", title: T("منشورات بموافقتك", "Posts with your approval"), hint: T("منشورات بتتجهز وبتنزل بعد موافقتك.", "Posts are prepared and go out after you approve them."), icon: "sparkles", render: (c) => <StorePostsStep ctx={c} /> },
  ];
}

const CLINIC_STEPS: StepDef[] = [
  { key: "identity", title: T("العيادة", "Your clinic"), hint: T("جملة تعريفية وإعلان قصير.", "A tagline and a short announcement."), icon: "stethoscope",
    render: (c) => <FieldsStep ctx={c} endpoint="clinic/profile" fields={[f("tagline", "جملة تعريفية", "Tagline"), f("announcement", "إعلان أعلى الموقع", "Announcement bar")]} /> },
  { key: "media", title: T("الشعار والغلاف", "Logo and cover"), hint: T("الصور اللي بتعرّف الناس بيك.", "The pictures that make you recognisable."), icon: "camera", render: (c) => <MediaStep ctx={c} /> },
  { key: "doctors", title: T("الأطباء", "Doctors"), hint: T("ظهور الأطباء على الموقع: الصورة والتعريف.", "How doctors appear on the site: photo and introduction."), icon: "doctor",
    render: (c) => <Embedded ctx={c}><DoctorsHint /></Embedded> },
  { key: "services", title: T("الخدمات", "Services"), hint: T("أنواع الكشف ومدتها.", "Types of visit and how long they take."), icon: "services", render: (c) => <ServicesStep ctx={c} /> },
  { key: "booking", title: T("الحجز أونلاين", "Online booking"), hint: T("شغّل الحجز أونلاين وحدد قواعده وطرق الدفع.", "Turn online booking on and set its rules and payment ways."), icon: "calendar", siteHref: "/book", render: (c) => <ClinicBookingStep ctx={c} /> },
  { key: "schedule", title: T("مواعيد الأطباء", "Doctors' schedule"), hint: T("الأيام والساعات اللي بيقبل فيها كل طبيب حجز.", "The days and hours each doctor takes bookings."), icon: "clock", siteHref: "/book", render: (c) => <Embedded ctx={c}><ClinicSchedule /></Embedded> },
  { key: "contact", title: T("التواصل والمواعيد", "Contact and hours"), hint: T("العنوان والمواعيد والأسئلة الشائعة.", "Address, hours and frequently asked questions."), icon: "phone",
    render: (c) => <FieldsStep ctx={c} endpoint="clinic/profile" hours faqKey="faqs" fields={[f("whatsapp", "رقم الواتساب", "WhatsApp number", { ltr: true }), f("mapsUrl", "رابط الخريطة", "Map link", { ltr: true }), ...SOCIAL, f("closedMessage", "رسالة وقت الإغلاق", "Message when closed")]} /> },
  { key: "website", title: T("المعرض والفروع", "Gallery and branches"), hint: T("صور العيادة والإعلان والفروع بعناوينها ومدنها.", "Clinic photos, the announcement and each branch with its address and city."), icon: "grid", render: (c) => <ClinicWebsiteStep ctx={c} /> },
  { key: "design", title: T("القالب والألوان", "Design and colours"), hint: T("اختار شكل موقع العيادة.", "Pick how the clinic website looks."), icon: "palette",
    render: (c) => <Embedded ctx={c}><TemplateGallery ids={CLINIC_TEMPLATE_IDS} looks={CLINIC_LOOKS} profilePath="clinic/profile" prefix="ctpl" fallback="clear" categoryKey="galcat" /></Embedded> },
  { key: "directory", title: T("دليل الأطباء وجوجل", "Doctors directory and Google"), hint: T("خلّي عيادتك تظهر في الدليل وفي جوجل.", "Make your clinic appear in the directory and on Google."), icon: "globe", render: (c) => <ClinicDirectoryStep ctx={c} /> },
  { key: "connect", title: T("الربط والرد الآلي", "Connect and auto-reply"), hint: T("اربط واتساب والسوشيال وحدد الرد الآلي.", "Connect WhatsApp and social media and set the auto-replies."), icon: "chat", render: (c) => <ConnectStep ctx={c} /> },
];

const LAWYER_STEPS: StepDef[] = [
  { key: "identity", title: T("المكتب", "Your office"), hint: T("اسمك وتعريف قصير يظهر في موقعك وفي جوجل.", "Your name and a short introduction shown on your site and on Google."), icon: "scale",
    render: (c) => <FieldsStep ctx={c} endpoint="lawyer/profile" fields={[f("displayName", "اسمك أو اسم المكتب", "Your name or the office name", { required: true }), f("title", "اللقب", "Title", { placeholder: T("مثال: المحامي / الأستاذ", "e.g. Attorney at law") }), f("headline", "جملة تعريفية", "Headline"), f("bio", "نبذة عنك", "About you", { multiline: true })]} /> },
  { key: "media", title: T("الصورة والغلاف", "Photo and cover"), hint: T("صورتك وصورة الغلاف.", "Your photo and the cover picture."), icon: "camera", render: (c) => <MediaStep ctx={c} /> },
  { key: "areas", title: T("التخصصات", "Practice areas"), hint: T("اختار مجالات شغلك.", "Choose your fields of work."), icon: "gavel", render: (c) => <AreasStep ctx={c} /> },
  { key: "credentials", title: T("المؤهلات والخبرة", "Credentials and experience"), hint: T("رقم القيد والخبرة والإنجازات والمؤهلات: بتبني الثقة.", "Bar number, experience, achievements and education: they build trust."), icon: "gavel", render: (c) => <CredentialsStep ctx={c} /> },
  { key: "services", title: T("الخدمات", "Services"), hint: T("أنواع الاستشارات والخدمات اللي بتقدمها.", "The kinds of consultations and services you offer."), icon: "services", siteHref: "/book", render: (c) => <ServicesStep ctx={c} /> },
  { key: "hours", title: T("مواعيد الحجز", "Booking hours"), hint: T("الأيام والساعات اللي تقبل فيها حجز.", "The days and hours you accept bookings."), icon: "clock", siteHref: "/book", render: (c) => <Embedded ctx={c} auto><LawyerHours /></Embedded> },
  { key: "whatsapp", title: T("واتساب والتقارير", "WhatsApp and reports"), hint: T("اربط واتساب وفعّل التقرير اليومي ورسائل الموكلين.", "Link WhatsApp and turn on the daily report and client messages."), icon: "chat", render: (c) => <WhatsAppStep ctx={c} /> },
  { key: "booking", title: T("الحجز أونلاين", "Online booking"), hint: T("شغّل الحجز أونلاين وحدد قواعده.", "Turn online booking on and set its rules."), icon: "calendar", siteHref: "/book", render: (c) => <BookingStep ctx={c} /> },
  { key: "contact", title: T("التواصل", "Contact"), hint: T("العنوان والتليفون والسوشيال.", "Address, phone and social links."), icon: "phone",
    render: (c) => <FieldsStep ctx={c} endpoint="lawyer/profile" fields={[f("officeAddress", "عنوان المكتب", "Office address"), f("officeCity", "المدينة", "City"), f("mapUrl", "رابط الخريطة (لسهولة وصول العميل لمكتبك)", "Map link (so clients can easily reach your office)", { ltr: true }), f("phone", "التليفون", "Phone", { ltr: true }), f("whatsapp", "رقم الواتساب", "WhatsApp number", { ltr: true }), f("email", "الإيميل", "Email", { ltr: true }),
      f("social.facebook", "فيسبوك", "Facebook", { ltr: true }), f("social.instagram", "إنستجرام", "Instagram", { ltr: true }), f("social.linkedin", "لينكدإن", "LinkedIn", { ltr: true }), f("social.youtube", "يوتيوب", "YouTube", { ltr: true }), f("botWelcome", "رسالة ترحيب البوت", "Bot welcome message")]} /> },
  { key: "proof", title: T("آراء الموكلين والأسئلة", "Testimonials and FAQ"), hint: T("آراء حقيقية وأسئلة شائعة بتزوّد ثقة الزائر وظهورك في جوجل.", "Real testimonials and common questions that raise trust and help Google."), icon: "star", render: (c) => <ProofStep ctx={c} /> },
  { key: "google", title: T("الظهور في جوجل والدليل", "Google and the directory"), hint: T("خلّي مكتبك يظهر في جوجل وفي دليل المحامين العام.", "Make your office appear on Google and in the public lawyers' directory."), icon: "globe", render: (c) => <GoogleStep ctx={c} /> },
  { key: "design", title: T("القالب والألوان", "Design and colours"), hint: T("اختار تصميم الموقع وألوانه.", "Pick the website design and its colours."), icon: "palette", siteHref: (_c, s) => (s.template ? `/?tpl=${s.template}` : "/"),
    render: (c) => <div className="space-y-6"><LawyerDesignStep ctx={c} /><BrandingCard /></div> },
  { key: "connect", title: T("الربط والرد الآلي", "Connect and auto-reply"), hint: T("اربط فيسبوك وإنستجرام وفعّل البوت المجاني.", "Connect Facebook and Instagram and turn on the free bot."), icon: "chat", render: (c) => <ConnectStep ctx={c} /> },
];

function DoctorsHint() {
  const { L } = useL();
  return (
    <div className="space-y-3">
      <Alert tone="blue">{L("الأطباء بيتضافوا من «الفريق»، وهنا بتظبط ظهورهم على الموقع (الصورة والنبذة).", "Doctors are added from «Team»; here you set how they show on the site (photo and introduction).")}</Alert>
      <a href="/dashboard/staff" target="_blank" rel="noopener" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-surface-2 px-4 text-sm font-semibold text-ink ring-1 ring-line hover:bg-surface"><Icon name="users" className="h-4 w-4" />{L("إضافة طبيب", "Add a doctor")}</a>
      <DoctorsCard />
    </div>
  );
}

export function stepsFor(type: BizType): StepDef[] {
  const list = type === "CLINIC" ? CLINIC_STEPS : type === "LAWYER" ? LAWYER_STEPS : storeSteps(type === "SERVICE");
  if (process.env.NODE_ENV !== "production" && list.map((s) => s.key).join() !== (STEP_KEYS[type] ?? []).join()) console.warn(`lib/get-started/step-keys.ts is out of step with the ${type} steps`);
  return list;
}
