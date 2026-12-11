package com.platform.commerce.loyaltycard;

import com.platform.commerce.StoreContext;
import com.platform.core.auth.LoginThrottle;
import com.platform.shared.ClientInfo;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Duration;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

/** Loyalty cards: the shop's join page, the member's card, the staff scanner and the owner's settings and notifications, plus Apple Wallet's web service. */
@RestController
public class LoyaltyCardController {
    public record JoinCodeReq(String phone) {}
    public record JoinReq(String name, String phone, String code, Boolean marketing, String ref, Integer birthMonth, Integer birthDay) {
        LoyaltyCardService.Profile profile() { return new LoyaltyCardService.Profile(name, ref, birthMonth, birthDay); }
    }
    public record BirthdayReq(Integer month, Integer day) {}
    public record MarketingReq(Boolean ok) {}
    public record WebPushReq(String endpoint, String p256dh, String auth) {}
    public record CampaignReq(String message, String target) {}
    public record AppleRegisterReq(String pushToken) {}

    private static final String MANAGE = "hasAuthority('growth.manage')";
    private static final String SCAN = "hasAnyAuthority('loyalty.scan', 'growth.manage')";
    private static final String READ = "hasAnyAuthority('loyalty.read', 'loyalty.scan', 'growth.manage')";

    private final LoyaltyCardService cards;
    private final GiftCardService gifts;
    private final AppleKeys appleKeys;
    private final LoginThrottle throttle;

    public LoyaltyCardController(LoyaltyCardService cards, GiftCardService gifts, AppleKeys appleKeys, LoginThrottle throttle) {
        this.cards = cards;
        this.gifts = gifts;
        this.appleKeys = appleKeys;
        this.throttle = throttle;
    }

    private static UUID user(Authentication a) { return (UUID) a.getPrincipal(); }

    // ---- the shop's join page ---------------------------------------------------------------------------------------

    @GetMapping("/api/v1/shop/loyalty/program")
    public Map<String, Object> program() { return cards.program(StoreContext.tenantId()); }

    @PostMapping("/api/v1/shop/loyalty/join/code")
    public Map<String, Object> joinCode(@RequestBody JoinCodeReq r, HttpServletRequest req) {
        throttle.check("loyalty-code|" + ClientInfo.ip(req), 8, Duration.ofMinutes(30));
        return cards.sendJoinCode(StoreContext.openTenantId(), r.phone(), ClientInfo.ip(req));
    }

    @PostMapping("/api/v1/shop/loyalty/join")
    public Map<String, Object> join(@RequestBody JoinReq r, HttpServletRequest req) {
        throttle.check("loyalty-join|" + ClientInfo.ip(req), 20, Duration.ofMinutes(30));
        return cards.join(StoreContext.openTenantId(), r.profile(), r.phone(), r.code(), Boolean.TRUE.equals(r.marketing()));
    }

    // ---- digital receipts (the QR printed on a counter receipt) ---------------------------------------------------------

    @GetMapping("/api/v1/shop/receipts/{orderId}")
    public Map<String, Object> receipt(@PathVariable UUID orderId) { return cards.receipt(StoreContext.openTenantId(), orderId); }

    @PostMapping("/api/v1/shop/receipts/{orderId}/claim")
    public Map<String, Object> claimReceipt(@PathVariable UUID orderId, @RequestBody JoinReq r, HttpServletRequest req) {
        throttle.check("loyalty-join|" + ClientInfo.ip(req), 20, Duration.ofMinutes(30));
        return cards.claimReceipt(StoreContext.openTenantId(), orderId, r.profile(), r.phone(), r.code(), Boolean.TRUE.equals(r.marketing()));
    }

    @PostMapping("/api/v1/shop/loyalty/join/me")
    @PreAuthorize("hasRole('CUSTOMER')")
    public Map<String, Object> joinMe(@RequestBody(required = false) MarketingReq r, Authentication a) {
        return cards.joinVerified(StoreContext.openTenantId(), user(a), r != null && Boolean.TRUE.equals(r.ok()));
    }

    // ---- the member's card (any host: the link carries the card's secret) --------------------------------------------

    @GetMapping("/api/v1/wallet/cards/{serial}")
    public Map<String, Object> card(@PathVariable UUID serial, @RequestParam("t") String token) { return cards.card(serial, token); }

    @PutMapping("/api/v1/wallet/cards/{serial}/marketing")
    public Map<String, Object> marketing(@PathVariable UUID serial, @RequestParam("t") String token, @RequestBody MarketingReq r) { return cards.setMarketing(serial, token, Boolean.TRUE.equals(r.ok())); }

