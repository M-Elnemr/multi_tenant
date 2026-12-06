package com.platform.legal;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.platform.chat.ReplyButtons;
import com.platform.shared.BusinessException;
import com.platform.shared.PhoneNormalizer;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * The law office's free assistant on the official WhatsApp Business number (Cloud API), Messenger and Instagram: fixed menus, no AI, no
 * legal advice. It never runs on the office's own linked number (that free link only sends notifications: LegalWhatsApp).
 * Every step is numbered, and on Messenger / Instagram the same choices also come as tap buttons (a tap sends the button's title, a typed number
 * works too). It books a consultation into the real schedule (same rules as the website), tells a client their next session or hearing (WhatsApp
 * only, matched by the number they write from), gives the address, hours, practice areas and fees, and hands the chat to the lawyer on request
 * (then it stays quiet for a day). A conversation forgets after a day of silence; «0» or «القائمة» goes back to the menu at any step.
 */
@Service
public class LegalBot {
    private static final Logger log = LoggerFactory.getLogger(LegalBot.class);
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("EEEE d/M", new Locale("ar"));
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("h:mm a");
    private static final Pattern MENU_WORD = Pattern.compile("^\\s*(0|٠|القائمه|القائمة|قائمه|قائمة|رجوع|البدايه|البداية|menu|start|back)\\s*$", Pattern.CASE_INSENSITIVE);
    static final int HANDOFF_HOURS = 24;

    /** What goes back: the text (numbered choices included) and the same choices as buttons for the platforms that show them. */
    public record Reply(String text, List<ReplyButtons.Button> buttons) {
        static Reply of(String text) { return new Reply(text, List.of()); }
    }

    record Option(String key, String label) {}

    private final JdbcClient jdbc;
    private final LegalBookingService bookings;
    private final LegalProfileService profiles;
    private final LegalReminders reminders;
    private final LegalInbox inbox;

    public LegalBot(JdbcClient jdbc, LegalBookingService bookings, LegalProfileService profiles, @Lazy LegalReminders reminders, @Lazy LegalInbox inbox) {
        this.inbox = inbox;
        this.jdbc = jdbc;
        this.bookings = bookings;
        this.profiles = profiles;
        this.reminders = reminders;
    }

    // ---- entry points ----------------------------------------------------------------------------------------------------------------

    /** True when the tenant is a law office (its chats go to this assistant, never to the AI seller). */
    public boolean isLawyer(UUID tenantId) {
        return "LAWYER".equals(jdbc.sql("SELECT tenant_type FROM core.tenants WHERE id = :t").param("t", tenantId).query(String.class).optional().orElse(""));
    }

    /**
     * One message from a person. Empty when the assistant stays silent: switched off for this channel, handed to the lawyer, or (on a personal
     * WhatsApp) a first message that is not about the office.
     */
    public Optional<Reply> handle(UUID tenantId, String channel, String userKey, String name, String text) {
        UUID conv = null;
        try { conv = inbox.in(tenantId, channel, userKey, name, null, text); } catch (RuntimeException e) { log.warn("Could not record a chat message: {}", e.toString()); }
        Optional<Reply> r = answer(tenantId, channel, userKey, name, text);
        try {
            if (r.isPresent()) inbox.out(conv, r.get().text(), false);
            else if (conv != null && text != null && !text.isBlank()) inbox.needsPerson(tenantId, conv, channel, name != null && !name.isBlank() ? name : "WHATSAPP".equals(channel) ? "+" + userKey.replaceAll("\\D", "") : null, text);
        } catch (RuntimeException e) { log.warn("Could not record the assistant's answer: {}", e.toString()); }
        return r;
    }

    private Optional<Reply> answer(UUID tenantId, String channel, String userKey, String name, String text) {
        var p = profile(tenantId);
        boolean whatsapp = "WHATSAPP".equals(channel);
        if (!(whatsapp ? p.botWhatsapp : "WEB".equals(channel) ? p.botWeb : p.botMeta)) return Optional.empty();
        String in = text == null ? "" : text.trim();
        var s = session(tenantId, channel, userKey);
        if (s != null && s.handedOffAt != null && s.handedOffAt.isAfter(Instant.now().minusSeconds(HANDOFF_HOURS * 3600L))) return Optional.empty();
        boolean fresh = s == null || s.updatedAt.isBefore(Instant.now().minusSeconds(24 * 3600L)) || s.handedOffAt != null;
        if (fresh) {
            s = new Session("MENU", new LinkedHashMap<>(), null, Instant.now());
            if (name != null && !name.isBlank()) s.data.put("name", name.trim());
            String wanted = intentKey(in);
            Reply r;
            if (wanted != null) {   // «عايز أحجز استشارة» as the very first message: greet and go straight there
                Reply act = menuAction(wanted, tenantId, channel, userKey, p, s, in, whatsapp);
                r = new Reply("أهلًا بك 👋 معك المساعد الآلي لمكتب " + p.name + ".\n" + act.text(), act.buttons());
            } else r = menu(p, true);
            save(tenantId, channel, userKey, s);
            return Optional.of(r);
        }
        if (in.isEmpty()) return Optional.of(Reply.of("أستطيع قراءة الرسائل المكتوبة فقط 🙏\n" + menuHint()));
        if (MENU_WORD.matcher(in).matches()) { s.state = "MENU"; save(tenantId, channel, userKey, s); return Optional.of(menu(p, false)); }
        Reply r;
        try {
            r = step(tenantId, channel, userKey, p, s, in);
        } catch (RuntimeException e) {
            log.warn("Legal assistant step failed: {}", e.toString());
            s.state = "MENU";
            r = Reply.of("حدث خطأ بسيط، نعتذر 🙏\n" + menuHint());
        }
        save(tenantId, channel, userKey, s);
        return Optional.of(r);
    }

