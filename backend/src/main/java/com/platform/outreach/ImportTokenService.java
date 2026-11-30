package com.platform.outreach;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/** Keys that let a scraper post rows. The plain key is shown once when created; only its SHA-256 is stored. */
@Service
public class ImportTokenService {
    private final JdbcClient jdbc;
    private final SecureRandom rnd = new SecureRandom();

    public ImportTokenService(JdbcClient jdbc) { this.jdbc = jdbc; }

    public Map<String, Object> create(String name) {
        byte[] b = new byte[32]; rnd.nextBytes(b);
        String token = "ot_" + HexFormat.of().formatHex(b);
        long id = jdbc.sql("INSERT INTO outreach.import_tokens (name, token_hash) VALUES (:n, :h) RETURNING id")
                .param("n", name == null || name.isBlank() ? "scraper" : name.trim()).param("h", hash(token)).query(Long.class).single();
        return Map.of("id", id, "token", token);
    }

    public List<Map<String, Object>> list() {
        return jdbc.sql("SELECT id, name, revoked, created_at, last_used_at FROM outreach.import_tokens ORDER BY id DESC").query().listOfRows();
    }

    public void revoke(long id) { jdbc.sql("UPDATE outreach.import_tokens SET revoked = TRUE WHERE id = :i").param("i", id).update(); }

    /** True (and stamps last use) when the plain key matches a live token. */
    public boolean valid(String token) {
        if (token == null || token.length() < 20 || token.length() > 100) return false;
        return jdbc.sql("UPDATE outreach.import_tokens SET last_used_at = now() WHERE token_hash = :h AND NOT revoked").param("h", hash(token)).update() > 0;
    }

    static String hash(String s) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8))); }
        catch (Exception e) { throw new IllegalStateException(e); }
    }
}