    @PutMapping("/api/v1/wallet/cards/{serial}/birthday")
    public Map<String, Object> birthday(@PathVariable UUID serial, @RequestParam("t") String token, @RequestBody BirthdayReq r) {
        if (r.month() == null || r.day() == null) throw com.platform.shared.BusinessException.badRequest("VALIDATION_ERROR", "Choose the day and month");
        return cards.setBirthday(serial, token, r.month(), r.day());
    }

    @GetMapping("/api/v1/wallet/web-push/key")
    public Map<String, Object> webPushKey() {
        String k = cards.webPushKey();
        if (k.isEmpty()) throw com.platform.shared.BusinessException.notFound("WEBPUSH_OFF", "Browser notifications are not set up");
        return Map.of("key", k);
    }

    @PutMapping("/api/v1/wallet/cards/{serial}/web-push")
    public Map<String, Object> webPushOn(@PathVariable UUID serial, @RequestParam("t") String token, @RequestBody WebPushReq r) { return cards.subscribeWebPush(serial, token, r.endpoint(), r.p256dh(), r.auth()); }

    @DeleteMapping("/api/v1/wallet/cards/{serial}/web-push")
    public ResponseEntity<Void> webPushOff(@PathVariable UUID serial, @RequestParam("t") String token, @RequestParam String endpoint) { cards.unsubscribeWebPush(serial, token, endpoint); return ResponseEntity.noContent().build(); }

    @GetMapping("/api/v1/wallet/cards/{serial}/apple")
    public ResponseEntity<byte[]> appleDownload(@PathVariable UUID serial, @RequestParam("t") String token) { return pkpass(serial, token); }

    @GetMapping("/api/v1/wallet/logos/{tenantId}.png")
    public ResponseEntity<byte[]> logo(@PathVariable UUID tenantId) {
        return ResponseEntity.ok().contentType(MediaType.IMAGE_PNG).cacheControl(CacheControl.maxAge(Duration.ofHours(6)).cachePublic()).body(cards.logoPng(tenantId));
    }

    private ResponseEntity<byte[]> pkpass(UUID serial, String token) {
        boolean gift = cards.pass(serial).map(p -> "gift".equals(p.kind())).orElse(false);
        byte[] body = gift ? gifts.applePass(serial, token) : cards.applePass(serial, token);
        return ResponseEntity.ok().contentType(MediaType.parseMediaType("application/vnd.apple.pkpass"))
                .header("Content-Disposition", "attachment; filename=\"card.pkpass\"")
                .header("Last-Modified", DateTimeFormatter.RFC_1123_DATE_TIME.format(cards.lastUpdated(serial).atOffset(ZoneOffset.UTC)))
                .cacheControl(CacheControl.noStore()).body(body);
    }

    // ---- Apple Wallet's web service (developer.apple.com/documentation/walletpasses/adding-a-web-service-to-update-passes) ----

    private static String appleToken(String header) { return header != null && header.startsWith("ApplePass ") ? header.substring("ApplePass ".length()).trim() : null; }

    @PostMapping("/api/v1/wallet/apple/v1/devices/{deviceId}/registrations/{passTypeId}/{serial}")
    public ResponseEntity<Void> appleRegister(@PathVariable String deviceId, @PathVariable String passTypeId, @PathVariable UUID serial,
                                              @RequestHeader(value = "Authorization", required = false) String auth, @RequestBody AppleRegisterReq r) {
        try { return ResponseEntity.status(cards.registerDevice(serial, appleToken(auth), deviceId, r.pushToken()) ? HttpStatus.CREATED : HttpStatus.OK).build(); }
        catch (com.platform.shared.BusinessException e) { return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build(); }
    }

    @DeleteMapping("/api/v1/wallet/apple/v1/devices/{deviceId}/registrations/{passTypeId}/{serial}")
    public ResponseEntity<Void> appleUnregister(@PathVariable String deviceId, @PathVariable String passTypeId, @PathVariable UUID serial, @RequestHeader(value = "Authorization", required = false) String auth) {
        try { cards.unregisterDevice(serial, appleToken(auth), deviceId); return ResponseEntity.ok().build(); }
        catch (com.platform.shared.BusinessException e) { return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build(); }
    }