    /** A message the assistant does not answer (switched off on this screen): it is kept in the inbox and the people who handle chats are told. */
    public void record(UUID tenantId, String channel, String userKey, String text) { record(tenantId, channel, userKey, text, null); }

    public void record(UUID tenantId, String channel, String userKey, String text, String name) {
        try {
            UUID conv = inbox.in(tenantId, channel, userKey, name, null, text);
            if (text != null && !text.isBlank()) inbox.needsPerson(tenantId, conv, channel, "WHATSAPP".equals(channel) ? "+" + userKey.replaceAll("\\D", "") : null, text);
        } catch (RuntimeException e) { log.warn("Could not record a chat message: {}", e.toString()); }
    }

    /** The first private message under a comment (Messenger / Instagram «private reply»): the greeting and the menu. Starts a session. */
    public Optional<Reply> commentOpening(UUID tenantId, String channel, String userKey, String name) {
        var p = profile(tenantId);
        if (!p.botMeta) return Optional.empty();
        var s = new Session("MENU", new LinkedHashMap<>(), null, Instant.now());
        if (name != null && !name.isBlank()) s.data.put("name", name.trim());
        save(tenantId, channel, userKey, s);
        return Optional.of(menu(p, true));
    }

    // ---- the steps -------------------------------------------------------------------------------------------------------------------

    private Reply step(UUID tenantId, String channel, String userKey, Profile p, Session s, String in) {
        boolean whatsapp = "WHATSAPP".equals(channel);
        switch (s.state) {
            case "AREA" -> {
                var opts = areaOptions(p);
                Integer i = pick(in, opts);
                if (i == null) return again("اختر نوع قضيتك:", opts);
                s.data.put("area", opts.get(i).key());
                s.data.put("areaTitle", opts.get(i).label());
                return startIntake(s, "callback".equals(s.data.get("flow")) ? "callback" : "consult");
            }
            case "DAY" -> {
                var opts = dayOptions(s);
                Integer i = pick(in, opts);
                if (i == null) return again("اختر اليوم المناسب:", opts);
                s.data.put("day", opts.get(i).key());
                return times(tenantId, p, s);
            }
            case "TIME" -> {
                var opts = timeOptions(s, p.tz);
                Integer i = pick(in, opts);
                if (i == null) return again("اختر الساعة المناسبة:", opts);
                s.data.put("time", opts.get(i).key());
                s.state = "CONFIRM";
                return summary(s, p.tz);
            }
            case "NAME_OK" -> {
                var yn = List.of(new Option("yes", "نعم"), new Option("no", "اسم آخر"));
                Integer i = pick(in, yn);
                if (i == null) return choose("هل نتواصل معك باسم «" + s.data.get("name") + "»؟", yn);
                if (i == 1) { s.state = "NAME"; return Reply.of("اكتب اسمك الكريم:"); }
                return afterName(s, whatsapp);
            }
            case "NAME" -> {
                if (in.length() < 2 || in.length() > 80 || in.matches("\\d+")) return Reply.of("اكتب اسمك (حرفين على الأقل):");
                String clean = in.replaceAll("[<>]", "").trim();   // a name is plain text
                if (clean.length() < 2) return Reply.of("اكتب اسمك (حرفين على الأقل):");
                s.data.put("name", clean);
                inbox.identify(tenantId, channel, userKey, clean, null);
                return afterName(s, whatsapp);
            }
            case "PHONE" -> {
                String phone = PhoneNormalizer.tryNormalize(in);
                if (phone == null || (phone.startsWith("+20") ? phone.length() != 13 : phone.length() < 9 || phone.length() > 16)) return Reply.of("الرقم غير صحيح، اكتب رقم الواتساب للتواصل (مثال: 01012345678):");
                s.data.put("phone", phone);
                inbox.identify(tenantId, channel, userKey, null, phone);
                return askTopic(s);
            }
            case "TOPIC" -> {
                boolean human = "human".equals(s.data.get("flow"));
                boolean skip = in.matches("(?i)\\s*(تخطي|تخطى|لا|skip|-)\\s*");
                if (!human && (skip || in.length() < 4)) return Reply.of("حتى يستعد المحامي لمكالمتك، اكتب باختصار تفاصيل مشكلتك أو استفسارك (جملة أو اثنتين):");
                String plain = in.replaceAll("[<>]", "");
                s.data.put("topic", skip ? "" : plain.length() > 900 ? plain.substring(0, 900) : plain);
                if (human) return finishInquiry(tenantId, channel, userKey, p, s, whatsapp, "HUMAN");
                if ("callback".equals(s.data.get("flow"))) return finishInquiry(tenantId, channel, userKey, p, s, whatsapp, "CALLBACK");
                var how = howOptions(p);
                s.state = "HOW";
                return choose("شكرًا " + s.data.get("name") + " 🙏 سجّلنا بياناتك. كيف تفضّل أن نكمل؟", how);
            }
            case "HOW" -> {
                var how = howOptions(p);
                Integer i = pick(in, how);
                if (i == null) return again("كيف تفضّل أن نكمل؟", how);
                if ("call".equals(how.get(i).key())) return finishInquiry(tenantId, channel, userKey, p, s, whatsapp, "CALLBACK");
                return days(tenantId, p, s);
            }
            case "CONFIRM" -> {
                var opts = List.of(new Option("ok", "تأكيد الحجز"), new Option("edit", "تغيير الموعد"));
                Integer i = pick(in, opts);
                if (i == null) return summary(s, p.tz);
                if (i == 1) return days(tenantId, p, s);
                return book(tenantId, channel, userKey, p, s, whatsapp);
            }
            default -> { return menuChoice(tenantId, channel, userKey, p, s, in, whatsapp); }
        }
    }

