package com.platform.resume;

import com.platform.notifications.EmailChannel;
import com.platform.shared.BusinessException;
import com.platform.shared.PlatformProperties;
import com.platform.shared.RateLimitStore;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.text.Normalizer;
import java.time.Duration;
import java.util.Base64;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Accounts of Elmanassa Resume (account type EMPLOYEE). They are separate from the shops', clinics' and offices' staff (core.users): nothing here can sign in
 * to, or be confused with, another product. Passwords use the platform's Argon2 encoder; a session is an opaque random token kept hashed, sent in X-Resume-Token
 * by the web app's own server (never readable by page scripts).
 */
@Service
public class ResumeAccounts {
    private static final Logger log = LoggerFactory.getLogger(ResumeAccounts.class);
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final Duration SESSION_DAYS = Duration.ofDays(30);

    private final JdbcClient jdbc;
    private final PasswordEncoder encoder;
    private final RateLimitStore limiter;
    private final EmailChannel mail;
    private final PlatformProperties props;
    private final ResumeFiles files;
    private final boolean mailEnabled;

    public ResumeAccounts(JdbcClient jdbc, PasswordEncoder encoder, RateLimitStore limiter, EmailChannel mail, PlatformProperties props, ResumeFiles files,
                          @Value("${app.mail.enabled:false}") boolean mailEnabled) {
        this.jdbc = jdbc;
        this.encoder = encoder;
        this.limiter = limiter;
        this.mail = mail;
        this.props = props;
        this.files = files;
        this.mailEnabled = mailEnabled;
    }

    public boolean mailEnabled() { return mailEnabled; }

