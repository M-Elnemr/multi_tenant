package com.platform.core.onboarding;

import com.platform.core.auth.TokenResponse;
import com.platform.core.tenant.TenantType;
import com.platform.shared.ClientInfo;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/onboarding")
public class OnboardingController {
    private final OnboardingService service;
    private final OnboardingVerification verification;

    private final com.platform.shared.PlatformProperties props;

    public OnboardingController(OnboardingService service, OnboardingVerification verification, com.platform.shared.PlatformProperties props) { this.service = service; this.verification = verification; this.props = props; }

    public record CreateTenantRequest(
            @NotNull TenantType type,
            @NotBlank @Size(max = 200) String name,
            @NotBlank String slug,
            @NotBlank @Size(max = 100) String ownerFirstName,
            @Size(max = 100) String ownerLastName,
            @NotBlank String phone,
            String email,
            @NotBlank String password,
            String locale,
            java.util.List<String> categories,
            @Size(max = 100) String otherCategory,
            @Size(max = 12) String code) {}

    public record SendCodeRequest(@NotBlank String phone) {}

    /** What sign-up should show: whether the owner must confirm the number with a WhatsApp code (only while the platform number is linked). */
    @GetMapping("/config")
    public Map<String, Object> config() { return Map.of("phoneVerifyEnabled", verification.enabled(), "codeLength", OnboardingVerification.LENGTH); }

    /** Sends the four-digit code to the WhatsApp number (also the login number). {@code verification: UNAVAILABLE} means: skip the code step. */
    @PostMapping("/phone/send")
    public OnboardingVerification.SendResult sendCode(@Valid @RequestBody SendCodeRequest r, HttpServletRequest req) { return verification.send(r.phone(), ClientInfo.ip(req), props.isLawyerHost(req.getServerName())); }

    /** Live slug check for the signup wizard. */
    @GetMapping("/slug-available")
    public Map<String, Object> slugAvailable(@RequestParam String slug) {
        return Map.of("slug", slug.trim().toLowerCase(), "available", service.slugAvailable(slug));
    }

    /** Specialties for clinics / categories for shops, for the signup form. Public. */
    @GetMapping("/categories")
    public java.util.List<Map<String, Object>> categories(@RequestParam TenantType type) {
        return service.categories(type);
    }

    @PostMapping("/tenants")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> create(@Valid @RequestBody CreateTenantRequest r,
                                      @RequestHeader(value = "Idempotency-Key", required = false) String key,
                                      HttpServletRequest req) {
        // while the platform WhatsApp number is linked the owner must give the code; a retry with the same Idempotency-Key (double tap) needs none
        java.util.UUID otpId = null;
        if (!service.isReplay(key) && verification.enabled() && !verification.phoneExists(com.platform.shared.PhoneNormalizer.normalize(r.phone()))) otpId = verification.verify(r.phone(), r.code());   // an existing account proves the number with its password instead
        OnboardingService.Result res;
        try {
            res = service.onboard(new OnboardingService.Command(r.type(), r.name(), r.slug(), r.ownerFirstName(),
                    r.ownerLastName(), r.phone(), r.email(), r.password(), r.locale(), r.categories(), r.otherCategory()), key, ClientInfo.ip(req), req.getHeader("User-Agent"), otpId != null);
        } catch (RuntimeException e) {
            if (otpId != null) verification.release(otpId);   // the address was taken, the password too weak...: the code works again
            throw e;
        }
        Map<String, Object> tenant = new LinkedHashMap<>();
        tenant.put("id", res.tenant().getId());
        tenant.put("slug", res.tenant().getSlug());
        tenant.put("name", res.tenant().getName());
        tenant.put("type", res.tenant().getTenantType());
        tenant.put("status", res.tenant().getStatus());
        tenant.put("trialEndsAt", res.tenant().getTrialEndsAt());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("tenant", tenant);
        out.put("host", res.tenant() == null ? null : res.domain() != null ? res.domain().getHost() : null);
        out.put("replay", res.replay());
        TokenResponse t = res.tokens();
        out.put("tokens", t);
        return out;
    }
}