    private Reply menuChoice(UUID tenantId, String channel, String userKey, Profile p, Session s, String in, boolean whatsapp) {
        var opts = menuOptions(p);
        Integer i = pick(in, opts);
        String key = i != null ? opts.get(i).key() : intentKey(in);   // a number or button, or what the person wrote in their own words
        if (key == null) return menu(p, false, "لم أفهم رسالتك 🙏 اكتب رقم الخدمة، أو اختر من الأزرار:");
        return menuAction(key, tenantId, channel, userKey, p, s, in, whatsapp);
    }

    /** What a person asked for in their own words (Arabic, Egyptian dialect, a little English); null when nothing clear. Most specific first. */
    static String intentKey(String text) {
        String t = EgyptPlaces.norm(text == null ? "" : text).replaceAll("[^\\p{L}\\p{N} ]", " ").replaceAll("\\s+", " ").trim();
        if (t.length() < 3 || t.matches("\\d+")) return null;
        if (t.matches(".*(حجزي|موعدي|ميعادي|قضيتي|جلستي|جلساتي|متابعه|اتابع|عايز اعرف ميعاد|الجلسه الجايه).*")) return "status";
        if (t.matches(".*(كلمني|كلموني|اتصل بي|اتصلوا بي|اتصل علي|اتصالا|اتصال|مكالمه|رنو|call me|callback|call back).*")) return "callback";
        if (t.matches(".*(اكلم|اتكلم|اتحدث|التحدث|تحدث مع|كلم المحامي|المحامي نفسه|شخص حقيقي|موظف|انسان|speak to|talk to|human|agent).*")) return "lawyer";
        if (t.matches(".*(سعر|اسعار|اتعاب|بكام|تكلف|رسوم|price|fees|cost).*")) return "areas";   // «بكام الاستشارة» asks the price, not for an appointment
        if (t.matches(".*(احجز|حجز|موعد|ميعاد|استشار|مقابله|اقابل|قابله|book|appointment|consult).*")) return "book";
        if (t.matches(".*(عنوان|فين|مكان|موقع|خريطه|لوكيشن|مواعيد العمل|ساعات|الدوام|بتفتحوا|مفتوح|address|location|hours).*")) return "info";
        if (t.matches(".*(سعر|اسعار|اتعاب|بكام|تكلف|كشف|رسوم|مجالات|تخصص|خدمات|بتعملوا ايه|price|fees|cost).*")) return "areas";
        return null;
    }

    private Reply menuAction(String key, UUID tenantId, String channel, String userKey, Profile p, Session s, String in, boolean whatsapp) {
        if ("book".equals(key) && !p.bookingEnabled) key = "callback";
        switch (key) {
            case "callback" -> {
                var areas = areaOptions(p);
                if (areas.size() <= 1) {
                    if (!areas.isEmpty()) { s.data.put("area", areas.get(0).key()); s.data.put("areaTitle", areas.get(0).label()); }
                    return startIntake(s, "callback");
                }
                s.state = "AREA";
                s.data.put("flow", "callback");
                return choose("اختر نوع قضيتك:", areas);
            }
            case "book" -> {
                var areas = areaOptions(p);
                if (areas.size() <= 1) {
                    if (!areas.isEmpty()) { s.data.put("area", areas.get(0).key()); s.data.put("areaTitle", areas.get(0).label()); }
                    return startIntake(s, "consult");
                }
                s.state = "AREA";
                s.data.put("flow", "consult");
                return choose("اختر نوع قضيتك:", areas);
            }
            case "status" -> { return status(tenantId, userKey, whatsapp); }
            case "info" -> { return Reply.of(info(tenantId, p) + "\n\n" + menuHint()); }
            case "areas" -> { return Reply.of(areasAndFees(tenantId, p) + "\n\n" + menuHint()); }
            default -> { return startHuman(s, whatsapp); }   // the lawyer
        }
    }

