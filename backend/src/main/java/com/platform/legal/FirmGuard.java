package com.platform.legal;

import com.platform.shared.BusinessException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.MethodParameter;
import org.springframework.http.MediaType;
import org.springframework.http.converter.HttpMessageConverter;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.servlet.mvc.method.annotation.ResponseBodyAdvice;

/** Office lawyers only reach their own cases, clients and appointments: any URL naming someone else's record answers "not found". */
@Component
class FirmGuard implements HandlerInterceptor {
    private static final String ID = "([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})";
    private static final Pattern CASE = Pattern.compile("^/api/v1/lawyer/cases/" + ID + "(/.*)?$");
    private static final Pattern CLIENT = Pattern.compile("^/api/v1/lawyer/clients/" + ID + "(/.*)?$");
    private static final Pattern BOOKING = Pattern.compile("^/api/v1/lawyer/bookings/" + ID + "(/.*)?$");
    private static final Pattern RECEIPT = Pattern.compile("^/api/v1/lawyer/payments/" + ID + "/receipt$");
    private final JdbcClient jdbc;

    FirmGuard(JdbcClient jdbc) { this.jdbc = jdbc; }

    @Override
    public boolean preHandle(HttpServletRequest req, HttpServletResponse res, Object handler) {
        if (FirmScope.lawyerOnly() == null) return true;
        String path = req.getRequestURI();
        Matcher m;
        if ((m = CASE.matcher(path)).matches()) check("SELECT count(*) FROM legal.cases WHERE id = :i /*K:cases.id*/", m.group(1));
        else if ((m = CLIENT.matcher(path)).matches()) check("SELECT count(*) FROM legal.clients WHERE id = :i /*C:clients.id*/", m.group(1));
        else if ((m = BOOKING.matcher(path)).matches()) check("SELECT count(*) FROM legal.bookings b WHERE b.id = :i /*B:b*/", m.group(1));
        else if ((m = RECEIPT.matcher(path)).matches()) check("SELECT count(*) FROM legal.payments p WHERE p.id = :i /*K:p.case_id*/", m.group(1));
        return true;
    }

    private void check(String sql, String id) {
        if (jdbc.sql(FirmScope.sc(sql)).param("i", UUID.fromString(id)).query(Long.class).single() == 0)
            throw BusinessException.notFound("RESOURCE_NOT_FOUND", "Not found");
    }
}

@Configuration
class FirmWebConfig implements WebMvcConfigurer {
    private final FirmGuard guard;

    FirmWebConfig(FirmGuard guard) { this.guard = guard; }

    @Override
    public void addInterceptors(InterceptorRegistry registry) { registry.addInterceptor(guard).addPathPatterns("/api/v1/lawyer/**"); }
}

/**
 * Whoever may not see money gets {@code null} wherever the lawyers' API would have sent an amount (every field named ...Minor), except
 * on the expenses screen: an office lawyer always sees the expenses they typed themselves.
 */
@RestControllerAdvice(assignableTypes = LawyerController.class)
class MoneyGuardAdvice implements ResponseBodyAdvice<Object> {
    @Override
    public boolean supports(MethodParameter returnType, Class<? extends HttpMessageConverter<?>> converterType) { return true; }

    @Override
    public Object beforeBodyWrite(Object body, MethodParameter returnType, MediaType contentType, Class<? extends HttpMessageConverter<?>> converterType, ServerHttpRequest request, ServerHttpResponse response) {
        if (!(body instanceof java.util.Map) && !(body instanceof java.util.List)) return body;
        if (FirmScope.canSeeMoney()) return body;
        String path = request.getURI().getPath();
        if (path.endsWith("/expenses") || path.contains("/expenses/")) return body;
        return strip(body);
    }

    /** A copy of the answer in which every amount (a field named ...Minor) is null. */
    private static Object strip(Object n) {
        if (n instanceof java.util.Map<?, ?> m) {
            java.util.Map<Object, Object> o = new java.util.LinkedHashMap<>();
            for (java.util.Map.Entry<?, ?> e : m.entrySet()) {
                boolean amount = e.getKey() instanceof String k && k.endsWith("Minor") && !(e.getValue() instanceof java.util.Map) && !(e.getValue() instanceof java.util.List);
                o.put(e.getKey(), amount ? null : strip(e.getValue()));
            }
            return o;
        }
        if (n instanceof java.util.List<?> l) return l.stream().map(MoneyGuardAdvice::strip).collect(java.util.stream.Collectors.toList());
        return n;
    }
}
