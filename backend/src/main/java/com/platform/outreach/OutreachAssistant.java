package com.platform.outreach;

import com.platform.chat.AiProvider;
import com.platform.legal.EgyptPlaces;
import com.platform.shared.PhoneNormalizer;
import com.platform.shared.PlatformProperties;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * Answers a business that replied to an ad: the AI (prompt built only from the channel's own types) or the free numbered-menu bot (no AI, no cost).
 * Every AI answer goes through {@link OutreachGuards}; a failed check gets one rewrite, then a safe fixed answer and a hand-over to a person.
 */
@Service
public class OutreachAssistant {
    private static final Logger log = LoggerFactory.getLogger(OutreachAssistant.class);
    static final String HUMAN = "[[HUMAN]]";
    public static final String FALLBACK = "شكراً لرسالتك 🌷 هيرد عليك واحد من فريقنا قريباً.";

    public record Answer(String text, boolean human, String problem) {}

    private final JdbcClient jdbc;
    private final OutreachKnowledge knowledge;
    private final AiProvider ai;
    private final PlatformProperties props;

    public OutreachAssistant(JdbcClient jdbc, OutreachKnowledge knowledge, AiProvider ai, PlatformProperties props) { this.jdbc = jdbc; this.knowledge = knowledge; this.ai = ai; this.props = props; }

    /** The registration link of one type: lawyers on their own site, everyone else on the main one. */
    public String registerLink(String type) {
        if ("LAWYER".equals(type) && props.hasLawyerDomain()) return "https://" + props.lawyerDomain().trim().toLowerCase() + "/register";
        return "https://" + props.rootDomain() + "/register?type=" + type;
    }

    Set<String> links(List<String> types) { Set<String> s = new LinkedHashSet<>(); for (String t : types) s.add(registerLink(t)); return s; }

    static String typeName(String t) { return switch (t) { case "LAWYER" -> "المحامين"; case "CLINIC" -> "العيادات والأطباء"; case "SERVICE" -> "أصحاب الخدمات"; default -> "المتاجر"; }; }

    /** The system prompt: rules, then the documents and prices of THESE types only. */
    public String prompt(List<String> types, String adText) {
        StringBuilder b = new StringBuilder();
        b.append("أنت مساعد مبيعات ودود لفريق منصتنا، بتكلم أصحاب ").append(String.join(" و", types.stream().map(OutreachAssistant::typeName).toList()))
                .append(" على واتساب أو ماسنجر بعد ما وصلتهم رسالة تعريفية مننا. هدفك تشرح بإيجاز وتشجّعهم يسجلوا مجاناً من الرابط.\n\nالقواعد:\n")
                .append("- اتكلم بلهجة مصرية بسيطة ومحترمة، في جملتين أو ثلاثة بحد أقصى، من غير تكرار.\n")
                .append("- استخدم المعلومات والأسعار المكتوبة تحت فقط. لو السؤال برّه المكتوب قول إنك هتحوّله لحد من الفريق وضيف العلامة ").append(HUMAN).append(" في آخر الرد.\n")
                .append("- ممنوع تخترع أي رقم أو سعر أو ميزة أو وعد. أي رقم تقوله لازم يكون مكتوب في الأسعار تحت بالحرف.\n")
                .append("- ممنوع تذكر أي نوع نشاط غير اللي ذكرته فوق، ولا تقارن بمنصات تانية.\n")
                .append("- رابط التسجيل المسموح فقط: ").append(String.join(" أو ", links(types))).append(" — حطه مرة واحدة لما يكون مناسب.\n")
                .append("- لو طلب يتكلم مع شخص، أو اشتكى، أو سأل عن حاجة قانونية أو طبية أو مالية خاصة بيه، حوّله بالعلامة ").append(HUMAN).append(".\n")
                .append("- لو قال إنه مش مهتم، اشكره بلطف وخلاص.\n");
        if (adText != null && !adText.isBlank()) b.append("\nرسالتنا الأولى لهم كانت:\n").append(adText).append("\n");
        for (var d : knowledge.docs(types, true)) b.append("\n[").append(typeName((String) d.get("type"))).append("] ").append(d.get("title")).append(":\n").append(d.get("body")).append("\n");
        var prices = knowledge.prices(types, true);
        if (!prices.isEmpty()) { b.append("\nالأسعار (الوحيدة المسموح ذكرها):\n"); for (var p : prices) b.append(OutreachKnowledge.line(p)).append("\n"); }
        return b.toString();
    }

    /** The conversation as model turns, from the business's first message on (the ad itself is in the prompt). */
    private List<AiProvider.Turn> history(long conversationId) {
        List<AiProvider.Turn> turns = new ArrayList<>();
        var rows = jdbc.sql("SELECT direction, sender, text FROM outreach.messages WHERE conversation_id = :c AND text IS NOT NULL ORDER BY id DESC LIMIT 12").param("c", conversationId).query().listOfRows();
        for (int i = rows.size() - 1; i >= 0; i--) {
            var r = rows.get(i);
            boolean in = "IN".equals(r.get("direction"));
            if (turns.isEmpty() && !in) continue;
            if (!turns.isEmpty() && turns.get(turns.size() - 1).role().equals(in ? "user" : "model")) {   // two in a row: merge, models want alternating turns
                AiProvider.Turn last = turns.remove(turns.size() - 1);
                turns.add(new AiProvider.Turn(last.role(), last.text() + "\n" + r.get("text"), List.of(), List.of(), null));
            } else turns.add(in ? AiProvider.Turn.user((String) r.get("text")) : AiProvider.Turn.model((String) r.get("text")));
        }
        return turns;
    }

    private String adText(long conversationId) {
        return jdbc.sql("SELECT text FROM outreach.messages WHERE conversation_id = :c AND sender = 'CAMPAIGN' ORDER BY id LIMIT 1").param("c", conversationId).query(String.class).optional().orElse(null);
    }

    public boolean aiAvailable() { return ai.available(); }

    /** AI answer for a conversation, or for a one-off test when {@code conversationId} is 0. */
    public Answer answerAi(List<String> types, long conversationId, String userText) {
        String system = prompt(types, conversationId == 0 ? null : adText(conversationId));
        List<AiProvider.Turn> turns = conversationId == 0 ? new ArrayList<>() : new ArrayList<>(history(conversationId));
        if (turns.isEmpty() || !turns.get(turns.size() - 1).role().equals("user") || (userText != null && !turns.get(turns.size() - 1).text().contains(userText))) turns.add(AiProvider.Turn.user(userText == null ? "..." : userText));
        Set<String> numbers = knowledge.allowedNumbers(types), links = links(types);
        String problem = null;
        for (int attempt = 0; attempt < 2; attempt++) {
            List<AiProvider.Turn> t = new ArrayList<>(turns);
            if (problem != null) { t.add(AiProvider.Turn.model("(رد مرفوض)")); t.add(AiProvider.Turn.user("الرد السابق مخالف للقواعد (" + problem + "). اكتب ردًا جديدًا بالمعلومات والأسعار المكتوبة فقط، من غير أي نوع نشاط تاني.")); }
            String raw;
            try { raw = ai.next(system, t, List.of()).text(); }
            catch (AiProvider.AiUnavailableException e) { log.warn("outreach AI unavailable: {}", e.describe()); return new Answer(FALLBACK, true, "AI unavailable"); }
            boolean human = raw != null && raw.contains(HUMAN);
            String text = raw == null ? "" : raw.replace(HUMAN, "").trim();
            problem = OutreachGuards.check(text, types, numbers, links);
            if (problem == null) return new Answer(text, human, null);
        }
        log.info("outreach AI answer rejected twice: {}", problem);
        return new Answer(FALLBACK, true, problem);
    }

    // ---- the free menu bot -----------------------------------------------------------------------------------------------------------

    public static final String MENU = "أهلاً 👋 اختار رقم:\n1️⃣ إيه المنصة وبتقدم إيه؟\n2️⃣ الأسعار\n3️⃣ أسجل إزاي؟\n4️⃣ أكلم حد من الفريق";

    /** No AI: the business types a number (or a word) and gets a fixed answer built from the same documents and prices. */
    public Answer answerBot(List<String> types, String userText) {
        String t = EgyptPlaces.norm(PhoneNormalizer.latinDigits(userText == null ? "" : userText)).replace("ة", "ه");
        String choice = t.equals("1") ? "about" : t.equals("2") ? "prices" : t.equals("3") ? "register" : t.equals("4") ? "human"
                : t.matches(".*(سعر|اسعار|بكام|كام|تكلف|سعره).*") ? "prices" : t.matches(".*(سجل|تسجيل|اشترك|اشتراك|ابدا|ابدأ).*") ? "register" : t.matches(".*(حد|موظف|فريق|شخص|اكلم).*") ? "human" : t.matches(".*(ايه|إيه|يعني|شرح|تفاصيل|منصه).*") ? "about" : "menu";
        switch (choice) {
            case "about": {
                StringBuilder b = new StringBuilder();
                for (String ty : types) { var docs = knowledge.docs(List.of(ty), true); if (!docs.isEmpty()) { if (types.size() > 1) b.append("*").append(typeName(ty)).append("*\n"); b.append(docs.get(0).get("body")).append("\n\n"); } }
                return new Answer(b.toString().trim() + "\n\nاكتب 2 للأسعار أو 3 للتسجيل.", false, null);
            }
            case "prices": {
                StringBuilder b = new StringBuilder("الأسعار:\n");
                for (var p : knowledge.prices(types, true)) b.append(OutreachKnowledge.line(p)).append("\n");
                return new Answer(b.toString().trim() + "\n\nاكتب 3 للتسجيل المجاني.", false, null);
            }
            case "register": {
                StringBuilder b = new StringBuilder("التسجيل مجاني ويأخذ دقائق:\n");
                for (String ty : types) b.append(types.size() > 1 ? typeName(ty) + ": " : "").append(registerLink(ty)).append("\n");
                return new Answer(b.toString().trim(), false, null);
            }
            case "human": return new Answer("تمام 🌷 هيرد عليك واحد من فريقنا قريباً.", true, null);
            default: return new Answer(MENU, false, null);
        }
    }

    /** Types of a channel, from the database. */
    public List<String> types(long channelId) {
        return jdbc.sql("SELECT t FROM outreach.channels c, unnest(c.types) t WHERE c.id = :id ORDER BY t").param("id", channelId).query(String.class).list();
    }

    public Map<String, Object> test(List<String> types, String text, boolean bot) {
        List<String> ty = OutreachChannels.cleanTypes(types);
        Answer a = bot ? answerBot(ty, text) : answerAi(ty, 0, text);
        return Map.of("text", a.text(), "human", a.human(), "problem", a.problem() == null ? "" : a.problem());
    }
}