    // ---- collecting who the person is and what they need ------------------------------------------------------------------------------

    private List<Option> howOptions(Profile p) {
        List<Option> o = new ArrayList<>();
        if (p.bookingEnabled) o.add(new Option("book", "حجز موعد استشارة"));
        o.add(new Option("call", "اتصال من المحامي بي"));
        return o;
    }

    /** Name, WhatsApp number and the details of the problem, then a choice: an appointment or a call from the lawyer. */
    private Reply startIntake(Session s, String flow) {
        s.data.put("flow", flow);
        if (s.data.get("name") instanceof String n && !n.isBlank()) {
            s.state = "NAME_OK";
            return choose("يسعدنا خدمتك 🙏 هل نتواصل معك باسم «" + n + "»؟", List.of(new Option("yes", "نعم"), new Option("no", "اسم آخر")));
        }
        s.state = "NAME";
        return Reply.of("يسعدنا خدمتك 🙏 اكتب اسمك الكريم:");
    }

    /** «Talk to the lawyer»: only what is missing is asked (name, number), then the lawyer is told at once and the assistant goes quiet. */
    private Reply startHuman(Session s, boolean whatsapp) {
        s.data.put("flow", "human");
        if (!(s.data.get("name") instanceof String n && !n.isBlank())) { s.state = "NAME"; return Reply.of("قبل أن أحوّلك للمحامي، اكتب اسمك الكريم:"); }
        if (!whatsapp && s.data.get("phone") == null) { s.state = "PHONE"; return Reply.of("اكتب رقم الواتساب ليتواصل معك المحامي (مثال: 01012345678):"); }
        return askTopic(s);
    }

    private Reply askTopic(Session s) {
        s.state = "TOPIC";
        return "human".equals(s.data.get("flow")) ? Reply.of("اكتب باختصار سبب طلبك ليكون المحامي على دراية، أو اكتب «تخطي»:")
                : Reply.of("اكتب باختصار تفاصيل مشكلتك أو استفسارك القانوني (جملة أو اثنتين) ليستعد المحامي قبل التواصل معك:");
    }

    private Reply finishInquiry(UUID tenantId, String channel, String userKey, Profile p, Session s, boolean whatsapp, String kind) {
        String name = String.valueOf(s.data.getOrDefault("name", ""));
        String phone = whatsapp ? "+" + userKey.replaceAll("\\D", "") : (String) s.data.get("phone");
        String topic = String.valueOf(s.data.getOrDefault("topic", ""));
        UUID conv = inbox.conversation(tenantId, channel, userKey, name, phone);
        inbox.inquiry(tenantId, kind, name, phone, topic, s.data.get("areaTitle") instanceof String a ? a : "", channel, conv);
        s.state = "MENU";
        for (String k : List.of("flow", "topic", "area", "areaTitle", "day", "days", "time", "times")) s.data.remove(k);
        if ("HUMAN".equals(kind)) {
            s.handedOffAt = Instant.now();
            return Reply.of("تم إبلاغ " + p.name + " ✅ وسيرد عليك بنفسه في أقرب وقت" + (phone == null || phone.isBlank() ? "" : " على الرقم " + phone) + " 🙏" + (p.phone.isBlank() ? "" : "\nللضرورة: " + p.phone));
        }
        return Reply.of("✅ تم تسجيل طلبك يا " + name + (phone == null || phone.isBlank() ? "" : "، وسيتصل بك المحامي على " + phone) + " في أقرب وقت.\nإن أردت تحديد موعد معين اكتب 0 ثم اختر «حجز استشارة».\n\n" + menuHint());
    }

    private Reply afterName(Session s, boolean whatsapp) {
        if (whatsapp || s.data.get("phone") != null) return askTopic(s);
        s.state = "PHONE";
        return Reply.of("اكتب رقم الواتساب للتواصل (مثال: 01012345678):");
    }

