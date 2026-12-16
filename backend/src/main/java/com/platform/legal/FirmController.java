package com.platform.legal;

import com.platform.core.user.StaffService;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

/** The owner's office tools: the lawyers of the office, and handing cases, clients and appointments to them. */
@RestController
@RequestMapping("/api/v1/lawyer")
@PreAuthorize("hasAuthority('legal.firm.manage')")
public class FirmController {
    private final FirmService firm;
    private final LegalCaseService cases;
    private final LegalBookingService bookings;
    private final LegalProfileService profiles;

    public FirmController(FirmService firm, LegalCaseService cases, LegalBookingService bookings, LegalProfileService profiles) {
        this.firm = firm; this.cases = cases; this.bookings = bookings; this.profiles = profiles;
    }

    private static UUID t() { return LegalContext.tenantId(); }

    public record AddLawyer(String firstName, String lastName, String phone, String money) {}
    public record MoneyReq(String money) {}
    public record Ids(List<UUID> userIds) {}
    public record One(UUID userId) {}

    @GetMapping("/firm/lawyers")
    public List<Map<String, Object>> lawyers() { return firm.lawyers(t()); }

    @GetMapping("/firm/status")
    public Map<String, Object> status() { return firm.status(t()); }

    @PostMapping("/firm/lawyers")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> add(@RequestBody AddLawyer r, org.springframework.security.core.Authentication a) {
        var added = firm.add(t(), (UUID) a.getPrincipal(), r.firstName(), r.lastName(), r.phone(), r.money());
        StaffService.Invited inv = added.invited();
        String office = String.valueOf(profiles.profile(t()).getOrDefault("displayName", ""));
        boolean sent = firm.sendPin(t(), r.phone(), r.firstName(), inv.activationPin(), office);
        Map<String, Object> out = new java.util.LinkedHashMap<>();
        out.put("userId", inv.userId());
        out.put("activationPin", inv.activationPin());
        out.put("sentOnWhatsApp", sent);
        out.put("seatCharge", added.seatCharge());   // what the days left of this period cost for the new lawyer (null in the free month)
        return out;
    }

    @PutMapping("/firm/lawyers/{userId}")
    public Map<String, String> setMoney(@PathVariable UUID userId, @RequestBody MoneyReq r, org.springframework.security.core.Authentication a) { return firm.setMoney(t(), (UUID) a.getPrincipal(), userId, r.money()); }

    @DeleteMapping("/firm/lawyers/{userId}")
    public Map<String, Object> remove(@PathVariable UUID userId, org.springframework.security.core.Authentication a) { return firm.remove(t(), (UUID) a.getPrincipal(), userId); }

    @PostMapping("/firm/lawyers/{userId}/pin")
    public Map<String, Object> pin(@PathVariable UUID userId, org.springframework.security.core.Authentication a) {
        String pin = firm.newPin(t(), (UUID) a.getPrincipal(), userId);
        return Map.of("activationPin", pin, "sentOnWhatsApp", firm.sendPinTo(t(), userId, pin));
    }

    // ---- hand work over ----------------------------------------------------------------------------------------------
    @PutMapping("/cases/{id}/lawyers")
    public List<Map<String, Object>> caseLawyers(@PathVariable UUID id, @RequestBody Ids r) { cases.requireCase(t(), id); return cases.setCaseLawyers(t(), id, r.userIds()); }

    @PutMapping("/clients/{id}/lawyers")
    public List<Map<String, Object>> clientLawyers(@PathVariable UUID id, @RequestBody Ids r) { cases.client(t(), id); return cases.setClientLawyers(t(), id, r.userIds()); }

    @PutMapping("/bookings/{id}/lawyer")
    public Map<String, Object> bookingLawyer(@PathVariable UUID id, @RequestBody One r) { bookings.assignBooking(t(), id, r.userId()); return Map.of("ok", true); }
}
