package com.platform.core.auth;

import com.platform.core.rbac.RbacService;
import com.platform.core.tenant.TenantResolutionFilter;
import com.platform.core.user.MembershipRepository;
import java.util.Arrays;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.argon2.Argon2PasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

@Configuration
@EnableMethodSecurity
public class SecurityConfig {

    @Bean
    PasswordEncoder passwordEncoder() {
        return Argon2PasswordEncoder.defaultsForSpringSecurity_v5_8();
    }

    // The filters below are part of the security chain; stop Boot also registering them as plain servlet filters.
    @Bean
    FilterRegistrationBean<TenantResolutionFilter> tenantFilterRegistration(TenantResolutionFilter f) {
        FilterRegistrationBean<TenantResolutionFilter> r = new FilterRegistrationBean<>(f);
        r.setEnabled(false);
        return r;
    }

    @Bean
    SecurityFilterChain chain(HttpSecurity http, TenantResolutionFilter tenantFilter, JwtService jwt,
                              MembershipRepository memberships, RbacService rbac, AccountAuthService accounts,
                              @Value("${app.ratelimit.enabled:true}") boolean rateLimitEnabled,
                              com.platform.shared.RateLimitStore rateLimitStore, org.springframework.jdbc.core.simple.JdbcClient jdbc,
                              com.platform.commerce.PosDeviceService posDevices,
                              com.platform.affiliate.MarketerAccounts marketerAccounts) throws Exception {
        http.csrf(c -> c.disable())
            .cors(Customizer -> {})
            .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .authorizeHttpRequests(a -> a
                .requestMatchers("/api/v1/auth/me", "/api/v1/auth/2fa", "/api/v1/auth/2fa/**", "/api/v1/auth/logout-all").authenticated()
                .requestMatchers("/api/v1/auth/**", "/api/v1/onboarding/**", "/api/v1/tenant/context",
                        "/api/v1/tenant/public", "/api/v1/tenant/resolve", "/api/v1/tenant/stores", "/api/v1/tenant/stores/filters", "/api/v1/tenant/doctors", "/api/v1/tenant/doctors/filters", "/api/v1/tenant/lawyers", "/api/v1/tenant/lawyers/filters", "/api/v1/tenant/lawyers/catalog", "/api/v1/tenant/lawyers/*", "/internal/domains/allowed", "/api/v1/billing/plans", "/api/v1/billing/webhooks/**",
                        "/actuator/health/**", "/actuator/prometheus", "/v3/api-docs/**", "/swagger-ui/**", "/swagger-ui.html").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/v1/shop/profile", "/api/v1/shop/categories", "/api/v1/shop/products", "/api/v1/shop/products/*", "/api/v1/shop/products/*/related", "/api/v1/shop/products/facets", "/api/v1/shop/search/suggest", "/api/v1/shop/home", "/api/v1/shop/branches", "/api/v1/shop/chat/config", "/api/v1/shop/chat/history", "/api/v1/shop/products/*/together", "/api/v1/shop/feed", "/api/v1/shop/blog", "/api/v1/shop/blog/*", "/api/v1/shop/experiments/active", "/api/v1/shop/offers").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/v1/shop/booking/config", "/api/v1/shop/booking/slots", "/api/v1/shop/booking/lookup").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/v1/shop/booking", "/api/v1/shop/booking/cancel").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/v1/shop/affiliate/visit", "/api/v1/marketer/register", "/api/v1/marketer/login", "/api/v1/marketer/logout").permitAll()
                .requestMatchers("/api/v1/marketer/**").hasAuthority("ROLE_MARKETER")
                .requestMatchers(HttpMethod.POST, "/api/v1/shop/cart/quote", "/api/v1/shop/checkout", "/api/v1/shop/track", "/api/v1/shop/track/return", "/api/v1/shop/webhooks/*", "/api/v1/shop/chat", "/api/v1/shop/chat/media", "/api/v1/shop/chat/typing", "/api/v1/shop/carts/snapshot", "/api/v1/shop/experiments/*/event").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/v1/integrations/oauth/*/callback").permitAll()   // platforms send the owner back here; the signed state says who
                .requestMatchers("/api/v1/open/**").permitAll()   // the marketplace API; its account routes check their own X-Open-Token
                .requestMatchers("/api/v1/resume/**").permitAll()   // Elmanassa Resume: its own accounts and token (X-Resume-Token); /me routes check it in the service, /public serves published sites only
                .requestMatchers("/api/v1/chat/meta/webhook", "/api/v1/chat/meta/callback").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/v1/platform/outreach/import/batch").permitAll()   // the scraper; the controller checks its X-Outreach-Token
                .requestMatchers(HttpMethod.POST, "/api/v1/chat/telegram/webhook").permitAll()
                .requestMatchers("/api/v1/chat/x/webhook", "/api/v1/chat/x/callback").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/v1/chat/tiktok/webhook").permitAll()   // TikTok signs each delivery (Tiktok-Signature); the controller checks it
                .requestMatchers(HttpMethod.GET, "/api/v1/chat/tiktok/callback").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/v1/chat/snapchat/callback").permitAll()   // the owner comes back from Snapchat; the signed state says which shop   // the owner comes back from TikTok; the signed state says which shop   // X: CRC check, signed events, and the login coming back   // Telegram repeats our secret in a header; the controller checks it
                .requestMatchers(HttpMethod.POST, "/api/v1/chat/evolution/webhook/*").permitAll()   // Evolution API calls this from inside our network; the secret in the path proves it
                .requestMatchers(HttpMethod.GET, "/api/v1/clinic/public/**", "/api/v1/files/*/content").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/v1/lawyer/public/**").permitAll()
                .requestMatchers("/api/v1/wallet/**").permitAll()   // loyalty cards: the card link carries its secret, Apple's web service sends "ApplePass <token>"; the service checks both
                .requestMatchers(HttpMethod.GET, "/api/v1/shop/loyalty/program").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/v1/shop/loyalty/join", "/api/v1/shop/loyalty/join/code").permitAll()
                // gift cards (online request), the QR waiting line and counter receipts: public pages of the shop; tickets and receipts are reached by unguessable ids
                .requestMatchers(HttpMethod.GET, "/api/v1/shop/gift-cards/options", "/api/v1/shop/queue", "/api/v1/shop/queue/tickets/*", "/api/v1/shop/receipts/*").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/v1/shop/gift-cards/request", "/api/v1/shop/queue/tickets", "/api/v1/shop/queue/tickets/*/cancel", "/api/v1/shop/receipts/*/claim").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/v1/lawyer/public/bookings", "/api/v1/lawyer/public/bookings/track", "/api/v1/lawyer/public/bookings/cancel", "/api/v1/lawyer/public/bookings/request-otp", "/api/v1/lawyer/public/chat", "/api/v1/lawyer/portal/login").permitAll()
                .requestMatchers(HttpMethod.PUT, "/api/v1/files/*/content").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/v1/clinic/webhooks/*", "/api/v1/analytics/collect").permitAll()
                .requestMatchers(HttpMethod.OPTIONS, "/**").permitAll()
                .anyRequest().authenticated())
            .exceptionHandling(e -> e
                .authenticationEntryPoint((req, res, ex) -> {
                    res.setStatus(401);
                    res.setContentType("application/problem+json");
                    res.getWriter().write("{\"status\":401,\"code\":\"UNAUTHENTICATED\",\"message\":\"Authentication required\"}");
                })
                .accessDeniedHandler((req, res, ex) -> {
                    res.setStatus(403);
                    res.setContentType("application/problem+json");
                    res.getWriter().write("{\"status\":403,\"code\":\"FORBIDDEN\",\"message\":\"You do not have permission to do this\"}");
                }))
            .headers(h -> h
                .contentSecurityPolicy(c -> c.policyDirectives("default-src 'none'; frame-ancestors 'none'"))
                .referrerPolicy(r -> r.policy(org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter.ReferrerPolicy.NO_REFERRER))
                .httpStrictTransportSecurity(hs -> hs.includeSubDomains(true).maxAgeInSeconds(31536000))
                .permissionsPolicyHeader(p -> p.policy("camera=(), microphone=(), geolocation=()")))
            .addFilterBefore(new RateLimitFilter(jwt, rateLimitStore, rateLimitEnabled), UsernamePasswordAuthenticationFilter.class)
            .addFilterAfter(tenantFilter, RateLimitFilter.class)
            .addFilterAfter(new JwtAuthFilter(jwt, memberships, rbac, accounts), TenantResolutionFilter.class)
            .addFilterAfter(new ApiKeyFilter(jdbc), JwtAuthFilter.class)
            .addFilterAfter(new PosDeviceFilter(posDevices), ApiKeyFilter.class)
            .addFilterAfter(new MarketerAuthFilter(marketerAccounts), PosDeviceFilter.class)
            .addFilterAfter(new RequestContextFilter(), MarketerAuthFilter.class)
            .addFilterAfter(new com.platform.shared.IdempotencyFilter(jdbc), RequestContextFilter.class);
        return http.build();
    }

    @Bean
    CorsConfigurationSource corsConfigurationSource(@Value("${app.cors.allowed-origins}") String origins) {
        CorsConfiguration c = new CorsConfiguration();
        List<String> list = Arrays.stream(origins.split(",")).map(String::trim).filter(s -> !s.isEmpty()).toList();
        if (list.contains("*")) c.setAllowedOriginPatterns(List.of("*")); else c.setAllowedOrigins(list);
        c.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        c.setAllowedHeaders(List.of("Authorization", "Content-Type", "Idempotency-Key", "X-Forwarded-Host"));
        UrlBasedCorsConfigurationSource s = new UrlBasedCorsConfigurationSource();
        s.registerCorsConfiguration("/**", c);
        return s;
    }
}
