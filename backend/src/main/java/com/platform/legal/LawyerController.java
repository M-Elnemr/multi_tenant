package com.platform.legal;

import com.platform.shared.Page;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

/** The lawyer's dashboard API: profile/website, services, hours, bookings, schedule, clients, cases, finance and search. */
@RestController
@RequestMapping("/api/v1/lawyer")
public class LawyerController {
    private final LegalProfileService profiles;
    private final LegalCaseService cases;
    private final LegalBookingService bookings;
    private final LegalPortalService portal;
    private final com.platform.chat.EvolutionService evolution;
    private final LegalReminders reminders;
    private final LegalWhatsApp whatsapp;
    private final LegalBot bot;
    private final com.platform.chat.MetaChannelService meta;
    private final com.platform.chat.MetaOAuthService oauth;
    private final com.platform.chat.CommentService comments;
    private final com.platform.marketing.PostLibraryService library;
    private final LegalClientPortalExtras portalExtras;

    public LawyerController(LegalProfileService profiles, LegalCaseService cases, LegalBookingService bookings, LegalPortalService portal,
                            com.platform.chat.EvolutionService evolution, LegalReminders reminders, LegalWhatsApp whatsapp, LegalBot bot,
                            com.platform.chat.MetaChannelService meta, com.platform.chat.MetaOAuthService oauth, com.platform.chat.CommentService comments,
                            com.platform.marketing.PostLibraryService library, LegalClientPortalExtras portalExtras) {
        this.profiles = profiles;
        this.cases = cases;
        this.bookings = bookings;
        this.portal = portal;
        this.evolution = evolution;
        this.reminders = reminders;
        this.whatsapp = whatsapp;
        this.bot = bot;
        this.meta = meta;
        this.oauth = oauth;
        this.comments = comments;
        this.library = library;
        this.portalExtras = portalExtras;
    }

    private static UUID user(Authentication a) { return (UUID) a.getPrincipal(); }
    private static UUID t() { return LegalContext.tenantId(); }

    // ---- home, search ------------------------------------------------------------------------------------------
    @GetMapping("/overview")
    @PreAuthorize("hasAuthority('legal.case.read') or hasAuthority('legal.schedule.read') or hasAuthority('legal.booking.read')")
    public Map<String, Object> overview() { return cases.overview(t()); }

    @GetMapping("/search")
    @PreAuthorize("hasAuthority('legal.case.read') or hasAuthority('legal.client.read')")
    public Map<String, Object> search(@RequestParam String q) { return cases.search(t(), q); }

    @GetMapping("/meta")
    public Map<String, Object> meta() {
        return Map.of("caseTypes", LegalCaseService.CASE_TYPES.stream().sorted().toList(), "practiceAreas", LegalProfileService.areaCatalog());
    }

    // ---- profile & website ---------------------------------------------------------------------------------------
    @GetMapping("/profile")
    @PreAuthorize("hasAnyAuthority('settings.read','settings.manage','legal.website.read','legal.website.manage','legal.start.read','legal.start.manage','legal.channels.read','legal.channels.manage','legal.services.read','legal.whatsapp.read','legal.whatsapp.manage')")
    public Map<String, Object> profile() { return profiles.profile(t()); }

    @PatchMapping("/profile")
    @PreAuthorize("hasAnyAuthority('settings.manage','legal.website.manage','legal.start.manage','legal.whatsapp.manage','legal.channels.manage')")
    public Map<String, Object> updateProfile(@RequestBody Map<String, Object> body, Authentication a) { return profiles.update(t(), user(a), body); }

    @GetMapping("/services")
    @PreAuthorize("hasAnyAuthority('settings.read','settings.manage','legal.booking.read','legal.services.read','legal.services.manage','legal.start.read','legal.start.manage')")
    public List<Map<String, Object>> services() { return profiles.services(t(), false); }

    @PostMapping("/services")
    @PreAuthorize("hasAnyAuthority('settings.manage','legal.services.manage','legal.start.manage')")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> createService(@RequestBody LegalProfileService.ServiceReq r, Authentication a) { return profiles.createService(t(), user(a), r); }