    private Reply days(UUID tenantId, Profile p, Session s) {
        if (!p.bookingEnabled) { s.state = "MENU"; return Reply.of("الحجز أونلاين متوقف حاليًا، تواصل مع المكتب" + (p.phone.isBlank() ? "." : ": " + p.phone) + "\n\n" + menuHint()); }
        List<String> free = new ArrayList<>();
        for (var d : bookings.availability(tenantId, null, null, 21)) if (((Number) d.get("free")).intValue() > 0) { free.add((String) d.get("date")); if (free.size() == 6) break; }
        if (free.isEmpty()) { s.state = "MENU"; return Reply.of("لا توجد مواعيد متاحة خلال الأسابيع القادمة، تواصل مع المكتب" + (p.phone.isBlank() ? "." : ": " + p.phone) + "\n\n" + menuHint()); }
        s.data.put("days", free);
        s.state = "DAY";
        return choose("اختر اليوم المناسب:", dayOptions(s));
    }

    private Reply times(UUID tenantId, Profile p, Session s) {
        List<Instant> slots = bookings.slots(tenantId, null, LocalDate.parse((String) s.data.get("day")), true);
        if (slots.isEmpty()) return days(tenantId, p, s);
        List<String> keys = new ArrayList<>();
        for (Instant i : slots.stream().limit(10).toList()) keys.add(i.toString());
        s.data.put("times", keys);
        s.state = "TIME";
        return choose("اختر الساعة (" + DAY.format(LocalDate.parse((String) s.data.get("day"))) + "):", timeOptions(s, p.tz));
    }

    private Reply summary(Session s, ZoneId tz) {
        StringBuilder b = new StringBuilder("راجع بيانات الحجز:\n");
        b.append("📅 ").append(when(Instant.parse((String) s.data.get("time")), tz)).append("\n");
        b.append("👤 ").append(s.data.get("name")).append("\n");
        if (s.data.get("phone") != null) b.append("📞 ").append(s.data.get("phone")).append("\n");
        if (s.data.get("areaTitle") != null) b.append("⚖️ ").append(s.data.get("areaTitle")).append("\n");
        if (s.data.get("topic") instanceof String t && !t.isBlank()) b.append("📝 ").append(t).append("\n");
        return choose(b.toString().strip(), List.of(new Option("ok", "تأكيد الحجز"), new Option("edit", "تغيير الموعد")));
    }

    private Reply book(UUID tenantId, String channel, String userKey, Profile p, Session s, boolean whatsapp) {
        String phone = whatsapp ? "+" + userKey.replaceAll("\\D", "") : (String) s.data.get("phone");
        try {
            var made = bookings.request(tenantId, new LegalBookingService.BookingReq(null, Instant.parse((String) s.data.get("time")), (String) s.data.get("name"), phone,
                    (String) s.data.getOrDefault("topic", ""), (String) s.data.get("area")), channel);
            s.state = "MENU";
            boolean approved = "APPROVED".equals(made.get("status"));
            return Reply.of((approved ? "✅ تم تأكيد موعدك " : "📩 تم إرسال طلب الحجز ") + when(Instant.parse((String) s.data.get("time")), p.tz)
                    + (approved ? "." : "، وسيؤكده المكتب قريبًا.") + "\nرقم الحجز: " + made.get("code")
                    + (p.address.isBlank() ? "" : "\n📍 " + p.address) + (p.mapUrl.isBlank() ? "" : "\n" + p.mapUrl)
                    + "\n\n" + menuHint());
        } catch (BusinessException e) {
            String code = e.getCode() == null ? "" : e.getCode();
            if ("SLOT_UNAVAILABLE".equals(code)) { s.data.remove("time"); Reply r = times(tenantId, p, s); return new Reply("هذا الموعد حُجز للتو، اختر موعدًا آخر:\n\n" + r.text(), r.buttons()); }
            s.state = "MENU";
            if ("TOO_MANY_BOOKINGS".equals(code)) return Reply.of("لديك حجوزات قادمة بهذا الرقم بالفعل؛ انتظر ردّ المكتب أو تواصل معه" + (p.phone.isBlank() ? "." : ": " + p.phone));
            if ("BOOKING_CLOSED".equals(code) || "LAWYER_UNAVAILABLE".equals(code)) return Reply.of("الحجز أونلاين متوقف حاليًا، تواصل مع المكتب" + (p.phone.isBlank() ? "." : ": " + p.phone));
            return Reply.of("تعذّر الحجز، تأكد من البيانات أو تواصل مع المكتب" + (p.phone.isBlank() ? "." : ": " + p.phone) + "\n\n" + menuHint());
        }
    }

