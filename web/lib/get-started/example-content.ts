/**
 * Example (demo) content for the «ابدأ موقعك» screen: ready Arabic / English texts per kind of business, filled in by the «اكتب مثال» button so a new owner sees how a good
 * site reads and only has to edit it. Fixed templates: free, instant, no AI (also for lawyers). Rules that keep them safe to publish by mistake:
 * no numbers (years, cases, percentages), no prices, no credentials or claims about results, no insurance or medical promises. The owner is told to change them.
 */
export type BizType = "STORE" | "CLINIC" | "LAWYER" | "SERVICE";
type Pair = [string, string];   // [Arabic, English]

type Ctx = { name: string; locale: string };
const pick = (p: Pair, locale: string) => (locale === "ar" ? p[0] : p[1]);
const n = (name: string, locale: string) => name.trim() || (locale === "ar" ? "نشاطنا" : "our business");

/** Texts keyed by the profile field they fill. */
const TEXT: Record<BizType, Record<string, (name: string) => Pair>> = {
  STORE: {
    shortDescription: (x) => [`${x}: منتجات مختارة بعناية وتوصيل لحد باب البيت. اطلب دلوقتي وكلمنا في أي وقت.`, `${x}: carefully chosen products delivered to your door. Order now and message us any time.`],
    about: (x) => [`أهلاً بيك في ${x}. بنحرص إن كل منتج عندنا يوصلك بجودة تعجبك وبسعر عادل، وفريقنا موجود للرد على أسئلتك وتجهيز طلبك. قولنا محتاج إيه ونساعدك تختار الأنسب.`, `Welcome to ${x}. We make sure every product reaches you in a quality you will like at a fair price, and our team is here to answer your questions and prepare your order. Tell us what you need and we will help you choose.`],
    announcement: () => ["مرحباً بكم! تابعونا لأحدث المنتجات والعروض.", "Welcome! Follow us for the newest products and offers."],
    closedMessage: () => ["إحنا مقفولين دلوقتي. سيب رسالتك وهنرد عليك أول ما نفتح.", "We are closed right now. Leave your message and we will reply as soon as we open."],
    shippingPolicy: () => ["بنجهز طلبك ونشحنه في أسرع وقت ممكن، وهنتواصل معاك لتأكيد العنوان وموعد التوصيل.", "We prepare your order and ship it as soon as we can, and we will contact you to confirm the address and delivery time."],
    returnPolicy: () => ["لو وصلك منتج فيه مشكلة أو مختلف عن المطلوب، كلمنا وهنرتب الاستبدال أو الاسترجاع حسب حالة المنتج.", "If a product arrives with a problem or is not what you ordered, contact us and we will arrange an exchange or a return depending on the product's condition."],
    privacyPolicy: () => ["بنستخدم بياناتك لتنفيذ طلبك والتواصل معاك فقط، ومبنشاركهاش مع أي جهة غير شركة الشحن اللازمة للتوصيل.", "We use your details only to fulfil your order and contact you, and we share them only with the delivery company needed to deliver."],
    termsText: () => ["بإتمام الطلب بتوافق على شروط الاستخدام وسياسة الشحن والاسترجاع الموضحة في الموقع.", "By placing an order you agree to the terms of use and the shipping and return policies shown on the site."],
  },
  SERVICE: {
    shortDescription: (x) => [`${x}: خدمة احترافية وحجز مواعيد سهل. احجز موعدك دلوقتي.`, `${x}: professional service and easy booking. Book your appointment now.`],
    about: (x) => [`أهلاً بيك في ${x}. بنقدم خدمتنا بدقة واهتمام بالتفاصيل، وبنحترم وقتك ومواعيدك. احجز موعدك أونلاين أو كلمنا ونرتب لك الأنسب.`, `Welcome to ${x}. We deliver our service with care and attention to detail, and we respect your time. Book online or message us and we will arrange what suits you.`],
    announcement: () => ["احجز موعدك أونلاين بسهولة.", "Book your appointment online, easily."],
    closedMessage: () => ["إحنا مقفولين دلوقتي. سيب رسالتك وهنرد عليك أول ما نفتح.", "We are closed right now. Leave your message and we will reply as soon as we open."],
    privacyPolicy: () => ["بنستخدم بياناتك لتنفيذ حجزك والتواصل معاك فقط، ومبنشاركهاش مع أي جهة أخرى.", "We use your details only to handle your booking and contact you, and we do not share them with anyone else."],
    termsText: () => ["بإتمام الحجز بتوافق على شروط الخدمة وسياسة الإلغاء والتعديل الموضحة في الموقع.", "By booking you agree to the service terms and the cancellation and change policy shown on the site."],
  },
  CLINIC: {
    tagline: () => ["رعاية طبية بخبرة واهتمام", "Medical care with experience and attention"],
    announcement: () => ["احجز موعدك أونلاين بسهولة.", "Book your appointment online, easily."],
    closedMessage: () => ["العيادة مقفولة دلوقتي. سيب رسالتك وهنرد عليك أول ما نفتح.", "The clinic is closed right now. Leave your message and we will reply as soon as we open."],
  },
  LAWYER: {
    headline: (x) => [`${x}: استشارات وتمثيل قانوني`, `${x}: legal advice and representation`],
    bio: (x) => [`مكتب ${x} يقدم استشارات قانونية وتمثيلاً أمام المحاكم، مع متابعة دقيقة لكل قضية وتواصل واضح مع الموكل في كل خطوة.`, `${x} offers legal advice and court representation, with careful follow-up of every case and clear communication with the client at every step.`],
    botWelcome: (x) => [`أهلاً بيك في ${x} ⚖️ اختار من القائمة:`, `Welcome to ${x} ⚖️ Choose from the menu:`],
  },
};

