package com.platform.commerce.loyaltycard;

import com.platform.audit.AuditService;
import com.platform.billing.WalletService;
import com.platform.shared.BusinessException;
import com.platform.shared.PhoneNormalizer;
import com.platform.shared.Rows;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Gift cards of a shop: sold at the counter (the shop took the money) or requested on the website (active once the shop confirms the payment). The holder keeps
 * the card on the web, in Apple Wallet (the shop's own certificate) or Google Wallet; staff spend it at the counter by scanning it, and online it is turned into
 * a one-time coupon of the amount the holder chooses, so checkout stays exactly as it is.
 */
@Service
public class GiftCardService {
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final String ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    private final JdbcClient jdbc;
    private final LoyaltyCardService cards;
    private final GoogleWalletClient google;
    private final WalletService wallet;
    private final AuditService audit;

    public GiftCardService(JdbcClient jdbc, LoyaltyCardService cards, GoogleWalletClient google, WalletService wallet, AuditService audit) {
        this.jdbc = jdbc;
        this.cards = cards;
        this.google = google;
        this.wallet = wallet;
        this.audit = audit;
    }

    private static String newCode() {
        var b = new StringBuilder("GC-");
        for (int i = 0; i < 8; i++) { if (i == 4) b.append('-'); b.append(ALPHABET.charAt(RANDOM.nextInt(ALPHABET.length()))); }
        return b.toString();
    }

    private static long minor(BigDecimal amount) {
        if (amount == null || amount.signum() <= 0 || amount.compareTo(BigDecimal.valueOf(100_000)) > 0) throw BusinessException.badRequest("VALIDATION_ERROR", "Enter an amount between 1 and 100,000");
        return amount.multiply(BigDecimal.valueOf(100)).setScale(0, RoundingMode.DOWN).longValueExact();
    }

    private static String optPhone(String raw) { return raw == null || raw.isBlank() ? null : PhoneNormalizer.normalize(raw.replace(" ", "")); }
    private static String text(String v, int n) { return v == null ? "" : LoyaltyCardService.limit(v.trim(), n); }

    // ---- the website -------------------------------------------------------------------------------------------------------

    public Map<String, Object> options(UUID t) {
        var s = cards.settingsRow(t);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("enabled", s.get("gift_online"));
        m.put("amounts", Arrays.stream(((String) s.get("gift_amounts")).split(",")).map(String::trim).filter(x -> !x.isEmpty()).map(Integer::valueOf).toList());
        m.put("payNote", s.get("gift_pay_note"));
        m.put("shopName", s.get("shop_name"));
        m.put("color", cards.color(s));
        m.put("textColor", s.get("text_color"));
        m.put("logoUrl", cards.logoUrl(t));
        m.put("currency", s.get("currency"));
        return m;
    }

    public record RequestReq(Integer amount, String buyerName, String buyerPhone, String recipientName, String recipientPhone, String message) {}

    /** A customer asks for a gift card on the website: it waits (PENDING) until the shop confirms the payment. */
    @Transactional
    public Map<String, Object> request(UUID t, RequestReq r) {
        var o = options(t);
        if (!Boolean.TRUE.equals(o.get("enabled"))) throw BusinessException.badRequest("GIFT_OFF", "This shop does not sell gift cards online");
        if (r.amount() == null || !((List<?>) o.get("amounts")).contains(r.amount())) throw BusinessException.badRequest("VALIDATION_ERROR", "Choose one of the amounts");
        if (r.buyerName() == null || r.buyerName().isBlank()) throw BusinessException.badRequest("VALIDATION_ERROR", "Enter your name");
        String buyer = optPhone(r.buyerPhone());
        if (buyer == null) throw BusinessException.badRequest("VALIDATION_ERROR", "Enter your mobile number");
        if (jdbc.sql("SELECT count(*) FROM commerce.gift_cards WHERE tenant_id = :t AND buyer_phone = :p AND status = 'PENDING' AND created_at > now() - interval '1 day'").param("t", t).param("p", buyer).query(Long.class).single() >= 3)
            throw BusinessException.badRequest("TOO_MANY", "You already have gift card requests waiting for payment");
        var c = create(t, null, "ONLINE", "PENDING", r.amount() * 100L, (String) o.get("currency"), r.buyerName(), buyer, r.recipientName(), optPhone(r.recipientPhone()), r.message(), null);
        wallet.notifyOwner(t, "طلب كارت هدية جديد / New gift card request", r.buyerName().trim() + " · " + r.amount() + " " + o.get("currency") + " — فعّله بعد استلام المبلغ / activate it once paid", "GIFT_CARD_REQUEST");
        return view(c, false);
    }

    // ---- the dashboard --------------------------------------------------------------------------------------------------------

    public record IssueReq(BigDecimal amount, String buyerName, String buyerPhone, String recipientName, String recipientPhone, String message, Integer validMonths) {}

    /** Sold at the counter: active at once. */
    @Transactional
    public Map<String, Object> issue(UUID t, UUID actor, IssueReq r) {
        long amount = minor(r.amount());
        int months = r.validMonths() == null ? 12 : r.validMonths();
        if (months < 0 || months > 60) throw BusinessException.badRequest("VALIDATION_ERROR", "Validity must be 0 (no end) to 60 months");
        var s = cards.settingsRow(t);
        var c = create(t, actor, "COUNTER", "ACTIVE", amount, (String) s.get("currency"), r.buyerName(), optPhone(r.buyerPhone()), r.recipientName(), optPhone(r.recipientPhone()), r.message(),
                months == 0 ? null : Instant.now().plus(Duration.ofDays(30L * months)));
        audit.record(actor, t, "GIFT_CARD_ISSUED", "gift_card", (UUID) c.get("id"), "{\"amountMinor\":" + amount + "}");
        return view(c, true);
    }

    private Map<String, Object> create(UUID t, UUID actor, String source, String status, long amount, String currency, String buyerName, String buyerPhone, String recipientName, String recipientPhone,
                                       String message, Instant expires) {
        String code;
        do code = newCode(); while (jdbc.sql("SELECT count(*) FROM commerce.gift_cards WHERE tenant_id = :t AND code = :c").param("t", t).param("c", code).query(Long.class).single() > 0);
        UUID id = UUID.randomUUID();
        jdbc.sql("""
                INSERT INTO commerce.gift_cards (id, tenant_id, auth_token, code, status, source, initial_minor, balance_minor, currency, buyer_name, buyer_phone, recipient_name, recipient_phone, message, expires_at, created_by, activated_at)
                VALUES (:i, :t, :a, :c, :st, :src, :amt, :amt, :cur, :bn, :bp, :rn, :rp, :m, :e, :u, CASE WHEN :st = 'ACTIVE' THEN now() END)
                """).param("i", id).param("t", t).param("a", LoyaltyCardService.newToken()).param("c", code).param("st", status).param("src", source).param("amt", amount).param("cur", currency)
                .param("bn", text(buyerName, 120)).param("bp", buyerPhone).param("rn", text(recipientName, 120)).param("rp", recipientPhone).param("m", text(message, 300))
                .param("e", expires == null ? null : Timestamp.from(expires)).param("u", actor).update();
        if ("ACTIVE".equals(status)) ledger(id, amount, "ISSUE", null, actor);
        return row(id);
    }

    private void ledger(UUID card, long delta, String reason, String coupon, UUID actor) {
        jdbc.sql("INSERT INTO commerce.gift_card_ledger (card_id, delta_minor, reason, coupon_code, by_user) VALUES (:c, :d, :r, :k, :u)").param("c", card).param("d", delta).param("r", reason).param("k", coupon).param("u", actor).update();
    }

    private Map<String, Object> row(UUID id) {
        return jdbc.sql("SELECT * FROM commerce.gift_cards WHERE id = :i").param("i", id).query().listOfRows().stream().findFirst().orElseThrow(() -> BusinessException.notFound("GIFT_NOT_FOUND", "No such gift card"));
    }

    public Map<String, Object> list(UUID t, String status, String q) {
        String like = q == null || q.isBlank() ? null : "%" + q.trim() + "%";
        var items = jdbc.sql("""
                SELECT * FROM commerce.gift_cards WHERE tenant_id = :t AND (CAST(:s AS text) IS NULL OR status = :s)
                  AND (CAST(:q AS text) IS NULL OR code ILIKE :q OR buyer_name ILIKE :q OR recipient_name ILIKE :q OR buyer_phone LIKE :q OR recipient_phone LIKE :q)
                ORDER BY created_at DESC LIMIT 200
                """).param("t", t).param("s", status == null || status.isBlank() ? null : status.toUpperCase()).param("q", like).query().listOfRows().stream().map(c -> view(c, true)).toList();
        var totals = jdbc.sql("SELECT coalesce(sum(initial_minor) FILTER (WHERE status <> 'PENDING'), 0) AS sold, coalesce(sum(balance_minor) FILTER (WHERE status = 'ACTIVE'), 0) AS outstanding, count(*) FILTER (WHERE status = 'PENDING') AS pending FROM commerce.gift_cards WHERE tenant_id = :t")
                .param("t", t).query().singleRow();
        return Map.of("items", items, "soldMinor", totals.get("sold"), "outstandingMinor", totals.get("outstanding"), "pending", totals.get("pending"));
    }

    /** The shop received the money of an online request: the card becomes usable. */
    @Transactional
    public Map<String, Object> activate(UUID t, UUID actor, UUID id) {
        var c = mine(t, id);
        if (!"PENDING".equals(c.get("status"))) throw BusinessException.badRequest("NOT_PENDING", "This gift card is not waiting for payment");
        jdbc.sql("UPDATE commerce.gift_cards SET status = 'ACTIVE', activated_at = now(), expires_at = now() + interval '12 months', pass_updated_at = now() WHERE id = :i").param("i", id).update();
        ledger(id, ((Number) c.get("initial_minor")).longValue(), "ISSUE", null, actor);
        audit.record(actor, t, "GIFT_CARD_ACTIVATED", "gift_card", id, null);
        return view(row(id), true);
    }

    @Transactional
    public Map<String, Object> voidCard(UUID t, UUID actor, UUID id) {
        var c = mine(t, id);
        if ("VOID".equals(c.get("status"))) return view(c, true);
        long left = ((Number) c.get("balance_minor")).longValue();
        jdbc.sql("UPDATE commerce.gift_cards SET status = 'VOID', balance_minor = 0, pass_updated_at = now() WHERE id = :i").param("i", id).update();
        if (left > 0 && "ACTIVE".equals(c.get("status"))) ledger(id, -left, "VOID", null, actor);
        audit.record(actor, t, "GIFT_CARD_VOIDED", "gift_card", id, null);
        refresh(t, (UUID) c.get("serial"));
        return view(row(id), true);
    }

    private Map<String, Object> mine(UUID t, UUID id) {
        var c = row(id);
        if (!t.equals(c.get("tenant_id"))) throw BusinessException.notFound("GIFT_NOT_FOUND", "No such gift card");
        return c;
    }

    /** The gift card behind a scanned QR (serial), a pasted card link or a typed code. */
    public Map<String, Object> lookup(UUID t, String raw) {
        var c = find(t, raw);
        Map<String, Object> m = view(c, true);
        m.put("history", Rows.camel(jdbc.sql("SELECT delta_minor, reason, coupon_code, created_at FROM commerce.gift_card_ledger WHERE card_id = :c ORDER BY id DESC LIMIT 20").param("c", c.get("id")).query().listOfRows()));
        return m;
    }

    private Map<String, Object> find(UUID t, String raw) {
        if (raw == null || raw.isBlank()) throw BusinessException.badRequest("VALIDATION_ERROR", "Scan the gift card or type its code");
        String c = LoyaltyCardService.serialText(raw);
        try {
            UUID serial = UUID.fromString(c);
            return jdbc.sql("SELECT * FROM commerce.gift_cards WHERE tenant_id = :t AND serial = :s").param("t", t).param("s", serial).query().listOfRows().stream().findFirst()
                    .orElseThrow(() -> BusinessException.notFound("GIFT_NOT_FOUND", "No gift card of this shop matches"));
        } catch (IllegalArgumentException notSerial) {
            String code = raw.trim().toUpperCase().replace(" ", "");
            if (!code.startsWith("GC-")) code = "GC-" + code;
            if (code.length() == 11) code = code.substring(0, 7) + "-" + code.substring(7);   // typed without the middle dash
            return jdbc.sql("SELECT * FROM commerce.gift_cards WHERE tenant_id = :t AND code = :c").param("t", t).param("c", code).query().listOfRows().stream().findFirst()
                    .orElseThrow(() -> BusinessException.notFound("GIFT_NOT_FOUND", "No gift card of this shop matches"));
        }
    }

    public record SpendReq(String code, BigDecimal amount) {}

    /** Spent at the counter. */
    @Transactional
    public Map<String, Object> spend(UUID t, UUID actor, SpendReq r) {
        var c = find(t, r.code());
        long amount = minor(r.amount());
        usable(c);
        if (jdbc.sql("UPDATE commerce.gift_cards SET balance_minor = balance_minor - :a, pass_updated_at = now() WHERE id = :i AND balance_minor >= :a").param("a", amount).param("i", c.get("id")).update() == 0)
            throw BusinessException.badRequest("NOT_ENOUGH_BALANCE", "The gift card does not have that much");
        ledger((UUID) c.get("id"), -amount, "SPEND", null, actor);
        refresh(t, (UUID) c.get("serial"));
        return lookup(t, c.get("serial").toString());
    }

    private static void usable(Map<String, Object> c) {
        if ("PENDING".equals(c.get("status"))) throw BusinessException.badRequest("GIFT_PENDING", "This gift card is waiting for the shop to confirm its payment");
        if ("VOID".equals(c.get("status"))) throw BusinessException.badRequest("GIFT_VOID", "This gift card was cancelled");
        if (c.get("expires_at") != null && ((Timestamp) c.get("expires_at")).toInstant().isBefore(Instant.now())) throw BusinessException.badRequest("GIFT_EXPIRED", "This gift card has expired");
    }

    // ---- the holder -----------------------------------------------------------------------------------------------------------

    private Map<String, Object> authorized(UUID serial, String token) {
        var c = jdbc.sql("SELECT * FROM commerce.gift_cards WHERE serial = :s").param("s", serial).query().listOfRows().stream().findFirst().orElse(null);
        if (c == null || !LoyaltyCardService.sameToken(token, (String) c.get("auth_token"))) throw BusinessException.notFound("GIFT_NOT_FOUND", "This gift card does not exist");
        return c;
    }

    public Map<String, Object> card(UUID serial, String token) {
        var c = authorized(serial, token);
        Map<String, Object> m = view(c, false);
        UUID t = (UUID) c.get("tenant_id");
        boolean live = "ACTIVE".equals(c.get("status"));
        var s = cards.settingsRow(t);
        m.put("payNote", "PENDING".equals(c.get("status")) ? s.get("gift_pay_note") : null);
        m.put("appleUrl", live && cards.appleReady(t) ? cards.platformBase() + "/api/v1/wallet/gifts/" + serial + "/apple?t=" + token : null);
        m.put("googleUrl", live && cards.googleReady() ? google.saveUrl("giftCard", googleClass(t, s), googleObject(c, s), List.of(cards.shopBase(t), cards.platformBase())) : null);
        m.put("history", Rows.camel(jdbc.sql("SELECT delta_minor, reason, coupon_code, created_at FROM commerce.gift_card_ledger WHERE card_id = :c ORDER BY id DESC LIMIT 20").param("c", c.get("id")).query().listOfRows()));
        return m;
    }

    /** Online: part of the balance becomes a one-time coupon for this shop's checkout (valid 30 days). */
    @Transactional
    public Map<String, Object> coupon(UUID serial, String token, BigDecimal amount) {
        var c = authorized(serial, token);
        usable(c);
        long a = minor(amount);
        if (jdbc.sql("UPDATE commerce.gift_cards SET balance_minor = balance_minor - :a, pass_updated_at = now() WHERE id = :i AND balance_minor >= :a").param("a", a).param("i", c.get("id")).update() == 0)
            throw BusinessException.badRequest("NOT_ENOUGH_BALANCE", "The gift card does not have that much");
        UUID t = (UUID) c.get("tenant_id");
        String code;
        do code = "GC" + newCode().substring(2).replace("-", ""); while (jdbc.sql("SELECT count(*) FROM commerce.coupons WHERE tenant_id = :t AND code = :c").param("t", t).param("c", code).query(Long.class).single() > 0);
        jdbc.sql("INSERT INTO commerce.coupons (tenant_id, code, discount_type, value, min_order_minor, ends_at, max_redemptions, per_customer_limit) VALUES (:t, :c, 'FIXED', :v, :v, :e, 1, 1)")
                .param("t", t).param("c", code).param("v", a).param("e", Timestamp.from(Instant.now().plus(Duration.ofDays(30)))).update();
        ledger((UUID) c.get("id"), -a, "COUPON", code, null);
        refresh(t, serial);
        Map<String, Object> m = new LinkedHashMap<>(card(serial, token));
        m.put("couponCode", code);
        m.put("couponMinor", a);
        return m;
    }

    private Map<String, Object> view(Map<String, Object> c, boolean staff) {
        UUID t = (UUID) c.get("tenant_id");
        Map<String, Object> m = new LinkedHashMap<>();
        if (staff) {
            m.put("id", c.get("id"));
            m.put("buyerName", c.get("buyer_name"));
            m.put("buyerPhone", c.get("buyer_phone"));
            m.put("recipientPhone", c.get("recipient_phone"));
            m.put("source", c.get("source"));
            m.put("createdAt", c.get("created_at"));
            m.put("cardUrl", cards.shopBase(t) + "/gift-cards/card?s=" + c.get("serial") + "&t=" + c.get("auth_token"));
        } else {
            m.put("buyerName", c.get("buyer_name"));
        }
        m.put("serial", c.get("serial"));
        m.put("code", c.get("code"));
        m.put("status", c.get("status"));
        m.put("initialMinor", c.get("initial_minor"));
        m.put("balanceMinor", c.get("balance_minor"));
        m.put("currency", c.get("currency"));
        m.put("recipientName", c.get("recipient_name"));
        m.put("message", c.get("message"));
        m.put("expiresAt", c.get("expires_at"));
        var s = cards.settingsRow(t);
        m.put("shopName", s.get("shop_name"));
        m.put("color", cards.color(s));
        m.put("textColor", s.get("text_color"));
        m.put("logoUrl", cards.logoUrl(t));
        if (!staff) m.put("token", c.get("auth_token"));
        if (staff || "PENDING".equals(c.get("status"))) m.put("cardUrl", cards.shopBase(t) + "/gift-cards/card?s=" + c.get("serial") + "&t=" + c.get("auth_token"));
        return m;
    }

    // ---- wallets ------------------------------------------------------------------------------------------------------------------

    private void refresh(UUID t, UUID serial) {
        try {
            cards.pushSerial(t, serial);
            if (cards.googleReady()) {
                var c = jdbc.sql("SELECT * FROM commerce.gift_cards WHERE serial = :s").param("s", serial).query().listOfRows().get(0);
                google.patchObject("giftCard", objectId(serial), googleObject(c, cards.settingsRow(t)));
            }
        } catch (RuntimeException ignored) {
            // the wallet copy catches up at the next change; the balance itself is already saved
        }
    }

    public byte[] applePass(UUID serial, String token) {
        var c = authorized(serial, token);
        usable(c);
        UUID t = (UUID) c.get("tenant_id");
        var apple = cards.apple(t);
        var s = cards.settingsRow(t);
        Map<String, Object> p = cards.passBase(serial, token, s, apple, "كارت هدية " + s.get("shop_name"));
        List<Map<String, Object>> primary = new ArrayList<>(), secondary = new ArrayList<>(), back = new ArrayList<>();
        primary.add(LoyaltyCardService.field("balance", "الرصيد", money(((Number) c.get("balance_minor")).longValue()) + " " + c.get("currency"), "رصيد كارت الهدية الآن %@"));
        secondary.add(LoyaltyCardService.field("code", "الكود", c.get("code"), null));
        if (!((String) c.get("recipient_name")).isBlank()) secondary.add(LoyaltyCardService.field("to", "إلى", c.get("recipient_name"), null));
        if (!((String) c.get("message")).isBlank()) back.add(LoyaltyCardService.field("msg", "الرسالة", c.get("message"), null));
        if (c.get("expires_at") != null) back.add(LoyaltyCardService.field("exp", "صالح حتى", ((Timestamp) c.get("expires_at")).toLocalDateTime().toLocalDate().toString(), null));
        back.add(LoyaltyCardService.link("site", "استخدمه أونلاين", cards.shopBase(t) + "/gift-cards/card?s=" + serial + "&t=" + token));
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("primaryFields", primary);
        body.put("secondaryFields", secondary);
        body.put("backFields", back);
        p.put("storeCard", body);
        return ApplePass.build(cards.passFiles(p, s), apple);
    }

    static String money(long minor) { return BigDecimal.valueOf(minor, 2).stripTrailingZeros().toPlainString(); }

    String classId(UUID t) { return cards.classId(t).replace(".shop_", ".gift_"); }
    String objectId(UUID serial) { return cards.objectId(serial).replace(".card_", ".gift_"); }

    Map<String, Object> googleClass(UUID t, Map<String, Object> s) {
        Map<String, Object> c = new LinkedHashMap<>();
        c.put("id", classId(t));
        c.put("issuerName", s.get("shop_name"));
        c.put("merchantName", s.get("shop_name"));
        c.put("programLogo", Map.of("sourceUri", Map.of("uri", cards.logoUrl(t))));
        c.put("hexBackgroundColor", cards.color(s));
        c.put("reviewStatus", "UNDER_REVIEW");
        c.put("countryCode", "EG");
        var locs = cards.googleLocations(t, s);
        if (!locs.isEmpty()) c.put("merchantLocations", locs);
        return c;
    }

    Map<String, Object> googleObject(Map<String, Object> c, Map<String, Object> s) {
        UUID serial = (UUID) c.get("serial");
        Map<String, Object> o = new LinkedHashMap<>();
        o.put("id", objectId(serial));
        o.put("classId", classId((UUID) c.get("tenant_id")));
        o.put("state", "ACTIVE".equals(c.get("status")) ? "ACTIVE" : "INACTIVE");
        o.put("cardNumber", c.get("code"));
        o.put("balance", Map.of("micros", ((Number) c.get("balance_minor")).longValue() * 10_000L, "currencyCode", c.get("currency")));
        o.put("barcode", Map.of("type", "QR_CODE", "value", serial.toString(), "alternateText", c.get("code")));
        if (!((String) c.get("message")).isBlank()) o.put("textModulesData", List.of(Map.of("id", "msg", "header", "الرسالة", "body", c.get("message"))));
        return o;
    }
}