    /** WhatsApp only (the number proves who writes): their next bookings and the next hearings of their cases. Elsewhere: the tracking page / the lawyer. */
    private Reply status(UUID tenantId, String userKey, boolean whatsapp) {
        var p = profile(tenantId);
        if (!whatsapp) return Reply.of("لمتابعة حجزك افتح: " + (p.site == null ? "صفحة متابعة الحجز على موقع المكتب" : p.site + "/booking") + "\nولمتابعة قضية اختر «التحدث مع المحامي» من القائمة.\n\n" + menuHint());
        String phone = PhoneNormalizer.tryNormalize("+" + userKey.replaceAll("\\D", ""));
        if (phone == null) return Reply.of("لم أجد بيانات مرتبطة برقمك.\n\n" + menuHint());
        var books = jdbc.sql("SELECT code, starts_at, status FROM legal.bookings WHERE tenant_id = :t AND guest_phone = :p AND status IN ('PENDING','APPROVED') AND starts_at > now() ORDER BY starts_at LIMIT 3")
                .param("t", tenantId).param("p", phone).query().listOfRows();
        var steps = jdbc.sql("""
                SELECT st.kind, st.starts_at, k.title, coalesce(nullif(st.location, ''), k.court) AS place FROM legal.case_steps st JOIN legal.cases k ON k.id = st.case_id
                JOIN legal.case_clients cc ON cc.case_id = k.id JOIN legal.clients c ON c.id = cc.client_id
                WHERE st.tenant_id = :t AND c.phone = :p AND NOT st.done AND st.kind IN ('HEARING','MEETING') AND st.starts_at > now() ORDER BY st.starts_at LIMIT 3
                """).param("t", tenantId).param("p", phone).query().listOfRows();
        if (books.isEmpty() && steps.isEmpty()) return Reply.of("لا توجد مواعيد قادمة مسجلة برقمك.\nلتفاصيل قضيتك اختر «التحدث مع المحامي».\n\n" + menuHint());
        StringBuilder b = new StringBuilder();
        for (var x : books) b.append("📅 حجز ").append(x.get("code")).append(": ").append(when(ts(x.get("starts_at")), p.tz)).append(" — ").append("APPROVED".equals(x.get("status")) ? "مؤكد" : "في انتظار التأكيد").append("\n");
        for (var x : steps) b.append("⚖️ ").append(LegalReminders.kindAr((String) x.get("kind"))).append(" قضية «").append(x.get("title")).append("»: ").append(when(ts(x.get("starts_at")), p.tz))
                .append(x.get("place") == null || x.get("place").toString().isBlank() ? "" : " — " + x.get("place")).append("\n");
        return Reply.of(b.toString().strip() + "\n\n" + menuHint());
    }

    private String info(UUID tenantId, Profile p) {
        StringBuilder b = new StringBuilder("🏛️ ").append(p.name);
        if (!p.address.isBlank()) b.append("\n📍 ").append(p.address);
        if (!p.mapUrl.isBlank()) b.append("\n🗺️ ").append(p.mapUrl);
        if (!p.phone.isBlank()) b.append("\n📞 ").append(p.phone);
        var hours = jdbc.sql("SELECT weekday, start_time, end_time FROM legal.working_hours WHERE tenant_id = :t ORDER BY weekday, start_time").param("t", tenantId).query().listOfRows();
        if (!hours.isEmpty()) {
            b.append("\n🕘 مواعيد العمل:");
            Map<Integer, List<String>> byDay = new LinkedHashMap<>();
            for (var h : hours) byDay.computeIfAbsent(((Number) h.get("weekday")).intValue(), k -> new ArrayList<>()).add(hm(h.get("start_time")) + " – " + hm(h.get("end_time")));
            for (int d : new int[]{6, 7, 1, 2, 3, 4, 5}) b.append("\n• ").append(dayName(d)).append(": ").append(byDay.containsKey(d) ? String.join("، ", byDay.get(d)) : "مغلق");
        }
        return b.toString();
    }

    private String areasAndFees(UUID tenantId, Profile p) {
        StringBuilder b = new StringBuilder();
        var areas = areaOptions(p);
        if (!areas.isEmpty()) { b.append("⚖️ مجالات العمل:"); for (var a : areas) b.append("\n• ").append(a.label()); }
        var services = profiles.services(tenantId, true);
        if (!services.isEmpty()) {
            b.append(b.length() > 0 ? "\n\n" : "").append("💼 الخدمات:");
            for (var sv : services) {
                Object price = sv.get("priceMinor");
                b.append("\n• ").append(sv.get("name")).append(" — ").append(sv.get("durationMinutes")).append(" دقيقة")
                        .append(price == null ? "" : ((Number) price).longValue() == 0 ? " — مجانًا" : " — " + String.format(Locale.US, "%,d", ((Number) price).longValue() / 100) + " ج.م");
            }
        }
        if (b.length() == 0) b.append("تواصل مع المكتب لمعرفة التفاصيل.");
        return b.append("\n\nℹ️ المساعد الآلي لا يقدّم استشارات قانونية؛ احجز موعدًا ليجيبك المحامي.").toString();
    }

    // ---- menus -----------------------------------------------------------------------------------------------------------------------

    private List<Option> menuOptions(Profile p) {
        List<Option> o = new ArrayList<>();
        if (p.bookingEnabled) o.add(new Option("book", "حجز استشارة"));
        o.add(new Option("status", "متابعة حجز أو قضية"));
        o.add(new Option("info", "العنوان والمواعيد"));
        o.add(new Option("areas", "المجالات والأتعاب"));
        o.add(new Option("lawyer", "التحدث مع المحامي"));
        return o;
    }

