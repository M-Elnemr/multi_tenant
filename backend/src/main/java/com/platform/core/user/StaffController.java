package com.platform.core.user;

import com.platform.shared.TenantContext;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/tenant/members")
@PreAuthorize("hasAuthority('staff.manage')")
public class StaffController {
    private final StaffService staff;
    private final StaffInvites invites;

    public StaffController(StaffService staff, StaffInvites invites) { this.staff = staff; this.invites = invites; }

    public record InviteRequest(@NotBlank String firstName, String lastName, @NotBlank String phone, String email, String role, Map<String, String> access) {}

    public record AccessRequest(Map<String, String> access) {}

    @org.springframework.web.bind.annotation.GetMapping
    public java.util.List<Map<String, Object>> list() { return staff.list(TenantContext.require().id()); }

    @org.springframework.web.bind.annotation.DeleteMapping("/{userId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void remove(@PathVariable UUID userId, Authentication a) { staff.remove((UUID) a.getPrincipal(), userId); }

    /** Creates the member and returns the one-time activation PIN to hand to them (shown only once). */
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> invite(@Valid @RequestBody InviteRequest r, Authentication a) {
        var inv = staff.invite((UUID) a.getPrincipal(), r.firstName(), r.lastName(), r.phone(), r.email(), r.role(), r.access());
        Map<String, Object> out = new java.util.LinkedHashMap<>();
        out.put("userId", inv.userId());
        out.put("membershipId", inv.membershipId());
        out.put("needsActivation", inv.needsActivation());
        out.put("activationPin", inv.activationPin());
        out.put("sentOnWhatsApp", invites.sendOnWhatsApp(TenantContext.require().id(), r.phone(), r.firstName(), inv.activationPin()));
        return out;
    }

    @org.springframework.web.bind.annotation.PutMapping("/{userId}/access")
    public Map<String, String> setAccess(@PathVariable UUID userId, @RequestBody AccessRequest r, Authentication a) {
        return staff.setAccess((UUID) a.getPrincipal(), userId, r.access());
    }

    /** The screens an owner can allow for this business, and whether each can be written (reports are read only). */
    @org.springframework.web.bind.annotation.GetMapping("/screens")
    public java.util.List<Map<String, Object>> screens() {
        return com.platform.core.rbac.ScreenCatalog.screens(TenantContext.require().type()).stream()
                .map(s -> Map.<String, Object>of("key", s.key(), "writable", !s.write().isEmpty(), "type", TenantContext.require().type())).toList();
    }

    @PostMapping("/{userId}/activation-pin")
    public Map<String, Object> reissue(@PathVariable UUID userId, Authentication a) {
        UUID tenant = TenantContext.require().id();
        String pin = staff.reissuePin((UUID) a.getPrincipal(), userId);
        return Map.of("activationPin", pin, "sentOnWhatsApp", invites.sendOnWhatsApp(tenant, userId, pin));
    }
}