    @GetMapping("/api/v1/wallet/apple/v1/devices/{deviceId}/registrations/{passTypeId}")
    public ResponseEntity<Map<String, Object>> appleUpdated(@PathVariable String deviceId, @PathVariable String passTypeId, @RequestParam(required = false) String passesUpdatedSince) {
        var m = cards.updatedSerials(deviceId, passesUpdatedSince);
        return m == null ? ResponseEntity.noContent().build() : ResponseEntity.ok(m);
    }

    @GetMapping("/api/v1/wallet/apple/v1/passes/{passTypeId}/{serial}")
    public ResponseEntity<byte[]> appleLatest(@PathVariable String passTypeId, @PathVariable UUID serial, @RequestHeader(value = "Authorization", required = false) String auth) {
        try { return pkpass(serial, appleToken(auth)); }
        catch (com.platform.shared.BusinessException e) { return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build(); }
    }

    @PostMapping("/api/v1/wallet/apple/v1/log")
    public ResponseEntity<Void> appleLog(@RequestBody(required = false) Map<String, Object> logs) {
        if (logs != null) org.slf4j.LoggerFactory.getLogger(LoyaltyCardController.class).info("Apple Wallet log: {}", String.valueOf(logs.get("logs")));
        return ResponseEntity.ok().build();
    }

    // ---- the dashboard ---------------------------------------------------------------------------------------------------

    @GetMapping("/api/v1/store/loyalty/card")
    @PreAuthorize(MANAGE)
    public Map<String, Object> adminCard() { return cards.adminCard(StoreContext.tenantId()); }

    @PutMapping("/api/v1/store/loyalty/card")
    @PreAuthorize(MANAGE)
    public Map<String, Object> saveCard(@RequestBody LoyaltyCardService.CardReq r, Authentication a) { return cards.saveCard(StoreContext.tenantId(), user(a), r); }

    @GetMapping("/api/v1/store/loyalty/members")
    @PreAuthorize(READ)
    public Map<String, Object> members(@RequestParam(required = false) String q, @RequestParam(defaultValue = "50") int limit, @RequestParam(defaultValue = "0") int offset) {
        return cards.members(StoreContext.tenantId(), q, limit, offset);
    }

    @GetMapping("/api/v1/store/loyalty/lookup")
    @PreAuthorize(SCAN)
    public Map<String, Object> lookup(@RequestParam String code) { return cards.lookup(StoreContext.tenantId(), code); }

    @PostMapping("/api/v1/store/loyalty/scan")
    @PreAuthorize(SCAN)
    public Map<String, Object> scan(@RequestBody LoyaltyCardService.ScanReq r, Authentication a) { return cards.scan(StoreContext.tenantId(), user(a), r); }

    @GetMapping("/api/v1/store/loyalty/campaigns")
    @PreAuthorize(MANAGE)
    public List<Map<String, Object>> campaigns() { return cards.campaigns(StoreContext.tenantId()); }

    @PostMapping("/api/v1/store/loyalty/campaigns")
    @PreAuthorize(MANAGE)
    public Map<String, Object> campaign(@RequestBody CampaignReq r, Authentication a) { return cards.campaign(StoreContext.tenantId(), user(a), r.message(), r.target()); }

    @GetMapping("/api/v1/store/loyalty/audience")
    @PreAuthorize(MANAGE)
    public Map<String, Object> audience(@RequestParam(required = false) String target) { return cards.audience(StoreContext.tenantId(), target); }

    // ---- the shop's own Apple developer certificate --------------------------------------------------------------------

    @GetMapping("/api/v1/store/loyalty/apple")
    @PreAuthorize(MANAGE)
    public Map<String, Object> appleStatus() { return appleKeys.status(StoreContext.tenantId()); }

    @PostMapping(value = "/api/v1/store/loyalty/apple", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize(MANAGE)
    public Map<String, Object> appleSave(@RequestParam("p12") MultipartFile p12, @RequestParam(value = "password", required = false) String password,
                                         @RequestParam(value = "wwdr", required = false) MultipartFile wwdr, Authentication a) throws java.io.IOException {
        UUID t = StoreContext.tenantId();
        var out = appleKeys.save(t, user(a), p12.getBytes(), password, wwdr == null || wwdr.isEmpty() ? null : wwdr.getBytes());
        cards.refreshAllLater(t);
        return out;
    }

    @DeleteMapping("/api/v1/store/loyalty/apple")
    @PreAuthorize(MANAGE)
    public Map<String, Object> appleRemove(Authentication a) { return appleKeys.remove(StoreContext.tenantId(), user(a)); }
}
