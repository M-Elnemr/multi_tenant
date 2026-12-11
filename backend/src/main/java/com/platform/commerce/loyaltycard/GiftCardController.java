package com.platform.commerce.loyaltycard;

import com.platform.commerce.StoreContext;
import com.platform.core.auth.LoginThrottle;
import com.platform.shared.ClientInfo;
import jakarta.servlet.http.HttpServletRequest;
import java.math.BigDecimal;
import java.time.Duration;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

/** Gift cards (website request, holder's card, counter sale and spending) and the QR waiting line. */
@RestController
public class GiftCardController {
    public record CouponReq(BigDecimal amount) {}
    public record StatusReq(String status) {}

    private static final String GIFT = "hasAnyAuthority('giftcards.manage', 'growth.manage')";
    private static final String QUEUE = "hasAnyAuthority('queue.manage', 'growth.manage')";

    private final GiftCardService gifts;
    private final QueueService queue;
    private final LoginThrottle throttle;

    public GiftCardController(GiftCardService gifts, QueueService queue, LoginThrottle throttle) {
        this.gifts = gifts;
        this.queue = queue;
        this.throttle = throttle;
    }

    private static UUID user(Authentication a) { return (UUID) a.getPrincipal(); }

    // ---- gift cards: the website and the holder ------------------------------------------------------------------------

    @GetMapping("/api/v1/shop/gift-cards/options")
    public Map<String, Object> options() { return gifts.options(StoreContext.openTenantId()); }

    @PostMapping("/api/v1/shop/gift-cards/request")
    public Map<String, Object> request(@RequestBody GiftCardService.RequestReq r, HttpServletRequest req) {
        throttle.check("gift-request|" + ClientInfo.ip(req), 6, Duration.ofHours(1));
        return gifts.request(StoreContext.openTenantId(), r);
    }

    @GetMapping("/api/v1/wallet/gifts/{serial}")
    public Map<String, Object> card(@PathVariable UUID serial, @RequestParam("t") String token) { return gifts.card(serial, token); }

    @PostMapping("/api/v1/wallet/gifts/{serial}/coupon")
    public Map<String, Object> coupon(@PathVariable UUID serial, @RequestParam("t") String token, @RequestBody CouponReq r) { return gifts.coupon(serial, token, r.amount()); }

    @GetMapping("/api/v1/wallet/gifts/{serial}/apple")
    public ResponseEntity<byte[]> apple(@PathVariable UUID serial, @RequestParam("t") String token) {
        return ResponseEntity.ok().contentType(MediaType.parseMediaType("application/vnd.apple.pkpass")).header("Content-Disposition", "attachment; filename=\"gift.pkpass\"")
                .cacheControl(CacheControl.noStore()).body(gifts.applePass(serial, token));
    }

    // ---- gift cards: the dashboard -----------------------------------------------------------------------------------------

    @GetMapping("/api/v1/store/gift-cards")
    @PreAuthorize(GIFT)
    public Map<String, Object> list(@RequestParam(required = false) String status, @RequestParam(required = false) String q) { return gifts.list(StoreContext.tenantId(), status, q); }

    @PostMapping("/api/v1/store/gift-cards")
    @PreAuthorize(GIFT)
    public Map<String, Object> issue(@RequestBody GiftCardService.IssueReq r, Authentication a) { return gifts.issue(StoreContext.tenantId(), user(a), r); }

    @PostMapping("/api/v1/store/gift-cards/{id}/activate")
    @PreAuthorize(GIFT)
    public Map<String, Object> activate(@PathVariable UUID id, Authentication a) { return gifts.activate(StoreContext.tenantId(), user(a), id); }

    @PostMapping("/api/v1/store/gift-cards/{id}/void")
    @PreAuthorize(GIFT)
    public Map<String, Object> voidCard(@PathVariable UUID id, Authentication a) { return gifts.voidCard(StoreContext.tenantId(), user(a), id); }

    @GetMapping("/api/v1/store/gift-cards/lookup")
    @PreAuthorize(GIFT)
    public Map<String, Object> lookup(@RequestParam String code) { return gifts.lookup(StoreContext.tenantId(), code); }

    @PostMapping("/api/v1/store/gift-cards/spend")
    @PreAuthorize(GIFT)
    public Map<String, Object> spend(@RequestBody GiftCardService.SpendReq r, Authentication a) { return gifts.spend(StoreContext.tenantId(), user(a), r); }

    // ---- the waiting line -------------------------------------------------------------------------------------------------

    @GetMapping("/api/v1/shop/queue")
    public Map<String, Object> queueStatus() { return queue.status(StoreContext.openTenantId()); }

    @PostMapping("/api/v1/shop/queue/tickets")
    public Map<String, Object> take(@RequestBody QueueService.TakeReq r, HttpServletRequest req) {
        throttle.check("queue-take|" + ClientInfo.ip(req), 10, Duration.ofHours(1));
        return queue.take(StoreContext.openTenantId(), r);
    }

    @GetMapping("/api/v1/shop/queue/tickets/{id}")
    public Map<String, Object> ticket(@PathVariable UUID id, @RequestParam("t") String token) { return queue.ticket(StoreContext.openTenantId(), id, token); }

    @PostMapping("/api/v1/shop/queue/tickets/{id}/cancel")
    public Map<String, Object> cancel(@PathVariable UUID id, @RequestParam("t") String token) { return queue.cancel(StoreContext.openTenantId(), id, token); }

    @GetMapping("/api/v1/store/queue")
    @PreAuthorize(QUEUE)
    public Map<String, Object> board() { return queue.board(StoreContext.tenantId()); }

    @PutMapping("/api/v1/store/queue/settings")
    @PreAuthorize(QUEUE)
    public Map<String, Object> settings(@RequestBody QueueService.SettingsReq r, Authentication a) { return queue.saveSettings(StoreContext.tenantId(), user(a), r); }

    @PostMapping("/api/v1/store/queue/next")
    @PreAuthorize(QUEUE)
    public Map<String, Object> next() { return queue.callNext(StoreContext.tenantId()); }

    @PutMapping("/api/v1/store/queue/tickets/{id}")
    @PreAuthorize(QUEUE)
    public Map<String, Object> status(@PathVariable UUID id, @RequestBody StatusReq r) { return queue.setStatus(StoreContext.tenantId(), id, r.status()); }

    @PostMapping("/api/v1/store/queue/walk-in")
    @PreAuthorize(QUEUE)
    public Map<String, Object> walkIn(@RequestBody QueueService.TakeReq r) { return queue.addWalkIn(StoreContext.tenantId(), r); }
}
