package com.platform.commerce.loyaltycard;

import com.platform.audit.AuditService;
import com.platform.billing.WalletService;
import com.platform.commerce.LoyaltyService;
import com.platform.core.auth.PhoneOtpService;
import com.platform.files.FileService;
import com.platform.open.OpenUrls;
import com.platform.shared.BusinessException;
import com.platform.shared.PhoneNormalizer;
import com.platform.shared.PlatformProperties;
import com.platform.shared.Rows;
import java.math.BigDecimal;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * The shop's loyalty card: customers join by scanning the shop's QR (phone + one WhatsApp code from the platform number), get a card on the web, in Google Wallet
 * (the platform's free issuer account) and in Apple Wallet (with the shop's OWN Apple developer certificate). Staff scan the card to add stamps / points; the shop
 * sends notifications to all its members or a group of them (paid per card reached), and automatic ones: birthday gifts, win-back offers and Google review
 * requests. Members invite friends with their own link. Every change to a member's balance refreshes their wallet cards (free).
 */
@Service
public class LoyaltyCardService {
    private static final Logger log = LoggerFactory.getLogger(LoyaltyCardService.class);
    private static final SecureRandom RANDOM = new SecureRandom();
    static final Set<String> TYPES = Set.of("POINTS", "STAMPS", "CASHBACK");
    static final int MAX_LOCATIONS = 10;   // Apple and Google both use at most 10 places a card
    /** The groups of members a notification can go to (plus TAG:<customer tag>). */
    public static final List<String> TARGETS = List.of("ALL", "INACTIVE_30", "INACTIVE_60", "INACTIVE_90", "ACTIVE_30", "NEW_30", "NEVER_BOUGHT", "REWARD_READY", "VIP", "BIRTHDAY_MONTH");

    private final JdbcClient jdbc;
    private final LoyaltyService loyalty;
    private final PhoneOtpService otp;
    private final WalletConfig wallets;
    private final AppleKeys appleKeys;
    private final ApnsClient apns;
    private final GoogleWalletClient google;
    private final WalletService wallet;
    private final FileService files;
    private final OpenUrls urls;
    private final PlatformProperties props;
    private final com.platform.notifications.WebPushChannel webPush;
    private final AuditService audit;
    private final String scheme;
    private final String port;
    private final ExecutorService background = Executors.newFixedThreadPool(4, r -> { Thread th = new Thread(r, "loyalty-cards"); th.setDaemon(true); return th; });
    private final org.springframework.transaction.support.TransactionTemplate tx;

    public LoyaltyCardService(JdbcClient jdbc, LoyaltyService loyalty, PhoneOtpService otp, WalletConfig wallets, AppleKeys appleKeys, ApnsClient apns, GoogleWalletClient google, WalletService wallet,
                              FileService files, OpenUrls urls, PlatformProperties props, com.platform.notifications.WebPushChannel webPush, AuditService audit, org.springframework.transaction.PlatformTransactionManager txm,
                              @Value("${app.platform.public-scheme:https}") String scheme, @Value("${app.platform.public-port:}") String port) {
        this.jdbc = jdbc;
        this.loyalty = loyalty;
        this.otp = otp;
        this.wallets = wallets;
        this.appleKeys = appleKeys;
        this.apns = apns;
        this.google = google;
        this.wallet = wallet;
        this.files = files;
        this.urls = urls;
        this.props = props;
        this.webPush = webPush;
        this.audit = audit;
        this.tx = new org.springframework.transaction.support.TransactionTemplate(txm);
        this.scheme = scheme;
        this.port = port == null || port.isBlank() ? "" : ":" + port.trim();
    }

    // ---- the shop's program ---------------------------------------------------------------------------------------

    Map<String, Object> settingsRow(UUID t) {
        return jdbc.sql("""
                SELECT coalesce(s.enabled, false) AS enabled, coalesce(s.earn_percent, 5) AS earn_percent, coalesce(s.min_redeem, 20) AS min_redeem,
                       coalesce(s.card_type, 'POINTS') AS card_type, coalesce(s.stamps_needed, 10) AS stamps_needed, coalesce(s.reward_text, '') AS reward_text,
                       coalesce(s.card_title, '') AS card_title, coalesce(s.card_color, '') AS card_color, coalesce(s.text_color, '#FFFFFF') AS text_color,
                       coalesce(s.welcome_points, 0) AS welcome_points, coalesce(s.terms, '') AS terms, coalesce(s.nearby_text, '') AS nearby_text, coalesce(s.join_open, true) AS join_open,
                       coalesce(s.referral_reward, 0) AS referral_reward, coalesce(s.birthday_reward, 0) AS birthday_reward, coalesce(s.birthday_text, '') AS birthday_text,
                       coalesce(s.review_url, '') AS review_url, coalesce(s.review_ask, false) AS review_ask, coalesce(s.review_text, '') AS review_text,
                       coalesce(s.winback_days, 0) AS winback_days, coalesce(s.winback_reward, 0) AS winback_reward, coalesce(s.winback_text, '') AS winback_text,
                       coalesce(s.gift_online, false) AS gift_online, coalesce(s.gift_amounts, '200,500,1000') AS gift_amounts, coalesce(s.gift_pay_note, '') AS gift_pay_note,
                       coalesce(p.store_name, t.name) AS shop_name, coalesce(b.primary_color, '#0F766E') AS brand_color, coalesce(b.logo_file_id, t.logo_file_id) AS logo_file_id,
                       p.support_phone, p.address_text, t.slug, t.default_currency AS currency, t.tenant_type, coalesce(t.timezone, 'Africa/Cairo') AS timezone
                FROM core.tenants t
                LEFT JOIN commerce.loyalty_settings s ON s.tenant_id = t.id
                LEFT JOIN commerce.store_profiles p ON p.tenant_id = t.id
                LEFT JOIN core.branding b ON b.tenant_id = t.id
                WHERE t.id = :t
                """).param("t", t).query().listOfRows().stream().findFirst().orElseThrow(() -> BusinessException.notFound("TENANT_NOT_FOUND", "No such shop"));
    }

    String color(Map<String, Object> s) {
        String c = (String) s.get("card_color");
        if (c != null && c.matches("#[0-9a-fA-F]{6}")) return c;
        String b = (String) s.get("brand_color");
        return b != null && b.matches("#[0-9a-fA-F]{6}.*") ? b.substring(0, 7) : "#0F766E";
    }

    String title(Map<String, Object> s) {
        String t = (String) s.get("card_title");
        return t == null || t.isBlank() ? (String) s.get("shop_name") : t;
    }

    /** Where the platform answers (wallet web service, card pictures): its root host, never a shop's own domain, so cards keep working if a shop changes domain. */
    String platformBase() { return scheme + "://" + props.rootDomain() + port; }

    String shopBase(UUID t) { return urls.baseUrl(urls.hosts(List.of(t)).get(t)); }

    boolean appleReady(UUID t) { return appleKeys.ready(t); }
    boolean googleReady() { return wallets.googleReady(); }

    /** What the join page shows. */
    public Map<String, Object> program(UUID t) {
        var s = settingsRow(t);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("enabled", s.get("enabled"));
        m.put("joinOpen", s.get("join_open"));
        m.put("type", s.get("card_type"));
        m.put("title", title(s));
        m.put("shopName", s.get("shop_name"));
        m.put("color", color(s));
        m.put("textColor", s.get("text_color"));
        m.put("logoUrl", logoUrl(t));
        m.put("stampsNeeded", s.get("stamps_needed"));
        m.put("rewardText", s.get("reward_text"));
        m.put("earnPercent", s.get("earn_percent"));
        m.put("minRedeem", s.get("min_redeem"));
        m.put("welcomePoints", s.get("welcome_points"));
        m.put("referralReward", s.get("referral_reward"));
        m.put("birthdayReward", s.get("birthday_reward"));
        m.put("terms", s.get("terms"));
        m.put("currency", s.get("currency"));
        m.put("apple", appleReady(t));
        m.put("google", googleReady());
        m.put("codeRequired", otp.available());
        m.put("giftOnline", s.get("gift_online"));
        return m;
    }

    /** The owner's screen: the program, the automations, the branches that can trigger the nearby line, Apple keys and a few numbers. */
    public Map<String, Object> adminCard(UUID t) {
        Map<String, Object> m = new LinkedHashMap<>(program(t));
        var s = settingsRow(t);
        m.put("cardColor", s.get("card_color"));
        m.put("cardTitle", s.get("card_title"));
        m.put("nearbyText", s.get("nearby_text"));
        m.put("birthdayText", s.get("birthday_text"));
        m.put("reviewUrl", s.get("review_url"));
        m.put("reviewAsk", s.get("review_ask"));
        m.put("reviewText", s.get("review_text"));
        m.put("winbackDays", s.get("winback_days"));
        m.put("winbackReward", s.get("winback_reward"));
        m.put("winbackText", s.get("winback_text"));
        m.put("giftAmounts", s.get("gift_amounts"));
        m.put("giftPayNote", s.get("gift_pay_note"));
        m.put("joinUrl", shopBase(t) + "/loyalty");
        m.put("appleKeys", appleKeys.status(t));
        m.put("branches", Rows.camel(jdbc.sql("SELECT id, name, latitude, longitude, nearby_text FROM commerce.branches WHERE tenant_id = :t AND is_active ORDER BY name").param("t", t).query().listOfRows()));
        m.put("members", jdbc.sql("SELECT count(*) FROM commerce.loyalty_accounts WHERE tenant_id = :t AND serial IS NOT NULL").param("t", t).query(Long.class).single());
        m.put("appleCards", jdbc.sql("SELECT count(DISTINCT d.serial) FROM commerce.wallet_pass_devices d JOIN commerce.loyalty_accounts a ON a.serial = d.serial WHERE a.tenant_id = :t").param("t", t).query(Long.class).single());
        m.put("marketingOk", jdbc.sql("SELECT count(*) FROM commerce.loyalty_accounts WHERE tenant_id = :t AND serial IS NOT NULL AND marketing_ok_at IS NOT NULL").param("t", t).query(Long.class).single());
        m.put("referrals", jdbc.sql("SELECT count(*) FROM commerce.loyalty_accounts WHERE tenant_id = :t AND referred_by IS NOT NULL").param("t", t).query(Long.class).single());
        m.put("pushPriceMinor", wallets.pushPriceMinor());
        m.put("balanceMinor", wallet.balance(t));
        m.put("tags", jdbc.sql("SELECT DISTINCT tag FROM commerce.customer_tags WHERE tenant_id = :t ORDER BY tag LIMIT 100").param("t", t).query(String.class).list());
        return m;
    }

