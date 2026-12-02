"use client";

import { Icon } from "../icons";
import { useI18n } from "../i18n-provider";

const L2 = (locale: string, ar: string, en: string) => (locale === "ar" ? ar : en);

/** Why link the office's own WhatsApp (free, unofficial linked number): shown above the link button. */
export function WhatsAppWhyBanner() {
  const { locale } = useI18n();
  const items = [
    L2(locale, "يفكّرك بكل مواعيدك وجلساتك", "Reminds you of all your appointments and hearings"),
    L2(locale, "يبعت لموكليك أي تحديثات على واتسابهم تلقائياً", "Sends your clients every update on their WhatsApp automatically"),
    L2(locale, "كل ده من رقمك أنت، ومجاناً ١٠٠٪", "All from your own number, 100% free"),
  ];
  return (
    <div className="rounded-2xl bg-gradient-to-br from-emerald-500 to-emerald-700 p-5 text-white shadow-[0_10px_30px_-12px_rgba(5,150,105,.7)]">
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/20"><Icon name="chat" className="h-6 w-6" /></span>
        <div className="min-w-0">
          <p className="text-lg font-bold leading-snug">{L2(locale, "اربط واتساب الخاص بك بالمساعد الذكي", "Link your WhatsApp to the smart assistant")}</p>
          <p className="mt-1 text-sm leading-relaxed text-emerald-50">{L2(locale, "علشان يفكّرك بكل مواعيدك، ويبعت لموكليك أي تحديثات على الواتساب بتاعهم بشكل تلقائي من خلال رقمك — ودا مجاني ١٠٠٪.", "So it reminds you of all your appointments and sends your clients updates on their WhatsApp automatically from your number — and it is 100% free.")}</p>
        </div>
      </div>
      <ul className="mt-3 grid gap-1.5 sm:grid-cols-3">
        {items.map((x) => <li key={x} className="flex items-start gap-2 rounded-xl bg-white/15 px-3 py-2 text-[13px] font-semibold"><Icon name="check" className="mt-0.5 h-4 w-4 shrink-0" />{x}</li>)}
      </ul>
    </div>
  );
}

/** Why connect the social pages: the assistant answers for the office and posts every day. */
export function SocialWhyBanner() {
  const { locale } = useI18n();
  const items = [
    L2(locale, "رد تلقائي على الكومنتات", "Automatic replies to comments"),
    L2(locale, "رد على رسائل واتساب وفيسبوك وإنستجرام", "Replies to WhatsApp, Facebook and Instagram messages"),
    L2(locale, "ريلز وبوستات يومياً بموافقتك", "Daily reels and posts, if you allow it"),
  ];
  return (
    <div className="rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-700 p-5 text-white shadow-[0_10px_30px_-12px_rgba(99,102,241,.7)]">
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/20"><Icon name="sparkles" className="h-6 w-6" /></span>
        <div className="min-w-0">
          <p className="text-lg font-bold leading-snug">{L2(locale, "اربط صفحاتك بالمساعد الذكي", "Connect your pages to the smart assistant")}</p>
          <p className="mt-1 text-sm leading-relaxed text-indigo-50">{L2(locale, "علشان يرد على موكليك بشكل تلقائي على الكومنتات ورسائل الواتس وصفحات الفيسبوك والإنستجرام. وتقدر تسمح بإدارة صفحات السوشيال ميديا بتاعتك: هننزل ريلز وبوستات يومياً لجمهورك لضمان تواجدك الدائم كل يوم — ودي خدمة مجانية ١٠٠٪.", "So it replies to your clients automatically on comments, WhatsApp messages and your Facebook and Instagram pages. You can also let it manage your social pages: we post reels and posts every day for your audience so you are always present — a 100% free service.")}</p>
        </div>
      </div>
      <ul className="mt-3 grid gap-1.5 sm:grid-cols-3">
        {items.map((x) => <li key={x} className="flex items-start gap-2 rounded-xl bg-white/15 px-3 py-2 text-[13px] font-semibold"><Icon name="check" className="mt-0.5 h-4 w-4 shrink-0" />{x}</li>)}
      </ul>
    </div>
  );
}