    @PutMapping("/services/{id}")
    @PreAuthorize("hasAnyAuthority('settings.manage','legal.services.manage','legal.start.manage')")
    public Map<String, Object> updateService(@PathVariable UUID id, @RequestBody LegalProfileService.ServiceReq r, Authentication a) { return profiles.updateService(t(), user(a), id, r); }

    @DeleteMapping("/services/{id}")
    @PreAuthorize("hasAnyAuthority('settings.manage','legal.services.manage','legal.start.manage')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteService(@PathVariable UUID id, Authentication a) { profiles.deleteService(t(), user(a), id); }

    @GetMapping("/hours")
    @PreAuthorize("hasAnyAuthority('legal.schedule.read','settings.read','legal.start.read','legal.start.manage')")
    public Map<String, Object> hours() { return Map.of("hours", profiles.hours(t()), "timeOff", profiles.timeOff(t())); }

    public record HoursPut(List<LegalProfileService.HourReq> hours) {}

    @PutMapping("/hours")
    @PreAuthorize("hasAnyAuthority('legal.schedule.manage','settings.manage','legal.start.manage')")
    public List<Map<String, Object>> setHours(@RequestBody HoursPut r, Authentication a) { return profiles.setHours(t(), user(a), r.hours()); }

    @PostMapping("/time-off")
    @PreAuthorize("hasAnyAuthority('legal.schedule.manage','settings.manage','legal.start.manage')")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> addTimeOff(@RequestBody LegalProfileService.TimeOffReq r, Authentication a) { return profiles.addTimeOff(t(), user(a), r); }

    @DeleteMapping("/time-off/{id}")
    @PreAuthorize("hasAnyAuthority('legal.schedule.manage','settings.manage','legal.start.manage')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteTimeOff(@PathVariable UUID id) { profiles.deleteTimeOff(t(), id); }

    // ---- bookings ------------------------------------------------------------------------------------------------
    @GetMapping("/bookings")
    @PreAuthorize("hasAuthority('legal.booking.read')")
    public Map<String, Object> bookings(@RequestParam(required = false) String status, @RequestParam(required = false) String q, @RequestParam(required = false) LocalDate from,
                                        @RequestParam(required = false) LocalDate to, @RequestParam(defaultValue = "false") boolean upcoming,
                                        @RequestParam(required = false) Integer page, @RequestParam(required = false) Integer pageSize) {
        return bookings.list(t(), Page.of(page, pageSize), status, q, from, to, upcoming);
    }

    public record StaffBooking(UUID serviceId, java.time.Instant startsAt, String name, String phone, String topic, UUID caseId) {}

    @PostMapping("/bookings")
    @PreAuthorize("hasAuthority('legal.booking.manage')")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> createBooking(@RequestBody StaffBooking r, Authentication a) {
        return bookings.createByStaff(t(), user(a), new LegalBookingService.BookingReq(r.serviceId(), r.startsAt(), r.name(), r.phone(), r.topic()), r.caseId());
    }

    @PutMapping("/bookings/{id}")
    @PreAuthorize("hasAuthority('legal.booking.manage')")
    public Map<String, Object> decide(@PathVariable UUID id, @RequestBody LegalBookingService.DecisionReq r, Authentication a) { return bookings.decide(t(), user(a), id, r); }

    /** One tap: the booking's guest becomes a client (matched by phone, never duplicated) without approving the booking. */
    @PostMapping("/bookings/{id}/convert-client")
    @PreAuthorize("hasAuthority('legal.booking.manage') and hasAuthority('legal.client.manage')")
    public Map<String, Object> convertClient(@PathVariable UUID id, Authentication a) { return bookings.convertToClient(t(), user(a), id); }

    @GetMapping("/slots")
    @PreAuthorize("hasAuthority('legal.booking.read') or hasAuthority('legal.schedule.read')")
    public List<java.time.Instant> slots(@RequestParam(required = false) UUID serviceId, @RequestParam LocalDate date) { return bookings.slots(t(), serviceId, date, false); }

    // ---- schedule ------------------------------------------------------------------------------------------------
    @GetMapping("/schedule")
    @PreAuthorize("hasAuthority('legal.schedule.read')")
    public List<Map<String, Object>> schedule(@RequestParam(required = false) LocalDate from, @RequestParam(required = false) LocalDate to) { return bookings.schedule(t(), from, to); }

    @PostMapping("/schedule/notes")
    @PreAuthorize("hasAuthority('legal.schedule.manage')")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> addNote(@RequestBody LegalBookingService.NoteReq r, Authentication a) { return bookings.addNote(t(), user(a), r); }

    @PutMapping("/schedule/notes/{id}")
    @PreAuthorize("hasAuthority('legal.schedule.manage')")
    public Map<String, Object> updateNote(@PathVariable UUID id, @RequestBody LegalBookingService.NoteReq r, Authentication a) { bookings.updateNote(t(), user(a), id, r); return Map.of("ok", true); }

    @DeleteMapping("/schedule/notes/{id}")
    @PreAuthorize("hasAuthority('legal.schedule.manage')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteNote(@PathVariable UUID id) { bookings.deleteNote(t(), id); }

    @PostMapping("/schedule/steps")
    @PreAuthorize("hasAuthority('legal.schedule.manage') and hasAuthority('legal.case.manage')")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> addStepFromSchedule(@RequestBody LegalBookingService.StepFromScheduleReq r, Authentication a) { return bookings.addStepFromSchedule(t(), user(a), r); }

    @PostMapping("/schedule/move")
    @PreAuthorize("hasAuthority('legal.schedule.manage')")
    public Map<String, Object> move(@RequestBody LegalBookingService.MoveReq r, Authentication a) { bookings.move(t(), user(a), r); return Map.of("ok", true); }

    // ---- clients -------------------------------------------------------------------------------------------------
    @GetMapping("/clients")
    @PreAuthorize("hasAuthority('legal.client.read')")
    public Map<String, Object> clients(@RequestParam(required = false) String q, @RequestParam(required = false) LocalDate from, @RequestParam(required = false) LocalDate to,
                                       @RequestParam(required = false) String tag, @RequestParam(required = false) Integer page, @RequestParam(required = false) Integer pageSize) {
        return cases.clients(t(), Page.of(page, pageSize), q, from, to, tag);
    }

    @GetMapping("/clients/{id}")
    @PreAuthorize("hasAuthority('legal.client.read')")
    public Map<String, Object> client(@PathVariable UUID id) { return cases.client(t(), id); }

    @GetMapping("/clients/{id}/statement")
    @PreAuthorize("hasAuthority('legal.finance.read')")
    public Map<String, Object> statement(@PathVariable UUID id) { return cases.statement(t(), id); }

    @PostMapping("/clients")
    @PreAuthorize("hasAuthority('legal.client.manage')")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> createClient(@RequestBody LegalCaseService.ClientReq r, Authentication a) { return cases.createClient(t(), user(a), r); }

    @PutMapping("/clients/{id}")
    @PreAuthorize("hasAuthority('legal.client.manage')")
    public Map<String, Object> updateClient(@PathVariable UUID id, @RequestBody LegalCaseService.ClientReq r, Authentication a) { return cases.updateClient(t(), user(a), id, r); }

    public record AccessReq(String action) {}

    /** ENABLE / RESET: the client may sign in to the office app with a new temporary password (returned once, with the WhatsApp text); DISABLE: not any more. */
    @PostMapping("/clients/{id}/app-access")
    @PreAuthorize("hasAuthority('legal.client.manage')")
    public Map<String, Object> appAccess(@PathVariable UUID id, @RequestBody AccessReq r, Authentication a) { return portal.setAccess(t(), user(a), id, r.action()); }

    // ---- the lawyer's own WhatsApp (linked like WhatsApp Web) for the evening report ---------------------------------------------
    public record WaEnableReq(Boolean acceptedRisk) {}

    @GetMapping("/whatsapp")
    @PreAuthorize("hasAnyAuthority('settings.read','settings.manage','legal.whatsapp.read','legal.whatsapp.manage','legal.start.read','legal.start.manage')")
    public Map<String, Object> whatsapp() {
        Map<String, Object> m = new java.util.LinkedHashMap<>(evolution.refresh(t()));
        m.put("waReport", profiles.profile(t()).get("waReport"));
        return m;
    }

    @PostMapping("/whatsapp/enable")
    @PreAuthorize("hasAnyAuthority('settings.manage','legal.whatsapp.manage','legal.start.manage')")
    public Map<String, Object> whatsappEnable(@RequestBody WaEnableReq r, Authentication a) { return evolution.enable(t(), user(a), Boolean.TRUE.equals(r.acceptedRisk())); }

    @GetMapping("/whatsapp/qr")
    @PreAuthorize("hasAnyAuthority('settings.manage','legal.whatsapp.manage','legal.start.manage')")
    public Map<String, Object> whatsappQr() { return evolution.qr(t()); }

    @PostMapping("/whatsapp/disable")
    @PreAuthorize("hasAnyAuthority('settings.manage','legal.whatsapp.manage','legal.start.manage')")
    public Map<String, Object> whatsappDisable(Authentication a) { return evolution.disable(t(), user(a)); }

    /** Sends tomorrow's report to the lawyer's own WhatsApp now (to try it). */
    @PostMapping("/whatsapp/report/send-now")
    @PreAuthorize("hasAnyAuthority('settings.manage','legal.whatsapp.manage','legal.start.manage')")
    public Map<String, Object> whatsappReportNow() { return Map.of("sent", reminders.sendWhatsAppReportNow(t())); }

    @DeleteMapping("/clients/{id}")
    @PreAuthorize("hasAuthority('legal.client.manage')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteClient(@PathVariable UUID id, Authentication a) { cases.deleteClient(t(), user(a), id); }

    // ---- cases ---------------------------------------------------------------------------------------------------
    @GetMapping("/cases")
    @PreAuthorize("hasAuthority('legal.case.read')")
    public Map<String, Object> cases(@RequestParam(required = false) String q, @RequestParam(required = false) String status, @RequestParam(required = false) String outcome,
                                     @RequestParam(required = false) String type, @RequestParam(required = false) UUID clientId, @RequestParam(required = false) String court,
                                     @RequestParam(required = false) LocalDate from, @RequestParam(required = false) LocalDate to, @RequestParam(required = false) String sort,
                                     @RequestParam(required = false) Integer page, @RequestParam(required = false) Integer pageSize) {
        return cases.cases(t(), Page.of(page, pageSize), new LegalCaseService.CaseFilter(q, status, outcome, type, clientId, court, from, to, sort));
    }

    @GetMapping("/cases/{id}")
    @PreAuthorize("hasAuthority('legal.case.read')")
    public Map<String, Object> caseDetail(@PathVariable UUID id) { return cases.caseDetail(t(), id); }

    @PostMapping("/cases")
    @PreAuthorize("hasAuthority('legal.case.manage')")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> createCase(@RequestBody LegalCaseService.CaseReq r, Authentication a) { return cases.createCase(t(), user(a), r); }

    @PutMapping("/cases/{id}")
    @PreAuthorize("hasAuthority('legal.case.manage')")
    public Map<String, Object> updateCase(@PathVariable UUID id, @RequestBody LegalCaseService.CaseReq r, Authentication a) { return cases.updateCase(t(), user(a), id, r); }

    @PutMapping("/cases/{id}/status")
    @PreAuthorize("hasAuthority('legal.case.manage')")
    public Map<String, Object> caseStatus(@PathVariable UUID id, @RequestBody LegalCaseService.StatusReq r, Authentication a) { return cases.setStatus(t(), user(a), id, r); }

    @DeleteMapping("/cases/{id}")
    @PreAuthorize("hasAuthority('legal.case.manage')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteCase(@PathVariable UUID id, Authentication a) { cases.deleteCase(t(), user(a), id); }

    @PostMapping("/cases/{id}/actions")
    @PreAuthorize("hasAuthority('legal.case.manage')")
    public Map<String, Object> addAction(@PathVariable UUID id, @RequestBody LegalCaseService.ActionReq r, Authentication a) { return cases.addAction(t(), user(a), id, r); }

    @PutMapping("/cases/{id}/actions/{actionId}")
    @PreAuthorize("hasAuthority('legal.case.manage')")
    public Map<String, Object> updateAction(@PathVariable UUID id, @PathVariable UUID actionId, @RequestBody LegalCaseService.ActionReq r, Authentication a) { return cases.updateAction(t(), user(a), id, actionId, r); }

    @DeleteMapping("/cases/{id}/actions/{actionId}")
    @PreAuthorize("hasAuthority('legal.case.manage')")
    public Map<String, Object> deleteAction(@PathVariable UUID id, @PathVariable UUID actionId) { return cases.deleteAction(t(), id, actionId); }

    @PostMapping("/cases/{id}/steps")
    @PreAuthorize("hasAuthority('legal.case.manage')")
    public Map<String, Object> addStep(@PathVariable UUID id, @RequestBody LegalCaseService.StepReq r, Authentication a) { return cases.addStep(t(), user(a), id, r); }

    @PutMapping("/cases/{id}/steps/{stepId}")
    @PreAuthorize("hasAuthority('legal.case.manage')")
    public Map<String, Object> updateStep(@PathVariable UUID id, @PathVariable UUID stepId, @RequestBody LegalCaseService.StepReq r, Authentication a) { return cases.updateStep(t(), user(a), id, stepId, r); }

    @DeleteMapping("/cases/{id}/steps/{stepId}")
    @PreAuthorize("hasAuthority('legal.case.manage')")
    public Map<String, Object> deleteStep(@PathVariable UUID id, @PathVariable UUID stepId) { return cases.deleteStep(t(), id, stepId); }

    @PostMapping("/cases/{id}/payments")
    @PreAuthorize("hasAuthority('legal.finance.manage')")
    public Map<String, Object> addPayment(@PathVariable UUID id, @RequestBody LegalCaseService.PaymentReq r, Authentication a) { return cases.addPayment(t(), user(a), id, r); }

    @DeleteMapping("/cases/{id}/payments/{paymentId}")
    @PreAuthorize("hasAuthority('legal.finance.manage')")
    public Map<String, Object> deletePayment(@PathVariable UUID id, @PathVariable UUID paymentId, Authentication a) { return cases.deletePayment(t(), user(a), id, paymentId); }

    @PostMapping("/cases/{id}/documents")
    @PreAuthorize("hasAuthority('legal.case.manage')")
    public Map<String, Object> addDocument(@PathVariable UUID id, @RequestBody LegalCaseService.DocumentReq r, Authentication a) { return cases.addDocument(t(), user(a), id, r); }

    @DeleteMapping("/cases/{id}/documents/{docId}")
    @PreAuthorize("hasAuthority('legal.case.manage')")
    public Map<String, Object> deleteDocument(@PathVariable UUID id, @PathVariable UUID docId) { return cases.deleteDocument(t(), id, docId); }

    // ---- finance -------------------------------------------------------------------------------------------------
    @GetMapping("/finance")
    @PreAuthorize("hasAuthority('legal.finance.read')")
    public Map<String, Object> finance(@RequestParam(required = false) LocalDate from, @RequestParam(required = false) LocalDate to) { return cases.finance(t(), from, to); }

    @GetMapping("/expenses")
    @PreAuthorize("hasAnyAuthority('legal.finance.read','legal.expense.own')")
    public Map<String, Object> expenses(@RequestParam(required = false) LocalDate from, @RequestParam(required = false) LocalDate to, @RequestParam(required = false) String category,
                                        @RequestParam(required = false) Integer page, @RequestParam(required = false) Integer pageSize) {
        return cases.expenses(t(), Page.of(page, pageSize), from, to, category);
    }

    @PostMapping("/expenses")
    @PreAuthorize("hasAnyAuthority('legal.finance.manage','legal.expense.own')")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> addExpense(@RequestBody LegalCaseService.ExpenseReq r, Authentication a) { return cases.addExpense(t(), user(a), r); }

    @PutMapping("/expenses/{id}")
    @PreAuthorize("hasAnyAuthority('legal.finance.manage','legal.expense.own')")
    public Map<String, Object> updateExpense(@PathVariable UUID id, @RequestBody LegalCaseService.ExpenseReq r, Authentication a) { return cases.updateExpense(t(), user(a), id, r); }

    @DeleteMapping("/expenses/{id}")
    @PreAuthorize("hasAnyAuthority('legal.finance.manage','legal.expense.own')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteExpense(@PathVariable UUID id, Authentication a) { cases.deleteExpense(t(), user(a), id); }

    /** One payment as a printable receipt. */
    @GetMapping("/payments/{id}/receipt")
    @PreAuthorize("hasAuthority('legal.finance.read')")
    public Map<String, Object> receipt(@PathVariable UUID id) { return cases.receipt(t(), id); }

    /** The office's name and contact for printed papers (the case invoice). */
    @GetMapping("/letterhead")
    @PreAuthorize("hasAuthority('legal.case.read')")
    public Map<String, Object> letterhead() { return cases.letterhead(t()); }

    // ---- WhatsApp to clients (fixed texts, the office's own number) ----------------------------------------------
    public record CaseNotice(String message) {}

    /** «Save and send»: the lawyer's own note about a case change goes to the case's clients (a plain save sends nothing). */
    @PostMapping("/cases/{id}/notify-client")
    @PreAuthorize("hasAuthority('legal.case.manage')")
    public Map<String, Object> notifyClient(@PathVariable UUID id, @RequestBody CaseNotice r) {
        UUID tenant = t();
        cases.requireCase(tenant, id);
        requireLinked(tenant);
        return Map.of("queued", whatsapp.caseUpdate(tenant, id, r.message()));
    }

    /** A friendly reminder of what is due on the case, to each client of it (once a day). */
    @PostMapping("/cases/{id}/remind-due")
    @PreAuthorize("hasAuthority('legal.finance.manage')")
    public Map<String, Object> remindDue(@PathVariable UUID id) {
        UUID tenant = t();
        String title = cases.caseTitle(tenant, id);
        requireLinked(tenant);
        return Map.of("queued", whatsapp.remindDue(tenant, id, cases.dueMinor(id), title));
    }

    /** Thanks + the Google review link to each client of the case (once per case and client). */
    @PostMapping("/cases/{id}/review-request")
    @PreAuthorize("hasAuthority('legal.case.manage')")
    public Map<String, Object> reviewRequest(@PathVariable UUID id) {
        UUID tenant = t();
        cases.caseTitle(tenant, id);
        requireLinked(tenant);
        return Map.of("queued", whatsapp.requestReview(tenant, id));
    }

    /** Whether the office's WhatsApp is linked, and the latest client messages with their state. */
    @GetMapping("/whatsapp/messages")
    @PreAuthorize("hasAnyAuthority('settings.manage','legal.whatsapp.manage','legal.start.manage')")
    public Map<String, Object> whatsappMessages() { UUID tenant = t(); return Map.of("linked", whatsapp.linked(tenant), "items", whatsapp.recent(tenant)); }

    // ---- Facebook / Instagram pages, comments and the menu assistant (no AI) ---------------------------------------
    @GetMapping("/social/channels")
    @PreAuthorize("hasAnyAuthority('settings.manage','legal.channels.manage','legal.start.manage')")
    public Map<String, Object> socialChannels() { UUID tenant = t(); return Map.of("channels", meta.channels(tenant), "loginAvailable", oauth.available()); }

    @PostMapping("/social/meta/start")
    @PreAuthorize("hasAnyAuthority('settings.manage','legal.channels.manage','legal.start.manage')")
    public Map<String, Object> socialStart(Authentication a) { return Map.of("url", oauth.startUrl(t(), user(a))); }

    @GetMapping("/social/meta/pending/{id}")
    @PreAuthorize("hasAnyAuthority('settings.manage','legal.channels.manage','legal.start.manage')")
    public List<Map<String, Object>> socialPending(@PathVariable UUID id, Authentication a) { return oauth.pending(t(), user(a), id); }

    public record ChooseReq(List<String> keys) {}

    @PostMapping("/social/meta/pending/{id}/connect")
    @PreAuthorize("hasAnyAuthority('settings.manage','legal.channels.manage','legal.start.manage')")
    public List<Map<String, Object>> socialChoose(@PathVariable UUID id, @RequestBody ChooseReq r, Authentication a) { return oauth.connectChosen(t(), user(a), id, r.keys()); }

    @DeleteMapping("/social/channels/{id}")
    @PreAuthorize("hasAnyAuthority('settings.manage','legal.channels.manage','legal.start.manage')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void socialDisconnect(@PathVariable UUID id, Authentication a) { meta.disconnect(t(), user(a), id); }

    @GetMapping("/social/comments/settings")
    @PreAuthorize("hasAnyAuthority('settings.manage','legal.channels.manage','legal.start.manage')")
    public Map<String, Object> commentSettings() { return comments.settings(t()); }

    public record CommentSettingsReq(String publicReply, String stampText, Boolean dmEnabled) {}

    /** Lawyers: the public reply is OFF or a fixed text (never AI); the private message opens the menu assistant. */
    @PutMapping("/social/comments/settings")
    @PreAuthorize("hasAnyAuthority('settings.manage','legal.channels.manage','legal.start.manage')")
    public Map<String, Object> saveCommentSettings(@RequestBody CommentSettingsReq r) {
        String mode = "STAMP".equalsIgnoreCase(r.publicReply()) ? "STAMP" : "OFF";
        return comments.saveSettings(t(), mode, r.stampText(), r.dmEnabled(), false);
    }

    /** The shared post library: what will be posted, the office's own signature line, and its library posts so far. */
    @GetMapping("/social/library")
    @PreAuthorize("hasAnyAuthority('settings.manage','legal.channels.manage','legal.start.manage')")
    public Map<String, Object> library() { return library.overview(t()); }

    // ---- the client portal: messages and what is shared ------------------------------------------------------------
    @GetMapping("/messages")
    @PreAuthorize("hasAuthority('legal.client.read')")
    public Map<String, Object> conversations() { UUID tenant = t(); return Map.of("items", portalExtras.conversations(tenant), "unread", portalExtras.unread(tenant)); }

    @GetMapping("/clients/{id}/messages")
    @PreAuthorize("hasAuthority('legal.client.read')")
    public List<Map<String, Object>> clientThread(@PathVariable UUID id) { return portalExtras.officeThread(t(), id); }

    public record OfficeMessageReq(UUID caseId, String body) {}

    @PostMapping("/clients/{id}/messages")
    @PreAuthorize("hasAuthority('legal.client.manage')")
    public List<Map<String, Object>> clientReply(@PathVariable UUID id, @RequestBody OfficeMessageReq r, Authentication a) { return portalExtras.officeSend(t(), user(a), id, r.caseId(), r.body()); }

    public record ShareReq(Boolean shared) {}

    /** Show (or hide) a case update to the case's clients in their portal. */
    @PutMapping("/cases/{id}/actions/{actionId}/share")
    @PreAuthorize("hasAuthority('legal.case.manage')")
    public Map<String, Object> shareAction(@PathVariable UUID id, @PathVariable UUID actionId, @RequestBody ShareReq r, Authentication a) {
        portalExtras.share(t(), user(a), id, "action", actionId, Boolean.TRUE.equals(r.shared()));
        return cases.caseDetail(t(), id);
    }

    @PutMapping("/cases/{id}/documents/{docId}/share")
    @PreAuthorize("hasAuthority('legal.case.manage')")
    public Map<String, Object> shareDocument(@PathVariable UUID id, @PathVariable UUID docId, @RequestBody ShareReq r, Authentication a) {
        portalExtras.share(t(), user(a), id, "document", docId, Boolean.TRUE.equals(r.shared()));
        return cases.caseDetail(t(), id);
    }

    /** People who asked the assistant for the lawyer in the last days. */
    @GetMapping("/bot/handoffs")
    @PreAuthorize("(hasAuthority('legal.booking.read')) and !hasAuthority('ROLE_LAWYER_FIRM')")
    public List<Map<String, Object>> botHandoffs() { return bot.handoffs(t()); }

    public record ResumeReq(String channel, String userKey) {}

    /** The lawyer is done: the assistant answers this person again. */
    @PostMapping("/bot/handoffs/resume")
    @PreAuthorize("(hasAuthority('legal.booking.manage')) and !hasAuthority('ROLE_LAWYER_FIRM')")
    public Map<String, Object> botResume(@RequestBody ResumeReq r) { bot.resume(t(), r.channel(), r.userKey()); return Map.of("ok", true); }

    private void requireLinked(UUID tenant) {
        if (!whatsapp.linked(tenant)) throw com.platform.shared.BusinessException.conflict("EVOLUTION_OFF", "Link your own WhatsApp number first");
    }
}