    public record BranchText(UUID id, String nearbyText) {}
    public record CardReq(Boolean enabled, String type, Integer earnPercent, Integer minRedeem, Integer stampsNeeded, String rewardText, String cardTitle, String cardColor,
                          String textColor, Integer welcomePoints, String terms, String nearbyText, Boolean joinOpen, List<BranchText> branches,
                          Integer referralReward, Integer birthdayReward, String birthdayText, String reviewUrl, Boolean reviewAsk, String reviewText,
                          Integer winbackDays, Integer winbackReward, String winbackText, Boolean giftOnline, String giftAmounts, String giftPayNote) {}

    private static int num(Integer v, Object cur) { return v != null ? v : ((Number) cur).intValue(); }

    @Transactional
    public Map<String, Object> saveCard(UUID t, UUID actor, CardReq r) {
        var cur = settingsRow(t);
        String type = r.type() == null ? (String) cur.get("card_type") : r.type().toUpperCase();
        if (!TYPES.contains(type)) throw BusinessException.badRequest("VALIDATION_ERROR", "Choose points, stamps or cashback");
        int earn = num(r.earnPercent(), cur.get("earn_percent"));
        int minRedeem = num(r.minRedeem(), cur.get("min_redeem"));
        int stamps = num(r.stampsNeeded(), cur.get("stamps_needed"));
        int welcome = num(r.welcomePoints(), cur.get("welcome_points"));
        int referral = num(r.referralReward(), cur.get("referral_reward"));
        int birthday = num(r.birthdayReward(), cur.get("birthday_reward"));
        int winDays = num(r.winbackDays(), cur.get("winback_days"));
        int winReward = num(r.winbackReward(), cur.get("winback_reward"));
        if (earn < 1 || earn > 50) throw BusinessException.badRequest("VALIDATION_ERROR", "The percentage must be between 1 and 50");
        if (minRedeem < 1 || minRedeem > 100000) throw BusinessException.badRequest("VALIDATION_ERROR", "Minimum to redeem is not valid");
        if (stamps < 2 || stamps > 30) throw BusinessException.badRequest("VALIDATION_ERROR", "A stamp card needs between 2 and 30 stamps");
        if (welcome < 0 || welcome > 10000) throw BusinessException.badRequest("VALIDATION_ERROR", "Welcome points are not valid");
        if (referral < 0 || referral > 1000 || birthday < 0 || birthday > 1000 || winReward < 0 || winReward > 1000) throw BusinessException.badRequest("VALIDATION_ERROR", "A gift must be between 0 and 1000");
        if (winDays != 0 && (winDays < 14 || winDays > 180)) throw BusinessException.badRequest("VALIDATION_ERROR", "Win-back days must be between 14 and 180");
        String cardColor = pick(r.cardColor(), (String) cur.get("card_color"));
        String textColor = pick(r.textColor(), (String) cur.get("text_color"));
        if (!cardColor.isEmpty() && !cardColor.matches("#[0-9a-fA-F]{6}")) throw BusinessException.badRequest("VALIDATION_ERROR", "The card colour is not valid");
        if (!textColor.matches("#[0-9a-fA-F]{6}")) throw BusinessException.badRequest("VALIDATION_ERROR", "The text colour is not valid");
        String reward = limit(pick(r.rewardText(), (String) cur.get("reward_text")), 120);
        if ("STAMPS".equals(type) && reward.isBlank()) throw BusinessException.badRequest("VALIDATION_ERROR", "Write what a full stamp card gives (for example: a free drink)");
        String reviewUrl = limit(pick(r.reviewUrl(), (String) cur.get("review_url")), 500);
        if (!reviewUrl.isEmpty() && !reviewUrl.matches("https://\\S+")) throw BusinessException.badRequest("VALIDATION_ERROR", "The review link must start with https://");
        boolean reviewAsk = r.reviewAsk() != null ? r.reviewAsk() : (Boolean) cur.get("review_ask");
        if (reviewAsk && reviewUrl.isEmpty()) throw BusinessException.badRequest("VALIDATION_ERROR", "Add your Google review link first");
        String amounts = pick(r.giftAmounts(), (String) cur.get("gift_amounts"));
        if (!amounts.matches("\\d{1,6}(,\\d{1,6}){0,5}")) throw BusinessException.badRequest("VALIDATION_ERROR", "Gift card amounts: numbers separated by commas, for example 200,500,1000");
        jdbc.sql("""
                INSERT INTO commerce.loyalty_settings (tenant_id, enabled, earn_percent, min_redeem, card_type, stamps_needed, reward_text, card_title, card_color, text_color, welcome_points, terms, nearby_text, join_open,
                    referral_reward, birthday_reward, birthday_text, review_url, review_ask, review_text, winback_days, winback_reward, winback_text, gift_online, gift_amounts, gift_pay_note)
                VALUES (:t, :en, :ep, :mr, :ty, :sn, :rw, :ti, :cc, :tc, :wp, :te, :nb, :jo, :rr, :br, :bt, :ru, :ra, :rt, :wd, :wr, :wt, :go, :ga, :gp)
                ON CONFLICT (tenant_id) DO UPDATE SET enabled = :en, earn_percent = :ep, min_redeem = :mr, card_type = :ty, stamps_needed = :sn, reward_text = :rw, card_title = :ti,
                    card_color = :cc, text_color = :tc, welcome_points = :wp, terms = :te, nearby_text = :nb, join_open = :jo, referral_reward = :rr, birthday_reward = :br, birthday_text = :bt,
                    review_url = :ru, review_ask = :ra, review_text = :rt, winback_days = :wd, winback_reward = :wr, winback_text = :wt, gift_online = :go, gift_amounts = :ga, gift_pay_note = :gp, updated_at = now()
                """).param("t", t).param("en", r.enabled() != null ? r.enabled() : (Boolean) cur.get("enabled")).param("ep", earn).param("mr", minRedeem).param("ty", type).param("sn", stamps)
                .param("rw", reward).param("ti", limit(pick(r.cardTitle(), (String) cur.get("card_title")), 60)).param("cc", cardColor).param("tc", textColor).param("wp", welcome)
                .param("te", limit(pick(r.terms(), (String) cur.get("terms")), 600)).param("nb", limit(pick(r.nearbyText(), (String) cur.get("nearby_text")), 90))
                .param("jo", r.joinOpen() != null ? r.joinOpen() : (Boolean) cur.get("join_open"))
                .param("rr", referral).param("br", birthday).param("bt", limit(pick(r.birthdayText(), (String) cur.get("birthday_text")), 200))
                .param("ru", reviewUrl).param("ra", reviewAsk).param("rt", limit(pick(r.reviewText(), (String) cur.get("review_text")), 200))
                .param("wd", winDays).param("wr", winReward).param("wt", limit(pick(r.winbackText(), (String) cur.get("winback_text")), 200))
                .param("go", r.giftOnline() != null ? r.giftOnline() : (Boolean) cur.get("gift_online")).param("ga", amounts).param("gp", limit(pick(r.giftPayNote(), (String) cur.get("gift_pay_note")), 300)).update();
        if (r.branches() != null) for (var b : r.branches())
            jdbc.sql("UPDATE commerce.branches SET nearby_text = :n WHERE id = :i AND tenant_id = :t").param("n", limit(b.nearbyText() == null ? "" : b.nearbyText().trim(), 90)).param("i", b.id()).param("t", t).update();
        audit.record(actor, t, "SETTINGS_CHANGED", "loyalty_card", null, null);
        background.submit(() -> refreshAll(t));   // the new design / rules reach every card already in a wallet
        return adminCard(t);
    }

    static String pick(String v, String cur) { return v == null ? (cur == null ? "" : cur) : v.trim(); }
    static String limit(String v, int n) { return v.length() > n ? v.substring(0, n) : v; }

    // ---- joining ----------------------------------------------------------------------------------------------------

    static String phone(String raw) {
        if (raw == null || raw.isBlank()) throw BusinessException.badRequest("VALIDATION_ERROR", "Enter your mobile number");
        return PhoneNormalizer.normalize(raw.replace(" ", ""));
    }

    private Map<String, Object> requireOpen(UUID t) {
        var s = settingsRow(t);
        if (!Boolean.TRUE.equals(s.get("enabled"))) throw BusinessException.badRequest("LOYALTY_OFF", "This shop has no loyalty card");
        if (!Boolean.TRUE.equals(s.get("join_open"))) throw BusinessException.badRequest("JOIN_CLOSED", "The loyalty card is not taking new members right now");
        return s;
    }

    /** Sends the joining code from the platform's WhatsApp number. When that number is not linked the card is given without a code. */
    public Map<String, Object> sendJoinCode(UUID t, String rawPhone, String ip) {
        requireOpen(t);
        String p = phone(rawPhone);
        if (!otp.available()) return Map.of("codeSent", false);
        otp.request(p, "LOYALTY", Map.of("tenant", t.toString()), ip);
        return Map.of("codeSent", true);
    }

    /** What a new member tells us besides the phone: their name, the friend who invited them (a card number), their birthday (for the birthday gift). */
    public record Profile(String name, String ref, Integer birthMonth, Integer birthDay) {
        public Profile { if (birthMonth != null && (birthMonth < 1 || birthMonth > 12) || birthDay != null && (birthDay < 1 || birthDay > 31)) throw BusinessException.badRequest("VALIDATION_ERROR", "The birthday is not valid"); }
        public static Profile named(String name) { return new Profile(name, null, null, null); }
    }

