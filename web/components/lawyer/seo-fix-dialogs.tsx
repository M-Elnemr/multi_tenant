"use client";

import { useState } from "react";
import { api } from "@/lib/client";
import { fileUrl } from "@/lib/media";
import { useFieldErrors } from "@/lib/use-field-errors";
import { FaqEditor } from "../dashboard/get-started/fields-step";
import { useApi } from "../hooks";
import { useI18n } from "../i18n-provider";
import { Icon } from "../icons";
import { Switch } from "../overlay";
import { useToast } from "../toast";
import { ImageUploader } from "../uploader";
import { Alert, Button, ErrorText, Field, Input, Modal, Select, Textarea } from "../ui";
import type { SeoFields } from "./seo-card";

export type FixKey = "photo" | "headline" | "bio" | "areas" | "areaText" | "place" | "address" | "contact" | "faq" | "bar" | "review" | "listed";

/** red = missing, yellow = on the way, green = good: the colour line under each instruction. */
function Meter({ value, goal, tip }: { value: number; goal: number; tip: string }) {
  const pct = Math.max(0, Math.min(100, Math.round((value / goal) * 100)));
  const tone = pct >= 100 ? "bg-emerald-500" : pct >= 40 ? "bg-amber-400" : "bg-red-500";
  const txt = pct >= 100 ? "text-emerald-700" : pct >= 40 ? "text-amber-700" : "text-red-700";
  return (
    <div className="space-y-1">
      <div className="h-2 overflow-hidden rounded-full bg-surface-2 ring-1 ring-line"><div className={`h-full rounded-full transition-all ${tone}`} style={{ width: `${pct}%` }} /></div>
      <p className={`text-xs font-semibold ${txt}`}>{tip}</p>
    </div>
  );
}

/**
 * A small dialog that fixes ONE weak point of the Google / directory checklist without leaving the page: instruction, colour meter, the field(s), save. It PATCHes only the fields it
 * shows, so nothing else on the profile is touched; the caller reloads the profile and the checklist re-evaluates.
 */