    private Reply menu(Profile p, boolean greet) { return menu(p, greet, null); }

    private Reply menu(Profile p, boolean greet, String lead) {
        StringBuilder b = new StringBuilder();
        if (greet) {
            b.append("أهلًا بك 👋 معك المساعد الآلي لمكتب ").append(p.name).append(". يسعدني مساعدتك في طلب استشارة أو الاتصال بالمحامي.");
            if (!p.welcome.isBlank()) b.append("\n").append(p.welcome.trim());
            b.append("\nاختر رقم الخدمة:");
        } else b.append(lead == null ? "اختر رقم الخدمة:" : lead);
        return choose(b.toString(), menuOptions(p));
    }

    private static String menuHint() { return "اكتب 0 للعودة للقائمة."; }

    private List<Option> areaOptions(Profile p) {
        List<Option> o = new ArrayList<>();
        for (Object x : p.areas) if (x instanceof Map<?, ?> m && m.get("key") instanceof String k && k.matches("[a-z_]{2,40}") && m.get("title") instanceof String t && !t.isBlank()) o.add(new Option(k, t));
        if (o.size() > 9) o = new ArrayList<>(o.subList(0, 9));
        if (!o.isEmpty()) o.add(new Option("other", "أخرى"));
        return o;
    }

    @SuppressWarnings("unchecked")
    private List<Option> dayOptions(Session s) {
        List<Option> o = new ArrayList<>();
        for (String d : (List<String>) s.data.getOrDefault("days", List.of())) o.add(new Option(d, DAY.format(LocalDate.parse(d))));
        return o;
    }

    @SuppressWarnings("unchecked")
    private List<Option> timeOptions(Session s, ZoneId tz) {
        List<Option> o = new ArrayList<>();
        for (String t : (List<String>) s.data.getOrDefault("times", List.of())) o.add(new Option(t, TIME.format(Instant.parse(t).atZone(tz)).replace("AM", "ص").replace("PM", "م")));
        return o;
    }

    /** Numbered text plus the same options as buttons (title = label; tapping sends the label, which {@link #pick} understands). */
    static Reply choose(String lead, List<Option> opts) {
        StringBuilder b = new StringBuilder(lead);
        List<ReplyButtons.Button> buttons = new ArrayList<>();
        for (int i = 0; i < opts.size(); i++) {
            b.append("\n").append(i + 1).append(") ").append(opts.get(i).label());
            buttons.add(new ReplyButtons.Button(clip(opts.get(i).label(), 20), opts.get(i).label()));
        }
        return new Reply(b.toString(), buttons);
    }

    private static Reply again(String lead, List<Option> opts) { return choose("اختر رقمًا من القائمة 🙏\n" + lead, opts); }

    /** The chosen option: a number (Latin or Arabic digits, «1» or «1-»), or the option's own label (a tapped button) — null when neither. */
    static Integer pick(String in, List<Option> opts) {
        String t = EgyptPlaces.norm(in).replaceAll("[^\\p{L}\\p{N} ]", " ").replaceAll("\\s+", " ").trim();
        if (t.matches("\\d{1,2}")) { int n = Integer.parseInt(t); return n >= 1 && n <= opts.size() ? n - 1 : null; }
        for (int i = 0; i < opts.size(); i++) {
            String l = EgyptPlaces.norm(opts.get(i).label()).replaceAll("[^\\p{L}\\p{N} ]", " ").replaceAll("\\s+", " ").trim();
            if (!l.isEmpty() && (t.equals(l) || t.equals(clipNorm(l)))) return i;
        }
        return null;
    }

    private static String clipNorm(String l) { return l.length() <= 20 ? l : l.substring(0, 20).trim(); }

    // ---- state -----------------------------------------------------------------------------------------------------------------------

    static final class Session {
        String state;
        Map<String, Object> data;
        Instant handedOffAt;
        Instant updatedAt;
        Session(String state, Map<String, Object> data, Instant handedOffAt, Instant updatedAt) { this.state = state; this.data = data; this.handedOffAt = handedOffAt; this.updatedAt = updatedAt; }
    }

    @SuppressWarnings("unchecked")
    private Session session(UUID tenantId, String channel, String userKey) {
        return jdbc.sql("SELECT state, data::text AS data, handed_off_at, updated_at FROM legal.bot_sessions WHERE tenant_id = :t AND channel = :c AND user_key = :u")
                .param("t", tenantId).param("c", channel).param("u", userKey).query().listOfRows().stream().findFirst().map(r -> {
                    Map<String, Object> d;
                    try { d = JSON.readValue((String) r.get("data"), LinkedHashMap.class); } catch (Exception e) { d = new LinkedHashMap<>(); }
                    return new Session((String) r.get("state"), d, r.get("handed_off_at") == null ? null : ts(r.get("handed_off_at")), ts(r.get("updated_at")));
                }).orElse(null);
    }