    /** Checks the WhatsApp code (when the platform number is linked) and returns the verified phone. */
    String verifiedPhone(UUID t, String rawPhone, String code) {
        String p = phone(rawPhone);
        if (otp.available()) {
            if (code == null || code.isBlank()) throw BusinessException.badRequest("CODE_REQUIRED", "Enter the code we sent you on WhatsApp");
            var payload = otp.verify(p, "LOYALTY", code.trim());
            if (payload == null || !t.toString().equals(payload.get("tenant"))) throw BusinessException.badRequest("INVALID_CODE", "The code is not right");
        }
        return p;
    }

    /** Joins (or finds again) the member and hands back their card with its secret, which the web page keeps to reopen it. */
    public Map<String, Object> join(UUID t, Profile profile, String rawPhone, String code, boolean marketing) {
        requireOpen(t);
        return issue(t, verifiedPhone(t, rawPhone, code), profile, marketing);
    }

    public Map<String, Object> join(UUID t, String name, String rawPhone, String code, boolean marketing) { return join(t, Profile.named(name), rawPhone, code, marketing); }

    /** A signed-in customer whose phone is verified takes the card from their account, no code needed. */
    public Map<String, Object> joinVerified(UUID t, UUID clientAccountId, boolean marketing) {
        requireOpen(t);
        var r = jdbc.sql("SELECT phone, coalesce(name, '') AS name, phone_verified_at FROM commerce.client_accounts WHERE id = :u").param("u", clientAccountId).query().listOfRows().stream().findFirst()
                .orElseThrow(() -> BusinessException.badRequest("PHONE_REQUIRED", "Add your mobile number to your account first"));
        if (r.get("phone") == null || r.get("phone_verified_at") == null) throw BusinessException.badRequest("PHONE_REQUIRED", "Add and confirm your mobile number first");
        return issue(t, phone((String) r.get("phone")), Profile.named((String) r.get("name")), marketing);
    }

    Map<String, Object> issue(UUID t, String p, Profile profile, boolean marketing) {
        String cleanName = profile.name() == null ? "" : limit(profile.name().trim(), 120);
        UUID referrer = referrer(t, profile.ref());
        return tx.execute(st -> {
            boolean fresh = jdbc.sql("SELECT joined_at IS NULL FROM commerce.loyalty_accounts WHERE tenant_id = :t AND phone = :p FOR UPDATE").param("t", t).param("p", p).query(Boolean.class).optional().orElse(true);
            jdbc.sql("""
                    INSERT INTO commerce.loyalty_accounts (tenant_id, phone, name, serial, auth_token, joined_at, marketing_ok_at, birth_month, birth_day) VALUES (:t, :p, :n, :s, :a, now(), CASE WHEN :m THEN now() END, :bm, :bd)
                    ON CONFLICT (tenant_id, phone) DO UPDATE SET
                        name = CASE WHEN :n <> '' THEN :n ELSE commerce.loyalty_accounts.name END,
                        serial = coalesce(commerce.loyalty_accounts.serial, :s), auth_token = coalesce(commerce.loyalty_accounts.auth_token, :a),
                        joined_at = coalesce(commerce.loyalty_accounts.joined_at, now()),
                        birth_month = coalesce(:bm, commerce.loyalty_accounts.birth_month), birth_day = coalesce(:bd, commerce.loyalty_accounts.birth_day),
                        marketing_ok_at = CASE WHEN :m THEN coalesce(commerce.loyalty_accounts.marketing_ok_at, now()) ELSE NULL END, updated_at = now()
                    """).param("t", t).param("p", p).param("n", cleanName).param("s", UUID.randomUUID()).param("a", newToken()).param("m", marketing)
                    .param("bm", profile.birthMonth()).param("bd", profile.birthDay()).update();
            if (fresh) {
                int welcome = ((Number) settingsRow(t).get("welcome_points")).intValue();
                if (welcome > 0 && !"STAMPS".equals(loyalty.cardType(t))) {
                    jdbc.sql("UPDATE commerce.loyalty_accounts SET points = points + :w, lifetime_points = lifetime_points + :w WHERE tenant_id = :t AND phone = :p").param("w", welcome).param("t", t).param("p", p).update();
                    jdbc.sql("INSERT INTO commerce.loyalty_ledger (tenant_id, phone, delta, reason) VALUES (:t, :p, :d, 'WELCOME')").param("t", t).param("p", p).param("d", welcome).update();
                }
                // only someone new can be "invited", and never by their own card
                if (referrer != null) jdbc.sql("UPDATE commerce.loyalty_accounts SET referred_by = :r WHERE tenant_id = :t AND phone = :p AND serial <> :r").param("r", referrer).param("t", t).param("p", p).update();
            }
            var acc = jdbc.sql("SELECT serial, auth_token FROM commerce.loyalty_accounts WHERE tenant_id = :t AND phone = :p").param("t", t).param("p", p).query().listOfRows().get(0);
            return card((UUID) acc.get("serial"), (String) acc.get("auth_token"));
        });
    }

    /** The member behind an invite code (the first 8 characters of their card number, as printed on the card). */
    private UUID referrer(UUID t, String ref) {
        if (ref == null || !ref.trim().matches("[0-9A-Fa-f]{8}")) return null;
        var found = jdbc.sql("SELECT serial FROM commerce.loyalty_accounts WHERE tenant_id = :t AND serial IS NOT NULL AND CAST(serial AS text) LIKE :r LIMIT 2")
                .param("t", t).param("r", ref.trim().toLowerCase() + "%").query(UUID.class).list();
        return found.size() == 1 ? found.get(0) : null;
    }

    static String newToken() {
        byte[] b = new byte[24];
        RANDOM.nextBytes(b);
        return HexFormat.of().formatHex(b);
    }

    // ---- the card -------------------------------------------------------------------------------------------------

    private Map<String, Object> account(UUID serial) {
        return jdbc.sql("""
                SELECT a.tenant_id, a.phone, a.name, a.points, a.lifetime_points, a.stamps, a.rewards_earned, a.serial, a.auth_token, a.joined_at, a.marketing_ok_at, a.message_text, a.pass_updated_at,
                       a.birth_month, a.birth_day
                FROM commerce.loyalty_accounts a WHERE a.serial = :s
                """).param("s", serial).query().listOfRows().stream().findFirst().orElseThrow(() -> BusinessException.notFound("CARD_NOT_FOUND", "This card does not exist"));
    }

    static boolean sameToken(String given, String stored) {
        return given != null && stored != null && java.security.MessageDigest.isEqual(given.getBytes(), stored.getBytes());
    }

    private Map<String, Object> authorized(UUID serial, String token) {
        var a = account(serial);
        if (!sameToken(token, (String) a.get("auth_token"))) throw BusinessException.notFound("CARD_NOT_FOUND", "This card does not exist");
        return a;
    }

    /** The member's card, as the web page shows it (with the wallet links and their invite link). */
    public Map<String, Object> card(UUID serial, String token) {
        var a = authorized(serial, token);
        UUID t = (UUID) a.get("tenant_id");
        var s = settingsRow(t);
        Map<String, Object> m = view(a, s);
        m.put("token", token);
        String base = shopBase(t);
        m.put("cardUrl", base + "/loyalty/card?s=" + serial + "&t=" + token);
        m.put("inviteUrl", base + "/loyalty?ref=" + shortSerial(serial));
        m.put("referralReward", s.get("referral_reward"));
        m.put("friendsInvited", jdbc.sql("SELECT count(*) FROM commerce.loyalty_accounts WHERE tenant_id = :t AND referred_by = :s").param("t", t).param("s", serial).query(Long.class).single());
        m.put("appleUrl", appleReady(t) ? platformBase() + "/api/v1/wallet/cards/" + serial + "/apple?t=" + token : null);
        m.put("googleUrl", googleReady() ? google.saveUrl(googleClass(t, s), googleObject(a, s), List.of(base, platformBase())) : null);
        m.put("hasBirthday", a.get("birth_month") != null);
        return m;
    }