export function SeoFixDialog({ k, p, onClose, onSaved }: { k: FixKey; p: SeoFields; onClose: () => void; onSaved: () => void }) {
  const { locale } = useI18n();
  const L = (ar: string, en: string) => (locale === "ar" ? ar : en);
  const toast = useToast();
  const fe = useFieldErrors();
  const [d, setD] = useState<Partial<SeoFields>>({});
  const v = { ...p, ...d } as SeoFields;
  const set = (x: Partial<SeoFields>) => { setD((o) => ({ ...o, ...x })); for (const key of Object.keys(x)) fe.clear(key); };
  const meta = useApi<{ practiceAreas: { key: string; nameAr: string; nameEn: string; icon: string }[] }>(k === "areas" ? "lawyer/meta" : null);
  const catalog = useApi<{ places: { key: string; nameAr: string; nameEn: string; parent: string | null }[] }>(k === "place" ? "tenant/lawyers/catalog" : null);
  const [saving, setSaving] = useState(false), [err, setErr] = useState<unknown>(null);

  const titles: Record<FixKey, [string, string]> = {
    photo: ["صورتك الشخصية", "Your photo"], headline: ["العنوان الرئيسي", "Headline"], bio: ["نبذة عنك", "About you"], areas: ["تخصصاتك", "Practice areas"], areaText: ["وصف كل تخصص", "Describe each area"],
    place: ["مدينتك ومنطقتك", "Your city and area"], address: ["عنوان المكتب والخريطة", "Office address and map"], contact: ["وسيلة التواصل", "Contact"], faq: ["الأسئلة الشائعة", "FAQ"],
    bar: ["رقم القيد بالنقابة", "Bar registration number"], review: ["رابط تقييم جوجل", "Google review link"], listed: ["الظهور في دليل المحامين", "Show in the lawyers' directory"],
  };

  const body = (): Record<string, unknown> => {
    switch (k) {
      case "headline": return { headline: v.headline.trim() };
      case "bio": return { bio: v.bio.trim() };
      case "areas": case "areaText": return { practiceAreas: v.practiceAreas };
      case "place": return { governorate: v.governorate ?? "", officeCity: v.officeCity.trim() };
      case "address": return { officeAddress: v.officeAddress.trim(), mapUrl: v.mapUrl.trim() };
      case "contact": return { phone: v.phone.trim(), whatsapp: v.whatsapp.trim() };
      case "faq": return { faq: v.faq.filter((x) => x.q.trim() && x.a.trim()) };
      case "bar": return { barNumber: v.barNumber.trim() };
      case "review": return { googleReviewUrl: (v.googleReviewUrl ?? "").trim() };
      case "listed": return { listedInDirectory: v.listedInDirectory !== false };
      default: return {};
    }
  };
  const save = async () => {
    // the form's own checks first: the weak field is marked and scrolled to, nothing is sent
    const ok = fe.check({
      headline: k === "headline" && v.headline.trim().length < 10 && L("اكتب 10 حروف على الأقل.", "Write at least 10 characters."),
      bio: k === "bio" && v.bio.trim().length < 300 && L("النبذة أقصر من 300 حرف، كمّلها.", "The text is under 300 characters, add more."),
      areas: k === "areas" && v.practiceAreas.length < 3 && L("اختار 3 تخصصات على الأقل.", "Choose at least 3 areas."),
      areaText: k === "areaText" && v.practiceAreas.some((a) => a.description.trim().length < 60) && L("كل وصف لازم 60 حرف على الأقل.", "Each description needs at least 60 characters."),
      place: k === "place" && !v.governorate && !v.officeCity.trim() && L("اختار المحافظة أو اكتب المدينة.", "Choose the governorate or type the city."),
      officeAddress: k === "address" && !v.officeAddress.trim() && L("اكتب عنوان المكتب.", "Write the office address."),
      mapUrl: k === "address" && !v.mapUrl.trim() && L("الصق رابط مكتبك من خرائط جوجل.", "Paste your office link from Google Maps."),
      phone: k === "contact" && !v.phone.trim() && !v.whatsapp.trim() && L("اكتب رقم تليفون أو واتساب.", "Write a phone or WhatsApp number."),
      faq: k === "faq" && v.faq.filter((x) => x.q.trim() && x.a.trim()).length < 3 && L("اكتب 3 أسئلة بإجاباتها على الأقل.", "Write at least 3 questions with answers."),
      barNumber: k === "bar" && !v.barNumber.trim() && L("اكتب رقم القيد.", "Write the registration number."),
      googleReviewUrl: k === "review" && !(v.googleReviewUrl ?? "").trim() && L("الصق رابط التقييم.", "Paste the review link."),
    });
    if (!ok) return;
    setSaving(true); setErr(null);
    try { await api("lawyer/profile", { method: "PATCH", body: body() }); toast(L("اتحفظ", "Saved")); onSaved(); } catch (e) { if (!fe.fromError(e)) setErr(e); } finally { setSaving(false); }
  };

  const bio = v.bio.trim().length, head = v.headline.trim().length;
  const area = (key: string) => v.practiceAreas.find((a) => a.key === key);
  return (
    <Modal open onClose={onClose} title={L(...titles[k])}>
      <div className="space-y-4">
        {k === "photo" && (
          <>
            <Alert tone="amber"><b>{L("صورة حقيقية وواضحة بتزوّد ثقة الموكل وبتظهر في نتائج جوجل.", "A real, clear photo builds trust and shows in Google results.")}</b></Alert>
            <div className="flex items-center gap-4">
              <div className="grid h-28 w-24 place-items-center overflow-hidden rounded-[14px] bg-surface-2 ring-1 ring-line">
                {/* eslint-disable-next-line @next/next/no-img-element -- the owner's own picture */}
                {v.photoUrl ? <img src={v.photoUrl} alt="" className="h-full w-full object-cover" /> : <Icon name="camera" className="h-8 w-8 text-faint" />}
              </div>
              <ImageUploader category="LOGO" aspect={4 / 5} label={L("ارفع صورتك", "Upload your photo")} onUploaded={(id) => { set({ photoUrl: fileUrl(id, "medium") }); void api("lawyer/profile", { method: "PATCH", body: { photoUrl: fileUrl(id, "medium") } }).then(onSaved).catch(setErr); }} />
            </div>
          </>
        )}
        {k === "headline" && (
          <>
            <Alert tone="amber">{L("جملة واحدة تقول إنت مين وبتساعد مين. مثال: «محامي جنائي بالقاهرة — دفاع وخبرة في القضايا الكبرى». ده اللي بيظهر عنوان في جوجل.", "One line that says who you are and who you help. It becomes your Google title.")}</Alert>
            <Field name="headline" error={fe.err("headline")} label={L("العنوان الرئيسي", "Headline")}><Input value={v.headline} maxLength={120} onChange={(e) => set({ headline: e.target.value })} /></Field>
            <Meter value={head} goal={10} tip={head >= 10 ? L("ممتاز", "Good") : L(`${10 - head} حرف كمان`, `${10 - head} more characters`)} />
          </>
        )}
        {k === "bio" && (
          <>
            <Alert tone="amber">{L("اكتب عن خبرتك وتخصصك وطريقة شغلك بكلامك (300 حرف على الأقل). النص الأطول والحقيقي بيرفع ترتيبك في جوجل. من غير أرقام أو وعود مش حقيقية.", "Write about your experience, focus and way of working in your own words (at least 300 characters). Longer, real text lifts your Google ranking. No invented numbers or promises.")}</Alert>
            <Field name="bio" error={fe.err("bio")} label={L("نبذة عنك", "About you")}><Textarea rows={7} value={v.bio} onChange={(e) => set({ bio: e.target.value })} /></Field>
            <Meter value={bio} goal={300} tip={bio >= 300 ? L(`${bio} حرف — ممتاز`, `${bio} characters — good`) : bio >= 120 ? L(`${bio} حرف، فاضل ${300 - bio} — قربت`, `${bio} characters, ${300 - bio} to go — almost`) : L(`${bio} حرف، لسه ${300 - bio} — محتاجة أكتر`, `${bio} characters, ${300 - bio} to go — needs more`)} />
          </>
        )}
        {k === "areas" && (
          <>
            <Alert tone="amber">{L("اختار 3 تخصصات أو أكتر. كل تخصص بيبقى صفحة في موقعك وبيظهر في جوجل للناس اللي بتدور عليه.", "Choose 3 or more areas. Each one becomes a page on your site that Google shows to people searching for it.")}</Alert>
            <div data-field="areas" className={`flex flex-wrap gap-2 ${fe.err("areas") ? "field-error" : ""}`}>
              {(meta.data?.practiceAreas ?? []).filter((a) => a.key !== "other" || !!area("other")).map((a) => {
                const on = !!area(a.key);
                return <button key={a.key} type="button" aria-pressed={on} onClick={() => set({ practiceAreas: on ? v.practiceAreas.filter((x) => x.key !== a.key) : [...v.practiceAreas, { key: a.key, title: locale === "ar" ? a.nameAr : a.nameEn, description: "", icon: a.icon } as SeoFields["practiceAreas"][number]] })}
                  className={`min-h-11 rounded-full px-4 text-sm font-semibold ring-1 transition ${on ? "bg-ink text-white ring-ink" : "bg-surface-2 text-ink ring-line"}`}>{a.icon} {locale === "ar" ? a.nameAr : a.nameEn}</button>;
              })}
            </div>
            {fe.err("areas") ? <p role="alert" className="text-xs font-semibold text-amber-700">{fe.err("areas")}</p> : null}
            <Meter value={v.practiceAreas.length} goal={3} tip={v.practiceAreas.length >= 3 ? L("ممتاز", "Good") : L(`${v.practiceAreas.length} من 3`, `${v.practiceAreas.length} of 3`)} />
          </>
        )}
        {k === "areaText" && (
          <>
            <Alert tone="amber">{L("اكتب 60 حرف على الأقل لكل تخصص: إزاي بتساعد موكلينك فيه. ده بيخلي صفحة التخصص تظهر في جوجل.", "Write at least 60 characters per area: how you help clients with it. This is what lets the area page show up in Google.")}</Alert>
            <div data-field="areaText" className={`space-y-3 ${fe.err("areaText") ? "field-error" : ""}`}>
              {v.practiceAreas.map((a) => {
                const n = a.description.trim().length;
                return (
                  <div key={a.key} className="space-y-1.5 rounded-[14px] bg-surface-2 p-3 ring-1 ring-line">
                    <p className="text-sm font-bold text-ink">{a.title}</p>
                    <Textarea rows={2} value={a.description} onChange={(e) => set({ practiceAreas: v.practiceAreas.map((x) => (x.key === a.key ? { ...x, description: e.target.value } : x)) })} />
                    <Meter value={n} goal={60} tip={n >= 60 ? L("ممتاز", "Good") : L(`${n} من 60 حرف`, `${n} of 60 characters`)} />
                  </div>
                );
              })}
            </div>
            {fe.err("areaText") ? <p role="alert" className="text-xs font-semibold text-amber-700">{fe.err("areaText")}</p> : null}
          </>
        )}
        {k === "place" && (
          <>
            <Alert tone="amber">{L("المحافظة والمدينة بتخلي جوجل يعرضك لمن يدور على «محامي في مدينتك»، وبتظهر في دليل المحامين.", "Your governorate and city make Google show you to people searching for a lawyer in your city, and place you in the directory.")}</Alert>
            <Field name="place" error={fe.err("place")} label={L("المحافظة / المنطقة", "Governorate / area")}>
              <Select value={v.governorate ?? ""} onChange={(e) => set({ governorate: e.target.value })}>
                <option value="">{L("اختار", "Choose")}</option>
                {(catalog.data?.places ?? []).filter((x) => x.parent === null).map((g) => (
                  <optgroup key={g.key} label={locale === "ar" ? g.nameAr : g.nameEn}>
                    <option value={g.key}>{locale === "ar" ? g.nameAr : g.nameEn}</option>
                    {(catalog.data?.places ?? []).filter((x) => x.parent === g.key).map((x) => <option key={x.key} value={x.key}>{locale === "ar" ? x.nameAr : x.nameEn}</option>)}
                  </optgroup>
                ))}
              </Select>
            </Field>
            <Field name="officeCity" error={fe.err("officeCity")} label={L("المدينة", "City")}><Input value={v.officeCity} onChange={(e) => set({ officeCity: e.target.value })} /></Field>
          </>
        )}
        {k === "address" && (
          <>
            <Alert tone="amber">{L("العنوان ورابط الخريطة بيخلّوك تظهر على خريطة جوجل ويوصلك العميل بسهولة. افتح مكتبك على Google Maps ← مشاركة ← انسخ الرابط والصقه هنا.", "The address and map link put you on Google Maps so clients reach you easily. Open your office in Google Maps → Share → copy the link and paste it here.")}</Alert>
            <Field name="officeAddress" error={fe.err("officeAddress")} label={L("عنوان المكتب", "Office address")}><Input value={v.officeAddress} onChange={(e) => set({ officeAddress: e.target.value })} /></Field>
            <Field name="mapUrl" error={fe.err("mapUrl")} label={L("رابط الخريطة (لسهولة وصول العميل لمكتبك)", "Map link (so clients can easily reach your office)")}><Input dir="ltr" value={v.mapUrl} placeholder="https://maps.google.com/..." onChange={(e) => set({ mapUrl: e.target.value })} /></Field>
          </>
        )}
        {k === "contact" && (
          <>
            <Alert tone="amber">{L("رقم تليفون أو واتساب واضح بيزوّد الاتصالات والحجوزات من جوجل.", "A clear phone or WhatsApp number brings more calls and bookings from Google.")}</Alert>
            <Field name="phone" error={fe.err("phone")} label={L("التليفون", "Phone")}><Input dir="ltr" inputMode="tel" value={v.phone} onChange={(e) => set({ phone: e.target.value })} /></Field>
            <Field name="whatsapp" label={L("واتساب", "WhatsApp")}><Input dir="ltr" inputMode="tel" value={v.whatsapp} onChange={(e) => set({ whatsapp: e.target.value })} /></Field>
          </>
        )}
        {k === "faq" && (
          <>
            <Alert tone="amber">{L("3 أسئلة بإجاباتها على الأقل. جوجل بيعرض الأسئلة الشائعة مباشرة في النتايج. تقدر تعدل أو تمسح أو تضيف.", "At least 3 questions with answers. Google can show FAQs right in results. You can edit, delete or add.")}</Alert>
            <div data-field="faq" className={fe.err("faq") ? "field-error" : ""}><FaqEditor type="LAWYER" value={v.faq} onChange={(f) => set({ faq: f })} /></div>
            {fe.err("faq") ? <p role="alert" className="text-xs font-semibold text-amber-700">{fe.err("faq")}</p> : null}
            <Meter value={v.faq.filter((x) => x.q.trim() && x.a.trim()).length} goal={3} tip={L(`${v.faq.filter((x) => x.q.trim() && x.a.trim()).length} من 3`, `${v.faq.filter((x) => x.q.trim() && x.a.trim()).length} of 3`)} />
          </>
        )}
        {k === "bar" && (
          <>
            <Alert tone="amber">{L("رقم القيد بنقابة المحامين بيثبت إنك محامي مقيد وبيزوّد الثقة. اكتبه صح زي ما هو في كارنيهك.", "Your bar number proves you are a registered lawyer and builds trust. Write it exactly as on your card.")}</Alert>
            <Field name="barNumber" error={fe.err("barNumber")} label={L("رقم القيد بالنقابة", "Bar registration number")}><Input dir="ltr" value={v.barNumber} onChange={(e) => set({ barNumber: e.target.value })} /></Field>
          </>
        )}
        {k === "review" && (
          <>
            <Alert tone="amber">{L("التقييمات على جوجل أهم عامل في الظهور على الخريطة. الصق رابط التقييم بتاعك: من Google Business ← «اطلب تقييمات» ← انسخ الرابط.", "Google reviews are the biggest factor for appearing on the map. Paste your review link: Google Business → Ask for reviews → copy the link.")}</Alert>
            <a href="https://business.google.com/create" target="_blank" rel="noopener noreferrer" className="flex min-h-12 items-center justify-center gap-2 rounded-full bg-gradient-to-b from-amber-300 to-amber-500 px-5 text-sm font-extrabold text-slate-900 shadow-md transition hover:brightness-105 active:scale-[.98]"><Icon name="pin" className="h-5 w-5" />{L("مش عندي حساب: اشترك في جوجل ماب", "I don't have one: sign up for Google Maps")}<Icon name="external" className="h-4 w-4" /></a>
            <Field name="googleReviewUrl" error={fe.err("googleReviewUrl")} label={L("رابط تقييم جوجل", "Google review link")}><Input dir="ltr" value={v.googleReviewUrl ?? ""} placeholder="https://g.page/r/..." onChange={(e) => set({ googleReviewUrl: e.target.value })} /></Field>
          </>
        )}
        {k === "listed" && (
          <>
            <Alert tone="amber">{L("دليل المحامين بيجيبلك زوار من جوجل. اتأكد إن عندك عنوان موقع مفعّل.", "The lawyers' directory brings you visitors from Google. Make sure you have an active website address.")}</Alert>
            <label className="flex items-start gap-3"><Switch checked={v.listedInDirectory !== false} onChange={(on) => set({ listedInDirectory: on })} label={L("اظهر في الدليل", "Show in the directory")} /><span className="text-sm font-semibold text-ink">{L("اظهر في دليل المحامين", "Show me in the lawyers' directory")}</span></label>
          </>
        )}
        <ErrorText error={err} />
        <div className="flex gap-2">
          <Button className="flex-1" size="lg" loading={saving} onClick={() => void save()}><Icon name="check" className="h-4 w-4" />{L("حفظ", "Save")}</Button>
          <Button variant="secondary" size="lg" onClick={onClose}>{L("إلغاء", "Cancel")}</Button>
        </div>
      </div>
    </Modal>
  );
}
