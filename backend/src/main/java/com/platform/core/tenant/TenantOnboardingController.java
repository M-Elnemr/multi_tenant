package com.platform.core.tenant;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.platform.shared.BusinessException;
import com.platform.shared.TenantContext;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Where a business is in «ابدأ موقعك» (Get started): dismissed, completed, and per step «done» / «skipped» plus which fields still hold example (demo) text.
 * One small JSON document per business in core.tenant_settings.settings_json under "onboarding". Whether a step is really done is worked out by the screen from the
 * business's live data; this only remembers what the owner decided (skip, dismiss, finish) and which texts are still demo.
 */
@RestController
@RequestMapping("/api/v1/tenant/onboarding")
public class TenantOnboardingController {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final Pattern STEP_KEY = Pattern.compile("^[a-z0-9-]{1,30}$"), FIELD_KEY = Pattern.compile("^[A-Za-z0-9._-]{1,40}$");
    private static final Set<String> STATES = Set.of("done", "skipped");
    private static final int MAX_DEMO_PER_STEP = 40, MAX_STEPS = 30;

    /** All parts optional. {@code steps.<key>} takes {@code state} (done | skipped | "" to clear), {@code demoAdd} and {@code demoRemove} (field keys). */
    public record Patch(Boolean dismissed, Boolean completed, Map<String, Map<String, Object>> steps) {}

    private final JdbcClient jdbc;

    public TenantOnboardingController(JdbcClient jdbc) { this.jdbc = jdbc; }

    @GetMapping
    @PreAuthorize("hasAnyAuthority('settings.manage','settings.read','legal.start.read','legal.start.manage')")
    public Map<String, Object> get() { return shape(read(TenantContext.require().id(), false)); }

    @PatchMapping
    @PreAuthorize("hasAnyAuthority('settings.manage','legal.start.manage')")
    @Transactional
    public Map<String, Object> update(@RequestBody Patch p) {
        UUID tenantId = TenantContext.require().id();
        Map<String, Object> cur = read(tenantId, true);   // row locked: two quick saves never overwrite each other
        if (p.dismissed() != null) cur.put("dismissed", p.dismissed());
        if (p.completed() != null) cur.put("completedAt", p.completed() ? Instant.now().toString() : null);
        if (p.steps() != null) {
            if (p.steps().size() > MAX_STEPS) throw BusinessException.badRequest("VALIDATION_ERROR", "Too many steps");
            @SuppressWarnings("unchecked") Map<String, Map<String, Object>> steps = (Map<String, Map<String, Object>>) cur.computeIfAbsent("steps", k -> new LinkedHashMap<String, Object>());
            for (var e : p.steps().entrySet()) {
                if (!STEP_KEY.matcher(e.getKey()).matches()) throw BusinessException.badRequest("VALIDATION_ERROR", "Bad step key");
                Map<String, Object> step = steps.computeIfAbsent(e.getKey(), k -> new LinkedHashMap<String, Object>());
                Map<String, Object> in = e.getValue() == null ? Map.of() : e.getValue();
                if (in.containsKey("state")) {
                    Object st = in.get("state");
                    if (st == null || "".equals(st)) step.remove("state");
                    else if (st instanceof String s && STATES.contains(s)) step.put("state", s);
                    else throw BusinessException.badRequest("VALIDATION_ERROR", "state is done or skipped");
                }
                Set<String> demo = new LinkedHashSet<>(strings(step.get("demo")));
                demo.addAll(fields(in.get("demoAdd")));
                demo.removeAll(fields(in.get("demoRemove")));
                if (demo.size() > MAX_DEMO_PER_STEP) throw BusinessException.badRequest("VALIDATION_ERROR", "Too many demo fields");
                if (demo.isEmpty()) step.remove("demo"); else step.put("demo", new ArrayList<>(demo));
                if (step.isEmpty()) steps.remove(e.getKey());
            }
        }
        write(tenantId, cur);
        return shape(cur);
    }

    private static List<String> fields(Object o) {
        List<String> out = strings(o);
        for (String f : out) if (!FIELD_KEY.matcher(f).matches()) throw BusinessException.badRequest("VALIDATION_ERROR", "Bad field key");
        return out;
    }

    private static List<String> strings(Object o) {
        if (!(o instanceof List<?> l)) return List.of();
        List<String> out = new ArrayList<>();
        for (Object x : l) if (x != null) out.add(x.toString());
        return out;
    }

    private Map<String, Object> read(UUID tenantId, boolean lock) {
        jdbc.sql("INSERT INTO core.tenant_settings (tenant_id) VALUES (:t) ON CONFLICT (tenant_id) DO NOTHING").param("t", tenantId).update();
        String json = jdbc.sql("SELECT coalesce(settings_json -> 'onboarding', '{}'::jsonb)::text FROM core.tenant_settings WHERE tenant_id = :t" + (lock ? " FOR UPDATE" : "")).param("t", tenantId).query(String.class).single();
        try { return new LinkedHashMap<>(JSON.readValue(json, new TypeReference<Map<String, Object>>() {})); } catch (Exception e) { return new LinkedHashMap<>(); }
    }

    private void write(UUID tenantId, Map<String, Object> onboarding) {
        String json;
        try { json = JSON.writeValueAsString(onboarding); } catch (Exception e) { throw new IllegalStateException(e); }
        jdbc.sql("UPDATE core.tenant_settings SET settings_json = jsonb_set(coalesce(settings_json, '{}'::jsonb), '{onboarding}', CAST(:j AS jsonb), true), updated_at = now() WHERE tenant_id = :t").param("j", json).param("t", tenantId).update();
    }

    /** The screen's view: the stored parts with defaults, and {@code active} = the owner has neither finished nor dismissed it. */
    private static Map<String, Object> shape(Map<String, Object> o) {
        Map<String, Object> out = new LinkedHashMap<>();
        boolean dismissed = Boolean.TRUE.equals(o.get("dismissed"));
        Object completed = o.get("completedAt");
        out.put("dismissed", dismissed);
        out.put("completedAt", completed);
        out.put("active", !dismissed && completed == null);
        out.put("steps", o.get("steps") == null ? Map.of() : o.get("steps"));
        return out;
    }
}
