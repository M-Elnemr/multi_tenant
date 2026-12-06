package com.platform.legal;

import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;

/**
 * A law office can have several lawyers. The owner (and any staff who is not an "office lawyer") sees everything; an office lawyer
 * (role LAWYER_FIRM) sees only the cases they are assigned to, the clients of those cases (or clients assigned to them), the
 * appointments assigned to them or belonging to their cases, and their own expenses.
 * Queries carry markers in SQL comments that {@link #sc(String)} turns into the right filter for the current user (or nothing):
 * <ul><li>{@code /*K:col*}{@code /} the case id column is one of my cases</li><li>{@code /*C:col*}{@code /} the client id column is one of my clients</li>
 * <li>{@code /*B:alias*}{@code /} the booking (alias) is assigned to me or belongs to one of my cases</li><li>{@code /*E:col*}{@code /} the column is me (my own rows)</li></ul>
 * The user id is a UUID taken from the authenticated principal, so it is safe to inline.
 */
public final class FirmScope {
    private static final Pattern MK = Pattern.compile("/\\*([KCEBN]):([A-Za-z_.]+)\\*/");

    private FirmScope() {}

    /** The id of the current office lawyer, or null for the owner, other staff and anything that is not a signed-in request. */
    public static UUID lawyerOnly() {
        Authentication a = SecurityContextHolder.getContext().getAuthentication();
        if (a == null || !(a.getPrincipal() instanceof UUID u)) return null;
        return a.getAuthorities().stream().anyMatch(x -> "ROLE_LAWYER_FIRM".equals(x.getAuthority())) ? u : null;
    }

    public static boolean canSeeMoney() {
        Authentication a = SecurityContextHolder.getContext().getAuthentication();
        return a != null && a.getAuthorities().stream().anyMatch(x -> "money.view".equals(x.getAuthority()) || "legal.finance.read".equals(x.getAuthority()));
    }

    public static String sc(String sql) {
        if (sql == null || !sql.contains("/*")) return sql;
        UUID u = lawyerOnly();
        return MK.matcher(sql).replaceAll(m -> u == null ? "" : Matcher.quoteReplacement(fragment(m.group(1), m.group(2), u)));
    }

    public static String fragment(String kind, String col, UUID u) {
        String id = "'" + u + "'";
        return switch (kind) {
            case "K" -> " AND EXISTS (SELECT 1 FROM legal.case_lawyers x WHERE x.case_id = " + col + " AND x.user_id = " + id + ")";
            case "C" -> " AND (EXISTS (SELECT 1 FROM legal.client_lawyers x WHERE x.client_id = " + col + " AND x.user_id = " + id + ") OR EXISTS (SELECT 1 FROM legal.case_clients xc JOIN legal.case_lawyers xl ON xl.case_id = xc.case_id WHERE xc.client_id = "
                    + col + " AND xl.user_id = " + id + "))";
            case "B" -> " AND (" + col + ".assigned_to = " + id + " OR (" + col + ".case_id IS NOT NULL AND EXISTS (SELECT 1 FROM legal.case_lawyers x WHERE x.case_id = " + col + ".case_id AND x.user_id = " + id + ")))";
            case "N" -> " AND (" + col + ".created_by = " + id + " OR (" + col + ".case_id IS NOT NULL AND EXISTS (SELECT 1 FROM legal.case_lawyers x WHERE x.case_id = " + col + ".case_id AND x.user_id = " + id + ")))";
            case "E" -> " AND " + col + " = " + id;
            default -> "";
        };
    }
}