    private void save(UUID tenantId, String channel, String userKey, Session s) {
        String data;
        try { data = JSON.writeValueAsString(s.data); } catch (Exception e) { data = "{}"; }
        jdbc.sql("""
                INSERT INTO legal.bot_sessions (tenant_id, channel, user_key, state, data, handed_off_at, updated_at) VALUES (:t, :c, :u, :s, CAST(:d AS jsonb), :h, now())
                ON CONFLICT (tenant_id, channel, user_key) DO UPDATE SET state = :s, data = CAST(:d AS jsonb), handed_off_at = :h, updated_at = now()
                """).param("t", tenantId).param("c", channel).param("u", userKey).param("s", s.state).param("d", data)
                .param("h", s.handedOffAt == null ? null : java.sql.Timestamp.from(s.handedOffAt)).update();
    }

    /** The lawyer answers this person again with the assistant (from the dashboard): forget the hand-off. */
    public void resume(UUID tenantId, String channel, String userKey) {
        jdbc.sql("UPDATE legal.bot_sessions SET handed_off_at = NULL, state = 'MENU' WHERE tenant_id = :t AND channel = :c AND user_key = :u").param("t", tenantId).param("c", channel).param("u", userKey).update();
    }

    /** People who asked for the lawyer in the last day (the dashboard lists them so nobody is forgotten). */
    public List<Map<String, Object>> handoffs(UUID tenantId) {
        return com.platform.shared.Rows.camel(jdbc.sql("""
                SELECT channel, user_key, data->>'name' AS name, handed_off_at FROM legal.bot_sessions WHERE tenant_id = :t AND handed_off_at > now() - interval '3 days' ORDER BY handed_off_at DESC LIMIT 50
                """).param("t", tenantId).query().listOfRows());
    }

    // ---- profile ---------------------------------------------------------------------------------------------------------------------

    record Profile(String name, String phone, String address, String mapUrl, String site, String welcome, boolean bookingEnabled, boolean botWhatsapp, boolean botWhatsappAll, boolean botMeta, boolean botWeb,
                   List<Object> areas, ZoneId tz) {}

    Profile profile(UUID tenantId) {
        var r = jdbc.sql("""
                SELECT p.title, p.display_name, p.phone, p.office_address, p.office_city, p.map_url, p.bot_welcome, p.booking_enabled, p.bot_whatsapp, p.bot_whatsapp_all, p.bot_meta, p.bot_web,
                       p.practice_areas::text AS areas, t.timezone,
                       (SELECT d.host FROM core.tenant_domains d WHERE d.tenant_id = t.id AND d.is_verified ORDER BY d.is_primary DESC, (d.kind = 'CUSTOM') DESC, d.created_at LIMIT 1) AS host
                FROM legal.profiles p JOIN core.tenants t ON t.id = p.tenant_id WHERE p.tenant_id = :t
                """).param("t", tenantId).query().singleRow();
        String title = (String) r.get("title");
        ZoneId tz;
        try { tz = ZoneId.of((String) r.get("timezone")); } catch (RuntimeException e) { tz = ZoneId.of("Africa/Cairo"); }
        String address = String.join("، ", java.util.stream.Stream.of((String) r.get("office_address"), (String) r.get("office_city")).filter(x -> x != null && !x.isBlank()).toList());
        return new Profile((title == null || title.isBlank() ? "" : title + " ") + r.get("display_name"), nz(r.get("phone")), address, nz(r.get("map_url")),
                r.get("host") == null ? null : "https://" + r.get("host"), nz(r.get("bot_welcome")), Boolean.TRUE.equals(r.get("booking_enabled")),
                Boolean.TRUE.equals(r.get("bot_whatsapp")), Boolean.TRUE.equals(r.get("bot_whatsapp_all")), Boolean.TRUE.equals(r.get("bot_meta")), !Boolean.FALSE.equals(r.get("bot_web")),
                com.platform.shared.Rows.jsonList(r.get("areas")), tz);
    }

    // ---- helpers ---------------------------------------------------------------------------------------------------------------------

    private static String when(Instant at, ZoneId tz) { return LegalWhatsApp.when(tz, at); }

    private static String hm(Object t) { String s = String.valueOf(t); java.time.LocalTime lt = java.time.LocalTime.parse(s.length() > 8 ? s.substring(0, 8) : s); return TIME.format(lt).replace("AM", "ص").replace("PM", "م"); }

    private static String dayName(int isoDay) { return java.time.DayOfWeek.of(isoDay).getDisplayName(java.time.format.TextStyle.FULL, new Locale("ar")); }

    private static Instant ts(Object o) { return o instanceof java.sql.Timestamp t ? t.toInstant() : o instanceof java.time.OffsetDateTime odt ? odt.toInstant() : (Instant) o; }

    private static String nz(Object o) { return o == null ? "" : o.toString(); }

    private static String clip(String s, int max) { return s.length() <= max ? s : s.substring(0, max); }
}