/** The example text for one field, or null when this kind of business has none for it. */
export function exampleText(type: BizType, field: string, ctx: Ctx): string | null {
  const f = TEXT[type]?.[field];
  return f ? pick(f(n(ctx.name, ctx.locale)), ctx.locale) : null;
}

export const hasExample = (type: BizType, field: string) => !!TEXT[type]?.[field];

/** Questions and answers for the FAQ section (no numbers, no promises). */
export function exampleFaq(type: BizType, locale: string): { q: string; a: string }[] {
  const ar = locale === "ar";
  if (type === "LAWYER") {
    const q = (a1: string, e1: string, a2: string, e2: string) => ({ q: ar ? a1 : e1, a: ar ? a2 : e2 });
    return [
      q("كيف أحجز استشارة؟", "How do I book a consultation?", "اختر الخدمة والموعد المناسب من صفحة الحجز، وسيتم تأكيد الموعد عليك على واتساب في أقرب وقت.", "Choose the service and a suitable time on the booking page, and we will confirm the time with you on WhatsApp soon."),
      q("هل الاستشارة سرية؟", "Is the consultation confidential?", "نعم، كل ما تشاركه معنا يخضع لسرية المهنة بالكامل ولا يُفصح عنه لأي جهة.", "Yes, everything you share is fully covered by professional confidentiality and is not disclosed to anyone."),
      q("ماذا أحضر معي في الموعد؟", "What should I bring to the appointment?", "صورة بطاقة الرقم القومي وأي مستندات أو أحكام أو عقود متعلقة بموضوعك، ويفضّل ترتيبها زمنياً.", "Your national ID and any documents, judgments or contracts about your matter, ideally in date order."),
      q("هل يمكن أن تكون الاستشارة أونلاين أو بالهاتف؟", "Can the consultation be online or by phone?", "نعم، يمكنك اختيار استشارة هاتفية أو أونلاين عند الحجز بدل الحضور للمكتب.", "Yes, you can choose a phone or online consultation when you book instead of visiting the office."),
      q("كيف يتم تحديد الأتعاب؟", "How are fees decided?", "تُحدَّد الأتعاب بعد دراسة موضوعك وتوضيح نطاق العمل، وبشكل مكتوب وواضح قبل البدء.", "Fees are set after studying your matter and clarifying the scope of work, in writing and before we start."),
      q("كيف أتابع قضيتي بعد التوكيل؟", "How do I follow my case after hiring you?", "نبلغك بكل جلسة وإجراء جديد، ويمكنك التواصل معنا في أي وقت للاستفسار عن موقف قضيتك.", "We tell you about every hearing and new step, and you can contact us any time to ask about your case."),
      q("هل تساعدون في تأسيس الشركات وصياغة العقود؟", "Do you help with company formation and drafting contracts?", "نعم، نساعدك في اختيار الشكل القانوني المناسب وتجهيز الأوراق المطلوبة ومراجعة العقود قبل التوقيع.", "Yes, we help you choose the right legal form, prepare the required papers and review contracts before you sign."),
      q("ماذا أفعل إذا فاتتني جلسة أو وصلني إعلان قضائي؟", "What if I missed a hearing or received a court notice?", "تواصل معنا فوراً وأرسل صورة الإعلان أو الأوراق، لنراجع الموقف ونحدد الإجراء المناسب في أسرع وقت.", "Contact us at once and send a photo of the notice or papers, so we can review it and decide the right step quickly."),
    ];
  }
  if (type === "CLINIC") return [
    { q: ar ? "كيف أحجز موعد؟" : "How do I book an appointment?", a: ar ? "تقدر تحجز من الموقع أو برسالة على واتساب وهنأكد الميعاد." : "Book from the site or by a WhatsApp message and we will confirm the time." },
    { q: ar ? "هل لازم أحضر قبل الميعاد؟" : "Should I arrive before my appointment?", a: ar ? "يفضل الحضور قبل الميعاد بربع ساعة تقريباً لإنهاء بياناتك." : "It is best to arrive a little early to complete your details." },
    { q: ar ? "أقدر أغيّر أو ألغي الموعد؟" : "Can I change or cancel my appointment?", a: ar ? "أكيد، كلمنا قبل الميعاد وهنرتب لك موعد تاني." : "Of course, message us before the time and we will arrange another." },
  ];
  return [];
}