    private Map<String, Object> view(Map<String, Object> a, Map<String, Object> s) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("serial", a.get("serial"));
        m.put("shopName", s.get("shop_name"));
        m.put("title", title(s));
        m.put("type", s.get("card_type"));
        m.put("name", a.get("name"));
        m.put("phone", mask((String) a.get("phone")));
        m.put("points", a.get("points"));
        m.put("stamps", a.get("stamps"));
        m.put("stampsNeeded", s.get("stamps_needed"));
        m.put("rewardText", s.get("reward_text"));
        m.put("rewardReady", ((Number) a.get("stamps")).intValue() >= ((Number) s.get("stamps_needed")).intValue());
        m.put("rewardsEarned", a.get("rewards_earned"));
        m.put("currency", s.get("currency"));
        m.put("color", color(s));
        m.put("textColor", s.get("text_color"));
        m.put("logoUrl", logoUrl((UUID) a.get("tenant_id")));
        m.put("message", a.get("message_text"));
        m.put("terms", s.get("terms"));
        m.put("reviewUrl", ((String) s.get("review_url")).isBlank() ? null : s.get("review_url"));
        m.put("marketing", a.get("marketing_ok_at") != null);
        return m;
    }

    static String mask(String phone) { return phone == null || phone.length() < 6 ? phone : phone.substring(0, 4) + "•••" + phone.substring(phone.length() - 3); }

    /** The member changes their notification choice from the web card. */
    @Transactional
    public Map<String, Object> setMarketing(UUID serial, String token, boolean ok) {
        authorized(serial, token);
        jdbc.sql("UPDATE commerce.loyalty_accounts SET marketing_ok_at = CASE WHEN :m THEN coalesce(marketing_ok_at, now()) ELSE NULL END WHERE serial = :s").param("m", ok).param("s", serial).update();
        return card(serial, token);
    }

    /** The member adds their birthday from the web card (once: it cannot be moved to collect more gifts). */
    @Transactional
    public Map<String, Object> setBirthday(UUID serial, String token, int month, int day) {
        new Profile(null, null, month, day);
        authorized(serial, token);
        if (jdbc.sql("UPDATE commerce.loyalty_accounts SET birth_month = :m, birth_day = :d WHERE serial = :s AND birth_month IS NULL").param("m", month).param("d", day).param("s", serial).update() == 0)
            throw BusinessException.badRequest("BIRTHDAY_SET", "Your birthday is already on the card");
        return card(serial, token);
    }

    // ---- staff: scanning --------------------------------------------------------------------------------------------

    /** The card behind a scanned QR (the serial) or a typed phone number. */
    public Map<String, Object> lookup(UUID t, String code) {
        var a = find(t, code);
        Map<String, Object> m = view(a, settingsRow(t));
        m.put("history", Rows.camel(jdbc.sql("SELECT delta, reason, created_at FROM commerce.loyalty_ledger WHERE tenant_id = :t AND phone = :p ORDER BY id DESC LIMIT 10").param("t", t).param("p", a.get("phone")).query().listOfRows()));
        return m;
    }

    /** The serial inside a scanned QR or a pasted card link (or the text itself). */
    static String serialText(String code) {
        String c = code.trim();
        int i = c.lastIndexOf('/');   // a pasted card link: .../loyalty/card?s=<serial>
        if (c.contains("s=")) c = c.replaceAll(".*[?&]s=([0-9a-fA-F-]{36}).*", "$1"); else if (i >= 0) c = c.substring(i + 1);
        return c;
    }

    private Map<String, Object> find(UUID t, String code) {
        if (code == null || code.isBlank()) throw BusinessException.badRequest("VALIDATION_ERROR", "Scan the card or type the phone number");
        String c = serialText(code);
        Map<String, Object> a = null;
        try {
            UUID serial = UUID.fromString(c);
            a = jdbc.sql("SELECT * FROM commerce.loyalty_accounts WHERE serial = :s AND tenant_id = :t").param("s", serial).param("t", t).query().listOfRows().stream().findFirst().orElse(null);
        } catch (IllegalArgumentException notSerial) {
            String p = PhoneNormalizer.tryNormalize(c);
            if (p != null) a = jdbc.sql("SELECT * FROM commerce.loyalty_accounts WHERE phone = :p AND tenant_id = :t AND serial IS NOT NULL").param("p", p).param("t", t).query().listOfRows().stream().findFirst().orElse(null);
        }
        if (a == null) throw BusinessException.notFound("CARD_NOT_FOUND", "No card of this shop matches");
        return a;
    }

    public record ScanReq(String code, String action, BigDecimal amount, Integer count, Integer points) {}

    /**
     * STAMP adds stamps (1 by default), REWARD gives the reward of a full stamp card, EARN adds points / cashback for a purchase amount (the shop's percentage),
     * REDEEM spends points / cashback at the counter.
     */
    @Transactional
    public Map<String, Object> scan(UUID t, UUID actor, ScanReq r) {
        var s = settingsRow(t);
        if (!Boolean.TRUE.equals(s.get("enabled"))) throw BusinessException.badRequest("LOYALTY_OFF", "Switch the loyalty card on first");
        var a = find(t, r.code());
        String p = (String) a.get("phone");
        String action = r.action() == null ? "" : r.action().toUpperCase();
        switch (action) {
            case "STAMP" -> {
                int n = r.count() == null ? 1 : r.count();
                if (n < 1 || n > 10) throw BusinessException.badRequest("VALIDATION_ERROR", "Add between 1 and 10 stamps");
                jdbc.sql("UPDATE commerce.loyalty_accounts SET stamps = stamps + :n, updated_at = now() WHERE tenant_id = :t AND phone = :p").param("n", n).param("t", t).param("p", p).update();
                ledger(t, p, n, "STAMP", actor);
                loyalty.referralCheck(t, p);
            }
            case "REWARD" -> {
                int need = ((Number) s.get("stamps_needed")).intValue();
                if (jdbc.sql("UPDATE commerce.loyalty_accounts SET stamps = stamps - :n, rewards_earned = rewards_earned + 1, updated_at = now() WHERE tenant_id = :t AND phone = :p AND stamps >= :n")
                        .param("n", need).param("t", t).param("p", p).update() == 0) throw BusinessException.badRequest("NOT_ENOUGH_STAMPS", "The card is not full yet");
                ledger(t, p, -need, "REWARD", actor);
            }
            case "EARN" -> {
                if (r.amount() == null || r.amount().signum() <= 0 || r.amount().compareTo(BigDecimal.valueOf(1_000_000)) > 0) throw BusinessException.badRequest("VALIDATION_ERROR", "Enter the purchase amount");
                int pts = r.amount().multiply(BigDecimal.valueOf(((Number) s.get("earn_percent")).intValue())).divide(BigDecimal.valueOf(100), 0, java.math.RoundingMode.DOWN).intValue();
                if (pts <= 0) throw BusinessException.badRequest("TOO_SMALL", "This amount gives no points");
                jdbc.sql("UPDATE commerce.loyalty_accounts SET points = points + :d, lifetime_points = lifetime_points + :d, updated_at = now() WHERE tenant_id = :t AND phone = :p").param("d", pts).param("t", t).param("p", p).update();
                ledger(t, p, pts, "SCAN", actor);
                loyalty.referralCheck(t, p);
            }
            case "REDEEM" -> {
                int pts = r.points() == null ? 0 : r.points();
                if (pts < ((Number) s.get("min_redeem")).intValue()) throw BusinessException.badRequest("BELOW_MINIMUM", "The minimum to redeem is " + s.get("min_redeem"));
                if (jdbc.sql("UPDATE commerce.loyalty_accounts SET points = points - :d, updated_at = now() WHERE tenant_id = :t AND phone = :p AND points >= :d").param("d", pts).param("t", t).param("p", p).update() == 0)
                    throw BusinessException.badRequest("NOT_ENOUGH_POINTS", "The card does not have that many");
                ledger(t, p, -pts, "REDEEM", actor);
            }
            default -> throw BusinessException.badRequest("VALIDATION_ERROR", "Unknown action");
        }
        loyalty.changed(t, p);
        return lookup(t, a.get("serial").toString());
    }

    private void ledger(UUID t, String p, int delta, String reason, UUID actor) {
        jdbc.sql("INSERT INTO commerce.loyalty_ledger (tenant_id, phone, delta, reason, by_user) VALUES (:t, :p, :d, :r, :u)").param("t", t).param("p", p).param("d", delta).param("r", reason).param("u", actor).update();
    }

    public Map<String, Object> members(UUID t, String q, int limit, int offset) {
        String like = q == null || q.isBlank() ? null : "%" + q.trim() + "%";
        var rows = Rows.camel(jdbc.sql("""
                SELECT a.serial, a.name, a.phone, a.points, a.stamps, a.rewards_earned, a.joined_at, a.marketing_ok_at IS NOT NULL AS marketing,
                       EXISTS (SELECT 1 FROM commerce.wallet_pass_devices d WHERE d.serial = a.serial) AS apple,
                       (SELECT count(*) FROM commerce.loyalty_accounts f WHERE f.tenant_id = a.tenant_id AND f.referred_by = a.serial) AS invited
                FROM commerce.loyalty_accounts a
                WHERE a.tenant_id = :t AND a.serial IS NOT NULL AND (CAST(:q AS text) IS NULL OR a.name ILIKE :q OR a.phone LIKE :q)
                ORDER BY a.joined_at DESC LIMIT :l OFFSET :o
                """).param("t", t).param("q", like).param("l", Math.min(Math.max(limit, 1), 200)).param("o", Math.max(offset, 0)).query().listOfRows());
        long total = jdbc.sql("SELECT count(*) FROM commerce.loyalty_accounts WHERE tenant_id = :t AND serial IS NOT NULL").param("t", t).query(Long.class).single();
        return Map.of("items", rows, "total", total);
    }

    // ---- who a notification goes to -------------------------------------------------------------------------------------

    /** The member's last purchase: an order, or stamps / points given at the counter. */
    private static final String LAST_BUY = """
            (SELECT max(x) FROM (
                SELECT max(l.created_at) AS x FROM commerce.loyalty_ledger l WHERE l.tenant_id = a.tenant_id AND l.phone = a.phone AND l.delta > 0 AND l.reason IN ('EARN', 'STAMP', 'SCAN')
                UNION ALL
                SELECT max(o.created_at) FROM commerce.orders o WHERE o.tenant_id = a.tenant_id AND o.customer_phone_snapshot = a.phone AND o.status NOT IN ('CANCELLED', 'PENDING')) z)""";

    private static String condition(String target) {
        return switch (target) {
            case "ALL" -> "TRUE";
            case "INACTIVE_30" -> "coalesce(" + LAST_BUY + ", a.joined_at) < now() - interval '30 days'";
            case "INACTIVE_60" -> "coalesce(" + LAST_BUY + ", a.joined_at) < now() - interval '60 days'";
            case "INACTIVE_90" -> "coalesce(" + LAST_BUY + ", a.joined_at) < now() - interval '90 days'";
            case "ACTIVE_30" -> LAST_BUY + " > now() - interval '30 days'";
            case "NEW_30" -> "a.joined_at > now() - interval '30 days'";
            case "NEVER_BOUGHT" -> LAST_BUY + " IS NULL";
            case "REWARD_READY" -> "((s.card_type = 'STAMPS' AND a.stamps >= s.stamps_needed) OR (s.card_type <> 'STAMPS' AND a.points >= s.min_redeem))";
            case "VIP" -> "(SELECT count(*) FROM commerce.loyalty_ledger l WHERE l.tenant_id = a.tenant_id AND l.phone = a.phone AND l.delta > 0 AND l.reason IN ('EARN', 'STAMP', 'SCAN')) >= 5";
            case "BIRTHDAY_MONTH" -> "a.birth_month = CAST(extract(month FROM now()) AS int)";
            default -> {
                if (target.startsWith("TAG:")) yield """
                        EXISTS (SELECT 1 FROM commerce.customer_tags ct JOIN commerce.customers cu ON cu.id = ct.customer_id
                                WHERE ct.tenant_id = a.tenant_id AND cu.phone = a.phone AND ct.tag = :tag)""";
                throw BusinessException.badRequest("VALIDATION_ERROR", "Unknown group");
            }
        };
    }

    static String target(String raw) {
        String t = raw == null || raw.isBlank() ? "ALL" : raw.trim();
        if (t.regionMatches(true, 0, "TAG:", 0, 4)) {
            String tag = t.substring(4).trim();
            if (tag.isEmpty() || tag.length() > 40) throw BusinessException.badRequest("VALIDATION_ERROR", "Choose a tag");
            return "TAG:" + tag;
        }
        t = t.toUpperCase();
        if (!TARGETS.contains(t)) throw BusinessException.badRequest("VALIDATION_ERROR", "Unknown group");
        return t;
    }

    /** The members of a group who agreed to receive the shop's notifications. */
    private List<Map<String, Object>> audienceRows(UUID t, String target) {
        var q = jdbc.sql("SELECT a.serial, a.phone FROM commerce.loyalty_accounts a JOIN commerce.loyalty_settings s ON s.tenant_id = a.tenant_id"
                + " WHERE a.tenant_id = :t AND a.serial IS NOT NULL AND a.marketing_ok_at IS NOT NULL AND " + condition(target)).param("t", t);
        if (target.startsWith("TAG:")) q = q.param("tag", target.substring(4));
        return q.query().listOfRows();
    }

    /** Before sending: how many members the group has, how many have the card in a wallet, and the most it can cost. */
    public Map<String, Object> audience(UUID t, String rawTarget) {
        String target = target(rawTarget);
        var rows = audienceRows(t, target);
        long inWallet = rows.stream().filter(r -> !devices((UUID) r.get("serial")).isEmpty()).count();
        long onWeb = rows.stream().filter(r -> !webSubs((UUID) r.get("serial")).isEmpty()).count();
        long reachable = googleReady() ? rows.size() : rows.stream().filter(r -> !devices((UUID) r.get("serial")).isEmpty() || !webSubs((UUID) r.get("serial")).isEmpty()).count();   // a Google card may exist without us knowing; we only charge for cards actually reached
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("target", target);
        m.put("members", rows.size());
        m.put("appleCards", inWallet);
        m.put("webCards", onWeb);
        m.put("maxCostMinor", reachable * wallets.pushPriceMinor());
        m.put("pushPriceMinor", wallets.pushPriceMinor());
        m.put("balanceMinor", wallet.balance(t));
        return m;
    }

    // ---- the shop's notifications -------------------------------------------------------------------------------------

    public Map<String, Object> campaign(UUID t, UUID actor, String message) { return campaign(t, actor, message, "ALL"); }

    /**
     * Puts the message on the cards of a group of opted-in members and notifies the phones: Apple through the card update (its message field has a change
     * message), Google with addMessage (at most 3 a card a day; a card over the limit still shows the message, without a notification). The shop's points pay
     * per card notified; cards not reached are refunded. The wallets cost the platform nothing.
     */
    public Map<String, Object> campaign(UUID t, UUID actor, String message, String rawTarget) {
        String text = message == null ? "" : message.trim();
        if (text.length() < 3 || text.length() > 200) throw BusinessException.badRequest("VALIDATION_ERROR", "Write a message of 3 to 200 characters");
        String target = target(rawTarget);
        var s = settingsRow(t);
        if (!Boolean.TRUE.equals(s.get("enabled"))) throw BusinessException.badRequest("LOYALTY_OFF", "Switch the loyalty card on first");
        var members = audienceRows(t, target);
        if (members.isEmpty()) throw BusinessException.badRequest("NO_MEMBERS", "No member of this group has agreed to receive notifications");
        return send(t, actor, s, members, text, "MANUAL", target);
    }

    private Map<String, Object> send(UUID t, UUID actor, Map<String, Object> s, List<Map<String, Object>> members, String text, String kind, String target) {
        long price = wallets.pushPriceMinor();
        long maxCharge = price * members.size();
        UUID id = UUID.randomUUID();
        if (maxCharge > 0 && !wallet.tryDebit(t, maxCharge, "CARD", id.toString(), "Loyalty card notification to " + members.size() + " members"))
            throw new BusinessException(HttpStatus.PAYMENT_REQUIRED, "INSUFFICIENT_POINTS", "Your points balance does not cover this notification (" + maxCharge / 100.0 + " points needed)");
        jdbc.sql("INSERT INTO commerce.wallet_campaigns (id, tenant_id, message, audience, created_by, kind, target) VALUES (:i, :t, :m, :a, :u, :k, :g)")
                .param("i", id).param("t", t).param("m", text).param("a", members.size()).param("u", actor).param("k", kind).param("g", target).update();
        List<UUID> serials = members.stream().map(m -> (UUID) m.get("serial")).toList();
        jdbc.sql("UPDATE commerce.loyalty_accounts SET message_text = :m, pass_updated_at = now() WHERE tenant_id = :t AND serial IN (:s)").param("m", text).param("t", t).param("s", serials).update();
        var apple = appleKeys.forTenant(t).orElse(null);
        int appleSent = 0, googleSent = 0, webSent = 0, limited = 0, reached = 0;
        for (UUID serial : serials) {
            boolean any = false;
            if (pushWeb(t, serial, title(s), text)) { webSent++; any = true; }
            for (var d : devices(serial)) if (pushDevice(apple, d)) { appleSent++; any = true; break; }
            if (googleReady()) {
                if (googleAllowed(serial)) {
                    if (google.notify("loyalty", objectId(serial), "msg-" + id.toString().substring(0, 8), title(s), text)) {
                        jdbc.sql("INSERT INTO commerce.wallet_google_notices (serial) VALUES (:s)").param("s", serial).update();
                        googleSent++;
                        any = true;
                    }
                } else limited++;
            }
            if (any) reached++;
        }
        long charged = price * reached;
        if (maxCharge - charged > 0) wallet.credit(t, maxCharge - charged, "REFUND", id.toString(), "Loyalty card notification: cards not reached", null);
        jdbc.sql("UPDATE commerce.wallet_campaigns SET sent_apple = :a, sent_google = :g, sent_web = :w, skipped_limit = :l, charged_minor = :c WHERE id = :i")
                .param("a", appleSent).param("g", googleSent).param("w", webSent).param("l", limited).param("c", charged).param("i", id).update();
        if (actor != null) audit.record(actor, t, "LOYALTY_CAMPAIGN", "wallet_campaign", id, null);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", id);
        out.put("audience", members.size());
        out.put("sentApple", appleSent);
        out.put("sentGoogle", googleSent);
        out.put("sentWeb", webSent);
        out.put("skippedLimit", limited);
        out.put("chargedMinor", charged);
        return out;
    }

    public List<Map<String, Object>> campaigns(UUID t) {
        return Rows.camel(jdbc.sql("SELECT id, message, audience, sent_apple, sent_google, sent_web, skipped_limit, charged_minor, kind, target, created_at FROM commerce.wallet_campaigns WHERE tenant_id = :t ORDER BY created_at DESC LIMIT 50")
                .param("t", t).query().listOfRows());
    }

    private boolean googleAllowed(UUID serial) {
        return jdbc.sql("SELECT count(*) FROM commerce.wallet_google_notices WHERE serial = :s AND sent_at > now() - interval '24 hours'").param("s", serial).query(Long.class).single() < 3;
    }

    // ---- automatic: birthday gifts, win-back offers, Google review requests ------------------------------------------------

    @Scheduled(cron = "0 7 * * * *")
    public void scheduledAutomations() {
        try { runAutomations(false); } catch (RuntimeException e) { log.warn("Loyalty automations failed: {}", e.toString()); }
    }

    /**
     * Once an hour, for each shop in its daytime (9:00-21:00 local; any time when {@code anyHour}): today's birthdays get their gift and greeting, members who stopped
     * buying get the win-back offer, and members who bought 2-48 hours ago are asked for a Google review (never more than once in 90 days). The gifts are added to
     * the card; the messages are notifications paid like any other (a shop without points still gives the gift, without the message).
     */
    public Map<String, Integer> runAutomations(boolean anyHour) {
        int birthdays = 0, winbacks = 0, reviews = 0;
        var shops = jdbc.sql("""
                SELECT s.tenant_id FROM commerce.loyalty_settings s JOIN core.tenants t ON t.id = s.tenant_id
                WHERE s.enabled AND t.status IN ('TRIAL', 'ACTIVE', 'PAST_DUE') AND (s.birthday_reward > 0 OR s.birthday_text <> '' OR s.winback_days > 0 OR s.review_ask)
                """).query(UUID.class).list();
        for (UUID t : shops) {
            try {
                var s = settingsRow(t);
                ZonedDateTime now = ZonedDateTime.now(zone((String) s.get("timezone")));
                if (!anyHour && (now.getHour() < 9 || now.getHour() >= 21)) continue;
                birthdays += birthdays(t, s, now);
                winbacks += winbacks(t, s);
                reviews += reviews(t, s);
            } catch (RuntimeException e) {
                log.warn("Loyalty automations of shop {} failed: {}", t, e.toString());
            }
        }
        return Map.of("birthdays", birthdays, "winbacks", winbacks, "reviews", reviews);
    }

    private static ZoneId zone(String z) {
        try { return ZoneId.of(z); } catch (RuntimeException e) { return ZoneId.of("Africa/Cairo"); }
    }

    private int birthdays(UUID t, Map<String, Object> s, ZonedDateTime now) {
        int gift = ((Number) s.get("birthday_reward")).intValue();
        String text = ((String) s.get("birthday_text")).isBlank() ? "كل سنة وانت طيب 🎂 هديتك من " + s.get("shop_name") + " في كارتك" : (String) s.get("birthday_text");
        if (gift <= 0 && ((String) s.get("birthday_text")).isBlank()) return 0;
        var rows = jdbc.sql("""
                SELECT serial, phone, marketing_ok_at IS NOT NULL AS ok FROM commerce.loyalty_accounts
                WHERE tenant_id = :t AND serial IS NOT NULL AND birth_month = :m AND birth_day = :d AND (birthday_year IS NULL OR birthday_year < :y) LIMIT 500
                """).param("t", t).param("m", now.getMonthValue()).param("d", now.getDayOfMonth()).param("y", now.getYear()).query().listOfRows();
        int n = 0;
        for (var r : rows) {
            if (jdbc.sql("UPDATE commerce.loyalty_accounts SET birthday_year = :y WHERE tenant_id = :t AND serial = :s AND (birthday_year IS NULL OR birthday_year < :y)")
                    .param("y", now.getYear()).param("t", t).param("s", r.get("serial")).update() == 0) continue;
            if (gift > 0) loyalty.gift(t, (String) r.get("phone"), gift, "BIRTHDAY");
            if (Boolean.TRUE.equals(r.get("ok"))) automatic(t, s, r, text, "BIRTHDAY");
            n++;
        }
        return n;
    }

    private int winbacks(UUID t, Map<String, Object> s) {
        int days = ((Number) s.get("winback_days")).intValue();
        if (days <= 0) return 0;
        int gift = ((Number) s.get("winback_reward")).intValue();
        String text = ((String) s.get("winback_text")).isBlank() ? "وحشتنا! 💚 مستنيينك في " + s.get("shop_name") + (gift > 0 ? "، وفيه هدية مستنياك في كارتك" : "") : (String) s.get("winback_text");
        var rows = jdbc.sql("SELECT a.serial, a.phone, coalesce(" + LAST_BUY + ", a.joined_at) AS last FROM commerce.loyalty_accounts a"
                        + " WHERE a.tenant_id = :t AND a.serial IS NOT NULL AND a.marketing_ok_at IS NOT NULL AND coalesce(" + LAST_BUY + ", a.joined_at) < now() - make_interval(days => :d)"
                        + " AND (a.winback_sent_at IS NULL OR a.winback_sent_at < coalesce(" + LAST_BUY + ", a.joined_at)) LIMIT 300")
                .param("t", t).param("d", days).query().listOfRows();
        int n = 0;
        for (var r : rows) {
            jdbc.sql("UPDATE commerce.loyalty_accounts SET winback_sent_at = now() WHERE tenant_id = :t AND serial = :s").param("t", t).param("s", r.get("serial")).update();
            if (automatic(t, s, r, text, "WINBACK") && gift > 0) loyalty.gift(t, (String) r.get("phone"), gift, "WINBACK");   // the gift goes with the message the shop paid for
            n++;
        }
        return n;
    }

    private int reviews(UUID t, Map<String, Object> s) {
        if (!Boolean.TRUE.equals(s.get("review_ask")) || ((String) s.get("review_url")).isBlank()) return 0;
        String text = ((String) s.get("review_text")).isBlank() ? "شكراً لزيارتك " + s.get("shop_name") + " 🙏 رأيك يفرق معانا: قيّمنا على جوجل من كارتك ⭐" : (String) s.get("review_text");
        var rows = jdbc.sql("""
                SELECT a.serial, a.phone FROM commerce.loyalty_accounts a
                WHERE a.tenant_id = :t AND a.serial IS NOT NULL AND a.marketing_ok_at IS NOT NULL AND (a.review_asked_at IS NULL OR a.review_asked_at < now() - interval '90 days')
                  AND EXISTS (SELECT 1 FROM commerce.loyalty_ledger l WHERE l.tenant_id = a.tenant_id AND l.phone = a.phone AND l.delta > 0 AND l.reason IN ('EARN', 'STAMP', 'SCAN')
                              AND l.created_at BETWEEN now() - interval '48 hours' AND now() - interval '2 hours')
                LIMIT 300
                """).param("t", t).query().listOfRows();
        int n = 0;
        for (var r : rows) {
            jdbc.sql("UPDATE commerce.loyalty_accounts SET review_asked_at = now() WHERE tenant_id = :t AND serial = :s").param("t", t).param("s", r.get("serial")).update();
            automatic(t, s, r, text, "REVIEW");
            n++;
        }
        return n;
    }

    /** One automatic notification, paid like a campaign of one; false when the shop's points do not cover it (nothing is sent). */
    private boolean automatic(UUID t, Map<String, Object> s, Map<String, Object> member, String text, String kind) {
        try {
            send(t, null, s, List.of(member), limit(text, 200), kind, kind);
            return true;
        } catch (BusinessException e) {
            return false;
        }
    }

    // ---- keeping wallet cards up to date -------------------------------------------------------------------------------

    @TransactionalEventListener(fallbackExecution = true)
    public void onChanged(LoyaltyService.Changed e) {
        background.submit(() -> {
            try { refresh(e.tenantId(), e.phone()); } catch (RuntimeException ex) { log.warn("Loyalty card refresh failed: {}", ex.toString()); }
        });
    }

    void refresh(UUID t, String phone) {
        var serial = jdbc.sql("UPDATE commerce.loyalty_accounts SET pass_updated_at = now() WHERE tenant_id = :t AND phone = :p AND serial IS NOT NULL RETURNING serial").param("t", t).param("p", phone).query(UUID.class).optional();
        if (serial.isEmpty()) return;
        pushSerial(t, serial.get());
        if (googleReady()) {
            var s = settingsRow(t);
            google.patchObject("loyalty", objectId(serial.get()), googleObject(account(serial.get()), s));
        }
    }

    public void refreshAllLater(UUID t) { background.submit(() -> refreshAll(t)); }

    void refreshAll(UUID t) {
        try {
            jdbc.sql("UPDATE commerce.loyalty_accounts SET pass_updated_at = now() WHERE tenant_id = :t AND serial IS NOT NULL").param("t", t).update();
            var s = settingsRow(t);
            if (googleReady()) google.upsertClass("loyalty", classId(t), googleClass(t, s));
            var apple = appleKeys.forTenant(t).orElse(null);
            if (apple != null) for (var d : jdbc.sql("SELECT d.id, d.push_token FROM commerce.wallet_pass_devices d JOIN commerce.loyalty_accounts a ON a.serial = d.serial WHERE a.tenant_id = :t").param("t", t).query().listOfRows()) pushDevice(apple, d);
        } catch (RuntimeException e) {
            log.warn("Loyalty cards refresh failed: {}", e.toString());
        }
    }

    /** Tells every iPhone holding this card (loyalty or gift card) to fetch it again. */
    void pushSerial(UUID t, UUID serial) {
        var apple = appleKeys.forTenant(t).orElse(null);
        if (apple == null) return;
        for (var d : devices(serial)) pushDevice(apple, d);
    }

    // ---- web push: the member's browser, through the web card (works with the browser closed) ---------------------------

    private List<Map<String, Object>> webSubs(UUID serial) {
        return jdbc.sql("SELECT id, endpoint, p256dh, auth FROM commerce.loyalty_web_push WHERE serial = :s").param("s", serial).query().listOfRows();
    }

    /** The server's public key a browser needs to subscribe; empty when browser notifications are not set up here. */
    public String webPushKey() { return webPush.configured() ? webPush.publicKey() : ""; }

    /** Saves this browser as a way to reach the member, and says hello so they see it works. */
    @Transactional
    public Map<String, Object> subscribeWebPush(UUID serial, String token, String endpoint, String p256dh, String auth) {
        var a = authorized(serial, token);
        if (!webPush.configured()) throw BusinessException.notFound("WEBPUSH_OFF", "Browser notifications are not set up");
        if (endpoint == null || !endpoint.startsWith("https://") || endpoint.length() > 1000 || p256dh == null || p256dh.isBlank() || p256dh.length() > 200 || auth == null || auth.isBlank() || auth.length() > 100)
            throw BusinessException.badRequest("VALIDATION_ERROR", "This browser cannot receive notifications");
        jdbc.sql("INSERT INTO commerce.loyalty_web_push (serial, endpoint, p256dh, auth) VALUES (:s, :e, :p, :a) ON CONFLICT (endpoint) DO UPDATE SET serial = :s, p256dh = :p, auth = :a")
                .param("s", serial).param("e", endpoint).param("p", p256dh).param("a", auth).update();
        UUID t = (UUID) a.get("tenant_id");
        webPush.sendTo(endpoint, p256dh, auth, title(settingsRow(t)), "✅", "/loyalty/card", logoUrl(t));
        return Map.of("on", true);
    }

    @Transactional
    public void unsubscribeWebPush(UUID serial, String token, String endpoint) {
        authorized(serial, token);
        jdbc.sql("DELETE FROM commerce.loyalty_web_push WHERE serial = :s AND endpoint = :e").param("s", serial).param("e", endpoint == null ? "" : endpoint).update();
    }

    /** One message to every browser the member turned notifications on in. True when at least one was reached. A browser that says it is gone is forgotten. */
    private boolean pushWeb(UUID t, UUID serial, String title, String text) {
        if (!webPush.configured()) return false;
        boolean any = false;
        for (var w : webSubs(serial)) {
            int st = webPush.sendTo((String) w.get("endpoint"), (String) w.get("p256dh"), (String) w.get("auth"), title, text, "/loyalty/card", logoUrl(t));
            if (st == 404 || st == 410) jdbc.sql("DELETE FROM commerce.loyalty_web_push WHERE id = :i").param("i", w.get("id")).update();
            else if (st >= 200 && st < 300) any = true;
        }
        return any;
    }

    private List<Map<String, Object>> devices(UUID serial) {
        return jdbc.sql("SELECT id, push_token FROM commerce.wallet_pass_devices WHERE serial = :s").param("s", serial).query().listOfRows();
    }

    private boolean pushDevice(WalletConfig.Apple apple, Map<String, Object> d) {
        if (apple == null) return false;
        var r = apns.push(apple, (String) d.get("push_token"));
        if (r == ApnsClient.Result.GONE) jdbc.sql("DELETE FROM commerce.wallet_pass_devices WHERE id = :i").param("i", d.get("id")).update();
        return r == ApnsClient.Result.SENT;
    }

    // ---- Apple Wallet -----------------------------------------------------------------------------------------------------

    /** A card of either kind, as Apple's web service sees it. */
    record Pass(String kind, UUID tenantId, String token, Instant updatedAt) {}

    Optional<Pass> pass(UUID serial) {
        var l = jdbc.sql("SELECT tenant_id, auth_token, pass_updated_at FROM commerce.loyalty_accounts WHERE serial = :s").param("s", serial).query().listOfRows().stream().findFirst();
        if (l.isPresent()) return l.map(r -> new Pass("loyalty", (UUID) r.get("tenant_id"), (String) r.get("auth_token"), ((java.sql.Timestamp) r.get("pass_updated_at")).toInstant()));
        return jdbc.sql("SELECT tenant_id, auth_token, pass_updated_at FROM commerce.gift_cards WHERE serial = :s AND status <> 'PENDING'").param("s", serial).query().listOfRows().stream().findFirst()
                .map(r -> new Pass("gift", (UUID) r.get("tenant_id"), (String) r.get("auth_token"), ((java.sql.Timestamp) r.get("pass_updated_at")).toInstant()));
    }

    private Pass authorizedPass(UUID serial, String token) {
        var p = pass(serial).orElseThrow(() -> BusinessException.notFound("CARD_NOT_FOUND", "This card does not exist"));
        if (!sameToken(token, p.token())) throw BusinessException.notFound("CARD_NOT_FOUND", "This card does not exist");
        return p;
    }

    WalletConfig.Apple apple(UUID t) { return appleKeys.forTenant(t).orElseThrow(() -> BusinessException.notFound("APPLE_OFF", "This shop has not set up Apple Wallet yet")); }

    /** The signed .pkpass of a loyalty card; token is the card's secret (web link) or Apple's "ApplePass <token>" header value. */
    public byte[] applePass(UUID serial, String token) {
        var a = authorized(serial, token);
        UUID t = (UUID) a.get("tenant_id");
        var apple = apple(t);
        var s = settingsRow(t);
        return ApplePass.build(passFiles(passJson(a, s, apple), s), apple);
    }

    /** pass.json plus the shop's logo as icon and logo pictures. */
    Map<String, byte[]> passFiles(Map<String, Object> passJson, Map<String, Object> s) {
        byte[] logo = logoBytes(s);
        String color = color(s);
        Map<String, byte[]> files = new LinkedHashMap<>();
        files.put("pass.json", ApplePass.json(passJson));
        files.put("icon.png", CardImages.square(logo, 29, color));
        files.put("icon@2x.png", CardImages.square(logo, 58, color));
        files.put("icon@3x.png", CardImages.square(logo, 87, color));
        files.put("logo.png", CardImages.fit(logo, 160, 50, color));
        files.put("logo@2x.png", CardImages.fit(logo, 320, 100, color));
        return files;
    }

    public Instant lastUpdated(UUID serial) { return pass(serial).map(Pass::updatedAt).orElse(Instant.now()); }

    /** The fields every pass of the shop shares (identity, colours, web service). */
    Map<String, Object> passBase(UUID serial, String token, Map<String, Object> s, WalletConfig.Apple apple, String description) {
        Map<String, Object> p = new LinkedHashMap<>();
        p.put("formatVersion", 1);
        p.put("passTypeIdentifier", apple.passTypeId());
        p.put("teamIdentifier", apple.teamId());
        p.put("serialNumber", serial.toString());
        p.put("organizationName", s.get("shop_name"));
        p.put("description", description);
        p.put("logoText", title(s));
        p.put("backgroundColor", rgb(color(s)));
        p.put("foregroundColor", rgb((String) s.get("text_color")));
        p.put("labelColor", rgb((String) s.get("text_color")));
        p.put("sharingProhibited", true);
        p.put("webServiceURL", platformBase() + "/api/v1/wallet/apple");
        p.put("authenticationToken", token);
        p.put("barcodes", List.of(Map.of("format", "PKBarcodeFormatQR", "message", serial.toString(), "messageEncoding", "iso-8859-1", "altText", shortSerial(serial))));
        return p;
    }

    Map<String, Object> passJson(Map<String, Object> a, Map<String, Object> s, WalletConfig.Apple apple) {
        UUID t = (UUID) a.get("tenant_id");
        UUID serial = (UUID) a.get("serial");
        String type = (String) s.get("card_type");
        Map<String, Object> p = passBase(serial, (String) a.get("auth_token"), s, apple, "بطاقة ولاء " + s.get("shop_name"));
        List<Map<String, Object>> primary = new ArrayList<>(), secondary = new ArrayList<>(), aux = new ArrayList<>(), back = new ArrayList<>();
        if ("STAMPS".equals(type)) {
            int have = ((Number) a.get("stamps")).intValue(), need = ((Number) s.get("stamps_needed")).intValue();
            primary.add(field("stamps", "الأختام", Math.min(have, need) + " / " + need, "أختامك الآن %@"));
            secondary.add(field("reward", "الهدية", s.get("reward_text"), null));
            secondary.add(field("dots", "", dots(have, need), null));
        } else {
            boolean cash = "CASHBACK".equals(type);
            primary.add(field("balance", cash ? "رصيد الكاش باك" : "النقاط", cash ? a.get("points") + " " + s.get("currency") : a.get("points").toString(), cash ? "رصيدك الآن %@" : "نقاطك الآن %@"));
            secondary.add(field("rule", "تكسب", s.get("earn_percent") + "% من كل شراء", null));
        }
        if (a.get("name") != null && !((String) a.get("name")).isBlank()) aux.add(field("member", "العضو", a.get("name"), null));
        String msg = (String) a.get("message_text");
        aux.add(field("news", "آخر الأخبار", msg == null || msg.isBlank() ? "—" : msg, "%@"));
        back.add(field("newsBack", "رسالة المتجر", msg == null || msg.isBlank() ? "—" : msg, null));
        int referral = ((Number) s.get("referral_reward")).intValue();
        if (referral > 0) back.add(link("invite", "ادعُ صديقك واكسبوا الاتنين " + referral + ("STAMPS".equals(type) ? " ختم" : " نقطة"), shopBase(t) + "/loyalty?ref=" + shortSerial(serial)));
        if (!((String) s.get("review_url")).isBlank()) back.add(link("review", "قيّمنا على جوجل ⭐", (String) s.get("review_url")));
        if (!((String) s.get("terms")).isBlank()) back.add(field("terms", "الشروط", s.get("terms"), null));
        if (s.get("support_phone") != null) back.add(field("phone", "رقم المتجر", s.get("support_phone"), null));
        if (s.get("address_text") != null) back.add(field("address", "العنوان", s.get("address_text"), null));
        back.add(link("site", "الموقع", shopBase(t) + "/loyalty/card?s=" + serial + "&t=" + a.get("auth_token")));
        back.add(field("stop", "الإشعارات", "لإيقاف إشعارات المتجر افتح الكارت من الرابط بالأعلى", null));
        Map<String, Object> card = new LinkedHashMap<>();
        card.put("primaryFields", primary);
        card.put("secondaryFields", secondary);
        card.put("auxiliaryFields", aux);
        card.put("backFields", back);
        p.put("storeCard", card);
        var locs = locations(t, (String) s.get("nearby_text"), (String) s.get("shop_name"));
        if (!locs.isEmpty()) p.put("locations", locs);
        return p;
    }

    List<Map<String, Object>> locations(UUID t, String defaultText, String shop) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (var b : jdbc.sql("SELECT latitude, longitude, nearby_text, name FROM commerce.branches WHERE tenant_id = :t AND is_active AND latitude IS NOT NULL AND longitude IS NOT NULL ORDER BY created_at LIMIT :n")
                .param("t", t).param("n", MAX_LOCATIONS).query().listOfRows()) {
            String text = !((String) b.get("nearby_text")).isBlank() ? (String) b.get("nearby_text") : defaultText != null && !defaultText.isBlank() ? defaultText : "أنت قريب من " + shop + "، افتح كارتك";
            Map<String, Object> l = new LinkedHashMap<>();
            l.put("latitude", ((BigDecimal) b.get("latitude")).doubleValue());
            l.put("longitude", ((BigDecimal) b.get("longitude")).doubleValue());
            l.put("relevantText", text);
            out.add(l);
        }
        return out;
    }

    static Map<String, Object> field(String key, String label, Object value, String changeMessage) {
        Map<String, Object> f = new LinkedHashMap<>();
        f.put("key", key);
        if (label != null && !label.isEmpty()) f.put("label", label);
        f.put("value", value == null ? "" : value.toString());
        if (changeMessage != null) f.put("changeMessage", changeMessage);
        return f;
    }

    /** A back field Apple Wallet shows as a tappable link. */
    static Map<String, Object> link(String key, String label, String url) {
        Map<String, Object> f = field(key, label, url, null);
        f.put("dataDetectorTypes", List.of("PKDataDetectorTypeLink"));
        f.put("attributedValue", "<a href=\"" + url.replace("\"", "%22") + "\">" + label + "</a>");
        return f;
    }

    static String dots(int have, int need) {
        var b = new StringBuilder();
        for (int i = 0; i < need; i++) b.append(i < have ? "●" : "○");
        return b.toString();
    }

    static String rgb(String hex) {
        var c = CardImages.parse(hex, new java.awt.Color(0x0F766E));
        return "rgb(" + c.getRed() + "," + c.getGreen() + "," + c.getBlue() + ")";
    }

    static String shortSerial(UUID s) { return s.toString().substring(0, 8).toUpperCase(); }

    /** Apple: a phone added a card (true = new registration). */
    @Transactional
    public boolean registerDevice(UUID serial, String token, String deviceId, String pushToken) {
        authorizedPass(serial, token);
        if (deviceId == null || deviceId.isBlank() || pushToken == null || pushToken.isBlank()) throw BusinessException.badRequest("VALIDATION_ERROR", "Missing device");
        return jdbc.sql("INSERT INTO commerce.wallet_pass_devices (serial, device_id, push_token) VALUES (:s, :d, :p) ON CONFLICT (serial, device_id) DO UPDATE SET push_token = :p RETURNING (xmax = 0)")
                .param("s", serial).param("d", limit(deviceId, 120)).param("p", limit(pushToken, 200)).query(Boolean.class).single();
    }

    @Transactional
    public void unregisterDevice(UUID serial, String token, String deviceId) {
        authorizedPass(serial, token);
        jdbc.sql("DELETE FROM commerce.wallet_pass_devices WHERE serial = :s AND device_id = :d").param("s", serial).param("d", deviceId).update();
    }

    /** Apple: which of this phone's cards changed since the tag it last saw (the tag is epoch milliseconds). */
    public Map<String, Object> updatedSerials(String deviceId, String since) {
        long after = 0;
        try { if (since != null && !since.isBlank()) after = Long.parseLong(since.trim()); } catch (NumberFormatException ignored) {}
        var rows = jdbc.sql("""
                SELECT c.serial, c.pass_updated_at FROM commerce.wallet_pass_devices d
                JOIN (SELECT serial, pass_updated_at FROM commerce.loyalty_accounts WHERE serial IS NOT NULL UNION ALL SELECT serial, pass_updated_at FROM commerce.gift_cards) c ON c.serial = d.serial
                WHERE d.device_id = :d AND c.pass_updated_at > to_timestamp(:after / 1000.0)
                """).param("d", deviceId).param("after", after).query().listOfRows();
        if (rows.isEmpty()) return null;
        long last = rows.stream().mapToLong(r -> ((java.sql.Timestamp) r.get("pass_updated_at")).getTime()).max().orElse(after);
        return Map.of("serialNumbers", rows.stream().map(r -> r.get("serial").toString()).toList(), "lastUpdated", Long.toString(last + 1));
    }

    // ---- Google Wallet --------------------------------------------------------------------------------------------------

    String classId(UUID t) { return wallets.google().issuerId() + ".shop_" + t.toString().replace("-", ""); }
    String objectId(UUID serial) { return wallets.google().issuerId() + ".card_" + serial.toString().replace("-", ""); }

    Map<String, Object> googleClass(UUID t, Map<String, Object> s) {
        Map<String, Object> c = new LinkedHashMap<>();
        c.put("id", classId(t));
        c.put("issuerName", s.get("shop_name"));
        c.put("programName", title(s));
        c.put("programLogo", Map.of("sourceUri", Map.of("uri", logoUrl(t))));
        c.put("hexBackgroundColor", color(s));
        c.put("reviewStatus", "UNDER_REVIEW");
        c.put("countryCode", "EG");
        List<Map<String, Object>> locs = googleLocations(t, s);
        if (!locs.isEmpty()) c.put("merchantLocations", locs);
        return c;
    }

    List<Map<String, Object>> googleLocations(UUID t, Map<String, Object> s) {
        List<Map<String, Object>> locs = new ArrayList<>();
        for (var l : locations(t, (String) s.get("nearby_text"), (String) s.get("shop_name"))) locs.add(Map.of("latitude", l.get("latitude"), "longitude", l.get("longitude")));
        return locs;
    }

    Map<String, Object> googleObject(Map<String, Object> a, Map<String, Object> s) {
        UUID serial = (UUID) a.get("serial");
        UUID t = (UUID) a.get("tenant_id");
        String type = (String) s.get("card_type");
        Map<String, Object> o = new LinkedHashMap<>();
        o.put("id", objectId(serial));
        o.put("classId", classId(t));
        o.put("state", "ACTIVE");
        o.put("accountId", shortSerial(serial));
        o.put("accountName", a.get("name") == null || ((String) a.get("name")).isBlank() ? mask((String) a.get("phone")) : a.get("name"));
        o.put("barcode", Map.of("type", "QR_CODE", "value", serial.toString(), "alternateText", shortSerial(serial)));
        if ("STAMPS".equals(type)) {
            int have = ((Number) a.get("stamps")).intValue(), need = ((Number) s.get("stamps_needed")).intValue();
            o.put("loyaltyPoints", Map.of("label", "الأختام", "balance", Map.of("string", Math.min(have, need) + " / " + need)));
        } else {
            boolean cash = "CASHBACK".equals(type);
            o.put("loyaltyPoints", Map.of("label", cash ? "كاش باك" : "النقاط", "balance", cash ? Map.of("money", Map.of("micros", ((Number) a.get("points")).longValue() * 1_000_000L, "currencyCode", s.get("currency"))) : Map.of("int", a.get("points"))));
        }
        List<Map<String, Object>> modules = new ArrayList<>();
        if ("STAMPS".equals(type)) modules.add(Map.of("id", "reward", "header", "الهدية", "body", s.get("reward_text")));
        String msg = (String) a.get("message_text");
        if (msg != null && !msg.isBlank()) modules.add(Map.of("id", "news", "header", "آخر الأخبار", "body", msg));
        if (!modules.isEmpty()) o.put("textModulesData", modules);
        List<Map<String, Object>> links = new ArrayList<>();
        links.add(Map.of("id", "card", "description", "كارتك على الموقع", "uri", shopBase(t) + "/loyalty/card?s=" + serial + "&t=" + a.get("auth_token")));
        if (((Number) s.get("referral_reward")).intValue() > 0) links.add(Map.of("id", "invite", "description", "ادعُ صديقك", "uri", shopBase(t) + "/loyalty?ref=" + shortSerial(serial)));
        if (!((String) s.get("review_url")).isBlank()) links.add(Map.of("id", "review", "description", "قيّمنا على جوجل", "uri", s.get("review_url")));
        o.put("linksModuleData", Map.of("uris", links));
        return o;
    }

    // ---- digital receipts -------------------------------------------------------------------------------------------------

    /** A counter sale's receipt, opened from the QR printed on it: what was bought, and whether its points can still be claimed onto a loyalty card. */
    public Map<String, Object> receipt(UUID t, UUID orderId) {
        var o = jdbc.sql("""
                SELECT o.id, o.order_number, o.created_at, o.subtotal_minor, o.discount_minor, o.total_minor, o.currency, o.payment_method, coalesce(o.customer_phone_snapshot, '') AS phone, o.source
                FROM commerce.orders o WHERE o.id = :o AND o.tenant_id = :t AND o.source = 'POS'
                """).param("o", orderId).param("t", t).query().listOfRows().stream().findFirst().orElseThrow(() -> BusinessException.notFound("RECEIPT_NOT_FOUND", "This receipt does not exist"));
        var s = settingsRow(t);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("number", o.get("order_number"));
        m.put("at", o.get("created_at"));
        m.put("subtotalMinor", o.get("subtotal_minor"));
        m.put("discountMinor", o.get("discount_minor"));
        m.put("totalMinor", o.get("total_minor"));
        m.put("currency", o.get("currency"));
        m.put("paymentMethod", o.get("payment_method"));
        m.put("shopName", s.get("shop_name"));
        m.put("shopPhone", s.get("support_phone"));
        m.put("address", s.get("address_text"));
        m.put("lines", Rows.camel(jdbc.sql("SELECT product_name_snapshot AS name, variant_name_snapshot AS variant, quantity, unit_price_minor, line_total_minor FROM commerce.order_items WHERE order_id = :o ORDER BY product_name_snapshot")
                .param("o", orderId).query().listOfRows()));
        boolean claimed = jdbc.sql("SELECT count(*) FROM commerce.loyalty_ledger WHERE order_id = :o").param("o", orderId).query(Long.class).single() > 0;
        boolean recent = ((java.sql.Timestamp) o.get("created_at")).toInstant().isAfter(Instant.now().minus(java.time.Duration.ofDays(7)));
        m.put("loyalty", Boolean.TRUE.equals(s.get("enabled")) ? program(t) : null);
        m.put("claimable", Boolean.TRUE.equals(s.get("enabled")) && Boolean.TRUE.equals(s.get("join_open")) && ((String) o.get("phone")).isEmpty() && !claimed && recent);
        m.put("claimed", claimed);
        return m;
    }

    /** The customer joins (or opens) the loyalty card from the receipt and the sale's stamp / points go onto it, once, within 7 days. */
    public Map<String, Object> claimReceipt(UUID t, UUID orderId, Profile profile, String rawPhone, String code, boolean marketing) {
        var r = receipt(t, orderId);
        if (!Boolean.TRUE.equals(r.get("claimable"))) throw BusinessException.badRequest("RECEIPT_CLAIMED", "The points of this receipt were already taken or it is older than 7 days");
        String p = verifiedPhone(t, rawPhone, code);
        issue(t, p, profile, marketing);
        tx.executeWithoutResult(st -> {
            if (jdbc.sql("UPDATE commerce.orders SET customer_phone_snapshot = :p, customer_name_snapshot = CASE WHEN :n <> '' THEN :n ELSE customer_name_snapshot END WHERE id = :o AND tenant_id = :t AND coalesce(customer_phone_snapshot, '') = ''")
                    .param("p", p).param("n", profile.name() == null ? "" : limit(profile.name().trim(), 120)).param("o", orderId).param("t", t).update() == 0)
                throw BusinessException.badRequest("RECEIPT_CLAIMED", "The points of this receipt were already taken");
            loyalty.earnForDelivered(t, orderId, p, ((Number) r.get("subtotalMinor")).longValue(), ((Number) r.get("discountMinor")).longValue());
        });
        var acc = jdbc.sql("SELECT serial, auth_token FROM commerce.loyalty_accounts WHERE tenant_id = :t AND phone = :p").param("t", t).param("p", p).query().listOfRows().get(0);
        return card((UUID) acc.get("serial"), (String) acc.get("auth_token"));
    }

    // ---- pictures ----------------------------------------------------------------------------------------------------------

    String logoUrl(UUID t) { return platformBase() + "/api/v1/wallet/logos/" + t + ".png"; }

    byte[] logoBytes(Map<String, Object> s) {
        UUID fileId = (UUID) s.get("logo_file_id");
        if (fileId == null) return null;
        try {
            UUID t = jdbc.sql("SELECT id FROM core.tenants WHERE slug = :s").param("s", s.get("slug")).query(UUID.class).single();
            return files.readForExport(t, fileId).map(FileService.Raw::data).orElse(null);
        } catch (RuntimeException e) {
            return null;
        }
    }

    /** The square logo Google shows on the card (and the join page): 660 px, made from the shop's logo. */
    public byte[] logoPng(UUID t) {
        var s = settingsRow(t);
        return CardImages.square(logoBytes(s), 660, color(s));
    }
}