    public static String hash(String token) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8))); }
        catch (java.security.NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
    }

    private static String newToken() {
        byte[] raw = new byte[32];
        RANDOM.nextBytes(raw);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(raw);
    }

    private void limit(String key, int max, Duration window) {
        if (!limiter.tryAcquire(key, max, window)) throw new BusinessException(org.springframework.http.HttpStatus.TOO_MANY_REQUESTS, "TOO_MANY_REQUESTS", "Too many attempts, try again later");
    }

    // ---- sign up / in --------------------------------------------------------------------------------------------------------

    @Transactional
    public Map<String, Object> register(Map<String, Object> body, String ip) {
        limit("rs-reg|" + ip, 10, Duration.ofHours(1));
        String name = RV.str(body.get("fullName"), "fullName", 150, true);
        if (name.length() < 2) throw RV.bad("fullName", "required");
        String email = RV.email(body.get("email"));
        String password = RV.password(body.get("password"), "password");
        String lang = body.get("lang") == null ? "ar" : RV.lang(body.get("lang"), "lang");
        String headline = RV.str(body.get("headline"), "headline", 160, false);
        if (jdbc.sql("SELECT count(*) FROM resume.accounts WHERE lower(email) = :e").param("e", email).query(Long.class).single() > 0)
            throw BusinessException.conflict("EMAIL_TAKEN", "An account with this email already exists").field("email");
        UUID id = UUID.randomUUID();
        jdbc.sql("INSERT INTO resume.accounts (id, email, password_hash, full_name, lang, trial_ends_at) VALUES (:i, :e, :p, :n, :l, now() + (:td * interval '1 day'))")
                .param("i", id).param("e", email).param("p", encoder.encode(password)).param("n", name).param("l", lang).param("td", ResumeBilling.TRIAL_DAYS).update();
        String username = freeUsername(name);
        jdbc.sql("""
                INSERT INTO resume.profiles (account_id, username, primary_lang, langs, contact_email, hidden_sections)
                VALUES (:i, :u, :l, :l, :e, '["references"]'::jsonb)
                """).param("i", id).param("u", username).param("l", lang).param("e", email).update();
        jdbc.sql("INSERT INTO resume.profile_texts (account_id, lang, full_name, headline) VALUES (:i, :l, :n, :h)").param("i", id).param("l", lang).param("n", name).param("h", headline).update();
        sendVerification(id, email, lang);
        return session(id);
    }

    public Map<String, Object> login(Map<String, Object> body, String ip) {
        limit("rs-login|" + ip, 30, Duration.ofMinutes(10));
        String email = RV.email(body.get("email"));
        limit("rs-login-e|" + email, 8, Duration.ofMinutes(10));
        var row = jdbc.sql("SELECT id, password_hash FROM resume.accounts WHERE lower(email) = :e").param("e", email).query().listOfRows().stream().findFirst().orElse(null);
        String given = body.get("password") instanceof String s ? s : "";
        boolean ok = row != null && !given.isEmpty() && given.length() <= 128 && encoder.matches(given, (String) row.get("password_hash"));
        if (!ok) throw BusinessException.unauthorized("INVALID_CREDENTIALS", "Wrong email or password");
        limiter.reset("rs-login-e|" + email);
        return session((UUID) row.get("id"));
    }

    private Map<String, Object> session(UUID accountId) {
        String token = newToken();
        jdbc.sql("INSERT INTO resume.sessions (token_hash, account_id, expires_at) VALUES (:h, :a, now() + (:s || ' seconds')::interval)")
                .param("h", hash(token)).param("a", accountId).param("s", String.valueOf(SESSION_DAYS.toSeconds())).update();
        jdbc.sql("DELETE FROM resume.sessions WHERE account_id = :a AND expires_at < now()").param("a", accountId).update();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("token", token);
        out.put("account", account(accountId));
        return out;
    }

    /** The account behind a token, or null when it is missing, unknown or expired. */
    public UUID accountOf(String token) {
        if (token == null || token.isBlank() || token.length() > 100) return null;
        return jdbc.sql("SELECT account_id FROM resume.sessions WHERE token_hash = :h AND expires_at > now()").param("h", hash(token)).query(UUID.class).optional().orElse(null);
    }

    public UUID require(String token) {
        UUID id = accountOf(token);
        if (id == null) throw BusinessException.unauthorized("UNAUTHENTICATED", "Please sign in");
        return id;
    }

    @Transactional
    public void logout(String token) {
        if (token != null && !token.isBlank()) jdbc.sql("DELETE FROM resume.sessions WHERE token_hash = :h").param("h", hash(token)).update();
    }

    public Map<String, Object> account(UUID id) {
        var r = jdbc.sql("SELECT id, email, full_name, lang, account_type, email_verified_at IS NOT NULL AS verified, created_at FROM resume.accounts WHERE id = :i").param("i", id).query().listOfRows().stream().findFirst()
                .orElseThrow(() -> BusinessException.unauthorized("UNAUTHENTICATED", "Please sign in"));
        Map<String, Object> out = new LinkedHashMap<>(com.platform.shared.Rows.camel(r));
        out.put("mailEnabled", mailEnabled);
        return out;
    }

    @Transactional
    public Map<String, Object> updateAccount(UUID id, Map<String, Object> body) {
        String name = RV.str(body.get("fullName"), "fullName", 150, true);
        String lang = RV.lang(body.get("lang") == null ? "ar" : body.get("lang"), "lang");
        jdbc.sql("UPDATE resume.accounts SET full_name = :n, lang = :l, updated_at = now() WHERE id = :i").param("n", name).param("l", lang).param("i", id).update();
        return account(id);
    }

    @Transactional
    public void changePassword(UUID id, String currentToken, Map<String, Object> body) {
        limit("rs-pw|" + id, 8, Duration.ofMinutes(10));
        String cur = body.get("currentPassword") instanceof String s ? s : "";
        String hash = jdbc.sql("SELECT password_hash FROM resume.accounts WHERE id = :i").param("i", id).query(String.class).single();
        if (cur.isEmpty() || !encoder.matches(cur, hash)) throw BusinessException.unauthorized("INVALID_CREDENTIALS", "The current password is wrong").field("currentPassword");
        String next = RV.password(body.get("newPassword"), "newPassword");
        jdbc.sql("UPDATE resume.accounts SET password_hash = :p, updated_at = now() WHERE id = :i").param("p", encoder.encode(next)).param("i", id).update();
        // every other device is signed out
        jdbc.sql("DELETE FROM resume.sessions WHERE account_id = :a AND token_hash <> :h").param("a", id).param("h", hash(currentToken == null ? "" : currentToken)).update();
    }

    /** Deletes the account and everything it owns: rows (by cascade) and stored files. The password is asked again. */
    @Transactional
    public void delete(UUID id, Map<String, Object> body) {
        limit("rs-del|" + id, 5, Duration.ofMinutes(10));
        String cur = body.get("password") instanceof String s ? s : "";
        String hash = jdbc.sql("SELECT password_hash FROM resume.accounts WHERE id = :i").param("i", id).query(String.class).single();
        if (cur.isEmpty() || !encoder.matches(cur, hash)) throw BusinessException.unauthorized("INVALID_CREDENTIALS", "The password is wrong").field("password");
        files.deleteAllOf(id);
        jdbc.sql("DELETE FROM resume.accounts WHERE id = :i").param("i", id).update();
    }

    // ---- email: verification and password reset -------------------------------------------------------------------------------------

    private String link(String path, String token) { return "https://" + props.rootDomain() + path + "?token=" + token; }

    private String newMailToken(UUID id, String purpose, Duration ttl) {
        jdbc.sql("DELETE FROM resume.reset_tokens WHERE account_id = :a AND purpose = :p").param("a", id).param("p", purpose).update();
        String token = newToken();
        jdbc.sql("INSERT INTO resume.reset_tokens (token_hash, account_id, purpose, expires_at) VALUES (:h, :a, :p, now() + (:s || ' seconds')::interval)")
                .param("h", hash(token)).param("a", id).param("p", purpose).param("s", String.valueOf(ttl.toSeconds())).update();
        return token;
    }

    private void sendVerification(UUID id, String email, String lang) {
        if (!mailEnabled) return;
        try {
            String token = newMailToken(id, "VERIFY", Duration.ofDays(3));
            boolean ar = "ar".equals(lang);
            mail.send(email, ar ? "تأكيد بريدك الإلكتروني" : "Confirm your email", (ar ? "أكّد بريدك الإلكتروني من هذا الرابط:\n" : "Confirm your email with this link:\n") + link("/employee/verify", token));
        } catch (RuntimeException e) { log.warn("Could not send the verification email: {}", e.getMessage()); }
    }

    @Transactional
    public void resendVerification(UUID id) {
        limit("rs-vr|" + id, 3, Duration.ofHours(1));
        var a = jdbc.sql("SELECT email, lang, email_verified_at IS NOT NULL AS v FROM resume.accounts WHERE id = :i").param("i", id).query().listOfRows().get(0);
        if (Boolean.TRUE.equals(a.get("v"))) return;
        if (!mailEnabled) throw BusinessException.badRequest("MAIL_DISABLED", "Email is not available right now");
        sendVerification(id, (String) a.get("email"), (String) a.get("lang"));
    }

    @Transactional
    public void verify(String token) {
        int n = jdbc.sql("""
                UPDATE resume.accounts SET email_verified_at = now() WHERE id = (SELECT account_id FROM resume.reset_tokens WHERE token_hash = :h AND purpose = 'VERIFY' AND used_at IS NULL AND expires_at > now())
                """).param("h", hash(token == null ? "" : token)).update();
        if (n == 0) throw BusinessException.badRequest("INVALID_TOKEN", "This link is invalid or has expired");
        jdbc.sql("UPDATE resume.reset_tokens SET used_at = now() WHERE token_hash = :h").param("h", hash(token)).update();
    }

    /** Always answers the same, so the form does not reveal which emails have accounts. */
    @Transactional
    public void forgot(Map<String, Object> body, String ip) {
        limit("rs-fg|" + ip, 10, Duration.ofHours(1));
        String email = RV.email(body.get("email"));
        limit("rs-fg-e|" + email, 3, Duration.ofHours(1));
        if (!mailEnabled) throw BusinessException.badRequest("MAIL_DISABLED", "Email is not available right now");
        var a = jdbc.sql("SELECT id, lang FROM resume.accounts WHERE lower(email) = :e").param("e", email).query().listOfRows().stream().findFirst().orElse(null);
        if (a == null) return;
        try {
            String token = newMailToken((UUID) a.get("id"), "RESET", Duration.ofHours(1));
            boolean ar = "ar".equals(a.get("lang"));
            mail.send(email, ar ? "إعادة تعيين كلمة المرور" : "Reset your password", (ar ? "اضغط على الرابط لاختيار كلمة مرور جديدة (صالح لمدة ساعة):\n" : "Use this link to choose a new password (valid for one hour):\n") + link("/employee/reset", token));
        } catch (RuntimeException e) { log.warn("Could not send the reset email: {}", e.getMessage()); }
    }

    @Transactional
    public void reset(Map<String, Object> body, String ip) {
        limit("rs-rs|" + ip, 20, Duration.ofHours(1));
        String token = body.get("token") instanceof String s ? s : "";
        String password = RV.password(body.get("password"), "password");
        UUID id = jdbc.sql("SELECT account_id FROM resume.reset_tokens WHERE token_hash = :h AND purpose = 'RESET' AND used_at IS NULL AND expires_at > now()").param("h", hash(token)).query(UUID.class).optional()
                .orElseThrow(() -> BusinessException.badRequest("INVALID_TOKEN", "This link is invalid or has expired"));
        jdbc.sql("UPDATE resume.accounts SET password_hash = :p, updated_at = now() WHERE id = :i").param("p", encoder.encode(password)).param("i", id).update();
        jdbc.sql("UPDATE resume.reset_tokens SET used_at = now() WHERE token_hash = :h").param("h", hash(token)).update();
        jdbc.sql("DELETE FROM resume.sessions WHERE account_id = :a").param("a", id).update();   // a reset signs every device out
    }

    // ---- usernames ---------------------------------------------------------------------------------------------------------------------

    static String slug(String name) {
        String s = Normalizer.normalize(name == null ? "" : name, Normalizer.Form.NFD).replaceAll("\\p{M}+", "").toLowerCase(java.util.Locale.ROOT).replaceAll("[^a-z0-9]+", "-").replaceAll("^-+|-+$", "");
        return s.length() > 24 ? s.substring(0, 24).replaceAll("-+$", "") : s;
    }

    String freeUsername(String name) {
        String base = slug(name);
        if (base.length() < 3 || RV.RESERVED.contains(base)) base = "me-" + Long.toString(RANDOM.nextLong() & 0xfffffffL, 36);
        String candidate = base;
        for (int i = 2; i < 200; i++) {
            if (usernameFree(candidate, null)) return candidate;
            candidate = base + "-" + i;
        }
        return base + "-" + Long.toString(RANDOM.nextLong() & 0xffffffL, 36);
    }

    boolean usernameFree(String username, UUID except) {
        long taken = jdbc.sql("SELECT count(*) FROM resume.profiles WHERE lower(username) = :u AND (CAST(:x AS uuid) IS NULL OR account_id <> CAST(:x AS uuid))").param("u", username).param("x", except).query(Long.class).single();
        if (taken > 0) return false;
        long hist = jdbc.sql("SELECT count(*) FROM resume.username_history WHERE old_username = :u AND (CAST(:x AS uuid) IS NULL OR account_id <> CAST(:x AS uuid))").param("u", username).param("x", except).query(Long.class).single();
        return hist == 0;
    }
}