/** Starter names (and descriptions) for the first services. Prices and durations are left for the owner: they are never invented. */
export function exampleServices(type: BizType, locale: string): { name: string; description: string }[] {
  const ar = locale === "ar";
  if (type === "LAWYER") return [
    { name: ar ? "استشارة قانونية" : "Legal consultation", description: ar ? "جلسة لشرح موضوعك ومعرفة الخطوات القانونية المناسبة." : "A session to explain your matter and learn the right legal steps." },
    { name: ar ? "مراجعة عقد" : "Contract review", description: ar ? "مراجعة العقد وبيان البنود المهمة قبل التوقيع." : "We review the contract and point out the important clauses before you sign." },
    { name: ar ? "متابعة قضية" : "Case follow-up", description: ar ? "متابعة القضية أمام الجهة المختصة وإبلاغك بكل جديد." : "Following your case before the competent authority and keeping you informed." },
  ];
  if (type === "CLINIC") return [
    { name: ar ? "كشف" : "Consultation", description: "" },
    { name: ar ? "استشارة متابعة" : "Follow-up visit", description: "" },
  ];
  if (type === "SERVICE") return [
    { name: ar ? "خدمة أساسية" : "Basic service", description: ar ? "اكتب هنا وصف خدمتك." : "Describe your service here." },
    { name: ar ? "خدمة متقدمة" : "Extended service", description: ar ? "اكتب هنا وصف خدمتك." : "Describe your service here." },
  ];
  return [];
}

/** Starter product names for a shop. Price and photos are left to the owner. */
export function exampleProducts(locale: string): { name: string; description: string }[] {
  const ar = locale === "ar";
  return [
    { name: ar ? "منتج تجريبي ١" : "Sample product 1", description: ar ? "اكتب هنا وصف المنتج." : "Describe the product here." },
    { name: ar ? "منتج تجريبي ٢" : "Sample product 2", description: ar ? "اكتب هنا وصف المنتج." : "Describe the product here." },
  ];
}
