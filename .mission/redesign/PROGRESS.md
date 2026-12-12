# Redesign progress (master mission) - status 2026-12-12

## Honest summary
DONE and visually verified (before/after screenshots in .mission/redesign/before and /after):
- Web, ALL dashboards (lawyer, store+service, clinic): new desktop shell. One wide collapsible sidebar replaces the icon rail + second panel. It has search, accordion chapters, group folding, per-product identity colours (lawyer navy+brass, clinic teal, shop ink + the shop's own colour), collapsed icon mode, account block.
- Web, ALL dashboard pages: new masthead (bold title, rule, product-coloured segment) and new KPI strip (no icon tiles, larger figures, tone marker). These are shared components, so every page that uses them changed, but the page COMPOSITION of those pages is still the old one.
- Web, lawyer home (/dashboard): rebuilt as a "desk": navy band with date, greeting and the four deciding numbers, diary as the main column, shortcut tiles, requests, money bar, case mix.
- Mobile Elmustashar + Elhusseny home: rebuilt as a desk card (2x2 figures) + shortcut pills + diary. Menu/tabs were redone in the earlier pass.
- Web service home: purple desk band (shared DeskBand component, components/dashboard/desk.tsx); store home re-ordered attention-first, hero no longer stretches; shared Table restyled (header, hover accent bar).
- Elmanassa shop mobile app (apps/provider = com.elmanassa.business): run on the emulator for the first time against the local demo shop; home rebuilt as a desk card in the shop's colours, More screen grouped into cards, stat grid overflow fixed, dev-only INSECURE_HTTP switch added to the business ApiClient (compile-time flag, off in releases).

LATER ROUNDS (same day, all in the single commit):
- Web: every dashboard page header is now a dark product-coloured banner (CSS in globals.css, .page-head under [data-role]); shared Input/Select/Button/Section/Tabs/Modal/KpiStrip/Empty/Table restyled; page + table-row entrance motion; DeskBand also on lawyer finance, client detail, case detail, store orders/invoices/bookings.
- Mobile: floating-label tinted inputs, 56px buttons, pill tab indicator, rounder sheets/dialogs in elmustashar, provider, platform_core (elmanassa) and open themes; lawyer app bar is navy with rounded bottom.
- Verified visually: lawyer finance/cases/clients/client/case detail, store orders/products/bookings/inventory, Elhusseny home + setup + form + domains. NOT visually verified: clinic dashboard, dark mode, LTR, shop app, patient app, Open app after theme change.

VERIFIED LATER: dark mode (lawyer cases/settings, store orders/offers) OK; 390px audit over lawyer 23, store 37, clinic 14, service 18 routes: 0 overflow, 0 unnamed controls (after fixing 3 labels); Open marketplace app run on emulator (raw login.google key fixed). PageHeader now takes `stats` (figures inside the banner): used on store offers, domains.

NOT done (do not read the tables below as done unless a mark is present):
- Per-page recomposition of the ~95 other web routes (they got the new shell, masthead, KPI strip and table, but keep their old layout). Clinic home was left as is on purpose (already a custom calm page).
- Elmanassa shop mobile app: inner screens (orders, products, POS, inventory...) are not redesigned and were not opened.
- Elmustashar/Elhusseny mobile inner screens beyond Home, Money, Hours, Setup, menu.
- Responsive sweep at 360/430/1024/1366/1920 (only 390/768/1440 were measured earlier), (LTR of sidebar + lawyer cases page checked OK).
- Everything is in ONE local commit; not pushed, not deployed.

Status legend: I = inspected, R = redesigned, M = implemented, V = visually verified.

Status legend: I = inspected, R = redesigned, M = implemented, V = visually verified. Everything starts empty; only mark what was really done.


## Elmustashar lawyer dashboard (web) - 28 routes

| route | I | R | M | V |
|---|---|---|---|---|
| /dashboard/billing |  |  |  |  |
| /dashboard/billing/pay |  |  |  |  |
| /dashboard/bookings |  |  |  |  |
| /dashboard/cases/[id]/invoice |  |  |  |  |
| /dashboard/cases/[id] |  |  |  |  |
| /dashboard/cases |  |  |  |  |
| /dashboard/channels |  |  |  |  |
| /dashboard/clients/[id] |  |  |  |  |
| /dashboard/clients |  |  |  |  |
| /dashboard/domains |  |  |  |  |
| /dashboard/expenses |  |  |  |  |
| /dashboard/finance |  |  |  |  |
| /dashboard/finance/receipt/[id] |  |  |  |  |
| /dashboard/hours |  |  |  |  |
| /dashboard/inbox |  |  |  |  |
| /dashboard/inquiries |  |  |  |  |
| /dashboard/lawyers |  |  |  |  |
| /dashboard/messages |  |  |  |  |
| /dashboard/notifications |  |  |  |  |
| /dashboard | I | R | M | V |
| /dashboard/profile |  |  |  |  |
| /dashboard/schedule |  |  |  |  |
| /dashboard/search |  |  |  |  |
| /dashboard/services |  |  |  |  |
| /dashboard/settings |  |  |  |  |
| /dashboard/staff |  |  |  |  |
| /dashboard/start |  |  |  |  |
| /dashboard/website |  |  |  |  |

## Elmanassa shop/service dashboard (web) - 51 routes

| route | I | R | M | V |
|---|---|---|---|---|
| /dashboard/affiliate |  |  |  |  |
| /dashboard/ai |  |  |  |  |
| /dashboard/billing |  |  |  |  |
| /dashboard/billing/pay |  |  |  |  |
| /dashboard/bookings |  |  |  |  |
| /dashboard/carts |  |  |  |  |
| /dashboard/channels/connect |  |  |  |  |
| /dashboard/channels |  |  |  |  |
| /dashboard/conversations |  |  |  |  |
| /dashboard/copilot |  |  |  |  |
| /dashboard/coupons |  |  |  |  |
| /dashboard/customers/[id] |  |  |  |  |
| /dashboard/customers |  |  |  |  |
| /dashboard/developers |  |  |  |  |
| /dashboard/domains |  |  |  |  |
| /dashboard/gift-cards |  |  |  |  |
| /dashboard/growth |  |  |  |  |
| /dashboard/inbox/comments |  |  |  |  |
| /dashboard/inbox/followups |  |  |  |  |
| /dashboard/inbox |  |  |  |  |
| /dashboard/inventory |  |  |  |  |
| /dashboard/invoices/[id] |  |  |  |  |
| /dashboard/invoices |  |  |  |  |
| /dashboard/loyalty |  |  |  |  |
| /dashboard/marketing |  |  |  |  |
| /dashboard/notifications |  |  |  |  |
| /dashboard/offers/[id] |  |  |  |  |
| /dashboard/offers/new |  |  |  |  |
| /dashboard/offers |  |  |  |  |
| /dashboard/orders/[id] |  |  |  |  |
| /dashboard/orders/[id]/print |  |  |  |  |
| /dashboard/orders |  |  |  |  |
| /dashboard |  |  |  |  |
| /dashboard/pos |  |  |  |  |
| /dashboard/products/[id] |  |  |  |  |
| /dashboard/products/labels |  |  |  |  |
| /dashboard/products/new |  |  |  |  |
| /dashboard/products |  |  |  |  |
| /dashboard/profile |  |  |  |  |
| /dashboard/purchasing |  |  |  |  |
| /dashboard/qr-menu |  |  |  |  |
| /dashboard/questions |  |  |  |  |
| /dashboard/queue |  |  |  |  |
| /dashboard/reports |  |  |  |  |
| /dashboard/returns |  |  |  |  |
| /dashboard/reviews |  |  |  |  |
| /dashboard/settings |  |  |  |  |
| /dashboard/shipping |  |  |  |  |
| /dashboard/staff |  |  |  |  |
| /dashboard/start |  |  |  |  |
| /dashboard/welcome |  |  |  |  |

## Elmanassa clinic dashboard (web) - 18 routes

| route | I | R | M | V |
|---|---|---|---|---|
| /dashboard/appointments |  |  |  |  |
| /dashboard/billing |  |  |  |  |
| /dashboard/billing/pay |  |  |  |  |
| /dashboard/current |  |  |  |  |
| /dashboard/domains |  |  |  |  |
| /dashboard/encounters/[id] |  |  |  |  |
| /dashboard/notifications |  |  |  |  |
| /dashboard |  |  |  |  |
| /dashboard/patients/[id] |  |  |  |  |
| /dashboard/patients |  |  |  |  |
| /dashboard/profile |  |  |  |  |
| /dashboard/queue |  |  |  |  |
| /dashboard/schedule |  |  |  |  |
| /dashboard/services |  |  |  |  |
| /dashboard/settings |  |  |  |  |
| /dashboard/staff |  |  |  |  |
| /dashboard/start |  |  |  |  |
| /dashboard/website |  |  |  |  |

## Elmustashar mobile + Elhusseny mobile (shared panel) - 69 widget classes (screens + components)

| file | widget | I | R | M | V |
|---|---|---|---|---|---|
| elmustashar/lib/admin.dart | ServicesScreen |  |  |  |  |
| elmustashar/lib/admin.dart | ScheduleScreen |  |  |  |  |
| elmustashar/lib/admin.dart | StaffScreen |  |  |  |  |
| elmustashar/lib/auth_screens.dart | LawyerLogin |  |  |  |  |
| elmustashar/lib/billing_ui.dart | BillingBarHost |  |  |  |  |
| elmustashar/lib/billing_ui.dart | PayPage |  |  |  |  |
| elmustashar/lib/billing_ui.dart | PayBody |  |  |  |  |
| elmustashar/lib/common.dart | StatusPill |  |  |  |  |
| elmustashar/lib/common.dart | DateRangeChip |  |  |  |  |
| elmustashar/lib/common.dart | PagedList |  |  |  |  |
| elmustashar/lib/common.dart | QueueCard |  |  |  |  |
| elmustashar/lib/design_picker.dart | DesignChooser |  |  |  |  |
| elmustashar/lib/design_picker.dart | DesignPreview |  |  |  |  |
| elmustashar/lib/domains_billing.dart | DomainsScreen |  |  |  |  |
| elmustashar/lib/domains_billing.dart | BillingScreen |  |  |  |  |
| elmustashar/lib/domains_billing.dart | PaymentPage |  |  |  |  |
| elmustashar/lib/domains_billing.dart | DnsSetupPanel |  |  |  |  |
| elmustashar/lib/extra.dart | SavedChip |  |  |  |  |
| elmustashar/lib/extra.dart | ProfileAutosave |  |  |  |  |
| elmustashar/lib/extra.dart | BookingSettings |  |  |  |  |
| elmustashar/lib/extra.dart | WhatsAppSettings |  |  |  |  |
| elmustashar/lib/extra.dart | LawyerMessages |  |  |  |  |
| elmustashar/lib/extra.dart | ClientThread |  |  |  |  |
| elmustashar/lib/extra.dart | LawyerChannels |  |  |  |  |
| elmustashar/lib/forms.dart | CopyRow |  |  |  |  |
| elmustashar/lib/forms.dart | FormCard |  |  |  |  |
| elmustashar/lib/home.dart | OfficePicker |  |  |  |  |
| elmustashar/lib/home.dart | OfficeHome |  |  |  |  |
| elmustashar/lib/lawyer_more.dart | LawyerInbox |  |  |  |  |
| elmustashar/lib/lawyer_more.dart | InboxThread |  |  |  |  |
| elmustashar/lib/lawyer_more.dart | LawyerInquiries |  |  |  |  |
| elmustashar/lib/lawyer_more.dart | LawyerExpenses |  |  |  |  |
| elmustashar/lib/lawyer_more.dart | FirmLawyersScreen |  |  |  |  |
| elmustashar/lib/lawyer_more.dart | LawyerAssignCard |  |  |  |  |
| elmustashar/lib/lawyer_more.dart | BookingLawyerPicker |  |  |  |  |
| elmustashar/lib/lawyer_more.dart | SeoCard |  |  |  |  |
| elmustashar/lib/lawyer_panel.dart | LawyerHome |  |  |  |  |
| elmustashar/lib/lawyer_panel.dart | LawyerSchedule |  |  |  |  |
| elmustashar/lib/lawyer_panel.dart | LawyerBookings |  |  |  |  |
| elmustashar/lib/lawyer_panel.dart | LawyerCases |  |  |  |  |
| elmustashar/lib/lawyer_panel.dart | CaseFormPage |  |  |  |  |
| elmustashar/lib/lawyer_panel.dart | CaseDetailPage |  |  |  |  |
| elmustashar/lib/lawyer_panel.dart | LawyerClients |  |  |  |  |
| elmustashar/lib/lawyer_panel.dart | ClientFormPage |  |  |  |  |
| elmustashar/lib/lawyer_panel.dart | ClientDetailPage |  |  |  |  |
| elmustashar/lib/lawyer_panel.dart | LawyerWhatsAppCard |  |  |  |  |
| elmustashar/lib/lawyer_panel.dart | LawyerFinance |  |  |  |  |
| elmustashar/lib/lawyer_panel.dart | LawyerSearch |  |  |  |  |
| elmustashar/lib/lawyer_panel.dart | LawyerServices |  |  |  |  |
| elmustashar/lib/lawyer_panel.dart | LawyerHours |  |  |  |  |
| elmustashar/lib/lawyer_panel.dart | LawyerSettings |  |  |  |  |
| elmustashar/lib/lawyer_panel.dart | LawyerWebsite |  |  |  |  |
| elmustashar/lib/main.dart | ElmustasharApp |  |  |  |  |
| elmustashar/lib/main.dart | Root |  |  |  |  |
| elmustashar/lib/notifications.dart | NotificationsScreen |  |  |  |  |
| elmustashar/lib/notify.dart | NotifyClientBox |  |  |  |  |
| elmustashar/lib/profile.dart | LawyerProfilePage |  |  |  |  |
| elmustashar/lib/register.dart | RegisterScreen |  |  |  |  |
| elmustashar/lib/setup.dart | SetupScreen |  |  |  |  |
| elmustashar/lib/shell.dart | PanelShell |  |  |  |  |
| elmustashar/lib/theme/charts.dart | MonthlyBars |  |  |  |  |
| elmustashar/lib/theme/template_widgets.dart | TemplateHero |  |  |  |  |
| elmustashar/lib/theme/template_widgets.dart | PressScale |  |  |  |  |
| elmustashar/lib/theme/template_widgets.dart | TemplateStatTile |  |  |  |  |
| elmustashar/lib/theme/template_widgets.dart | TemplateSectionTitle |  |  |  |  |
| elmustashar/lib/theme/template_widgets.dart | TemplateNavBar |  |  |  |  |
| elmustashar/lib/theme/template_widgets.dart | TemplateListCard |  |  |  |  |
| elmustashar/lib/theme/template_widgets.dart | TemplateListFigure |  |  |  |  |
| elhosseiny/lib/main.dart | OfficeAppRoot |  |  |  |  |

## Elmanassa shop mobile (provider panel + app) - 177 widget classes (screens + components)

| file | widget | I | R | M | V |
|---|---|---|---|---|---|
| provider/lib/admin.dart | ServicesScreen |  |  |  |  |
| provider/lib/admin.dart | ScheduleScreen |  |  |  |  |
| provider/lib/admin.dart | StaffScreen |  |  |  |  |
| provider/lib/ai_assistant.dart | AiAssistantScreen |  |  |  |  |
| provider/lib/ai_assistant.dart | EvolutionCard |  |  |  |  |
| provider/lib/ai_assistant.dart | ReadinessCard |  |  |  |  |
| provider/lib/billing_ui.dart | BillingBarHost |  |  |  |  |
| provider/lib/billing_ui.dart | PayPage |  |  |  |  |
| provider/lib/billing_ui.dart | PayBody |  |  |  |  |
| provider/lib/campaign.dart | NewCampaignScreen |  |  |  |  |
| provider/lib/channels.dart | ChannelsScreen |  |  |  |  |
| provider/lib/channels.dart | ChannelOrderDetail |  |  |  |  |
| provider/lib/channels.dart | ShippingScreen |  |  |  |  |
| provider/lib/channels.dart | MarketingScreen |  |  |  |  |
| provider/lib/channels.dart | PostEditor |  |  |  |  |
| provider/lib/channels.dart | PublishScreen |  |  |  |  |
| provider/lib/clinic_panel.dart | AppointmentsScreen |  |  |  |  |
| provider/lib/clinic_panel.dart | PatientsScreen |  |  |  |  |
| provider/lib/clinic_panel.dart | PatientDetail |  |  |  |  |
| provider/lib/clinic_panel.dart | NotificationsScreen |  |  |  |  |
| provider/lib/common.dart | StatusPill |  |  |  |  |
| provider/lib/common.dart | DateRangeChip |  |  |  |  |
| provider/lib/common.dart | PagedList |  |  |  |  |
| provider/lib/common.dart | QueueCard |  |  |  |  |
| provider/lib/connect.dart | ResumeReload |  |  |  |  |
| provider/lib/connect.dart | ConnectScreen |  |  |  |  |
| provider/lib/connect.dart | CarriersScreen |  |  |  |  |
| provider/lib/copilot.dart | CopilotScreen |  |  |  |  |
| provider/lib/dashboards.dart | StoreDashboard |  |  |  |  |
| provider/lib/dashboards.dart | ClinicDashboard |  |  |  |  |
| provider/lib/dev_content.dart | DevelopersScreen |  |  |  |  |
| provider/lib/domains_billing.dart | DomainsScreen |  |  |  |  |
| provider/lib/domains_billing.dart | BillingScreen |  |  |  |  |
| provider/lib/domains_billing.dart | PaymentPage |  |  |  |  |
| provider/lib/domains_billing.dart | DnsSetupPanel |  |  |  |  |
| provider/lib/exam.dart | CurrentExam |  |  |  |  |
| provider/lib/exam.dart | EncounterPage |  |  |  |  |
| provider/lib/forms.dart | CopyRow |  |  |  |  |
| provider/lib/forms.dart | FormCard |  |  |  |  |
| provider/lib/growth.dart | CartsScreen |  |  |  |  |
| provider/lib/growth.dart | GrowthScreen |  |  |  |  |
| provider/lib/inbox/chat_list.dart | ChatListTab |  |  |  |  |
| provider/lib/inbox/chat_screen.dart | ChatScreen |  |  |  |  |
| provider/lib/inbox/comments_tab.dart | CommentsTab |  |  |  |  |
| provider/lib/inbox/composer.dart | Composer |  |  |  |  |
| provider/lib/inbox/followup_settings.dart | FollowUpSettingsScreen |  |  |  |  |
| provider/lib/inbox/inbox_common.dart | ChatAvatar |  |  |  |  |
| provider/lib/inbox/inbox_common.dart | Tag |  |  |  |  |
| provider/lib/inbox/inbox_screen.dart | InboxScreen |  |  |  |  |
| provider/lib/inbox/saved_replies_screen.dart | SavedRepliesScreen |  |  |  |  |
| provider/lib/lawyer_panel.dart | LawyerHome |  |  |  |  |
| provider/lib/lawyer_panel.dart | LawyerSchedule |  |  |  |  |
| provider/lib/lawyer_panel.dart | LawyerBookings |  |  |  |  |
| provider/lib/lawyer_panel.dart | LawyerCases |  |  |  |  |
| provider/lib/lawyer_panel.dart | CaseFormPage |  |  |  |  |
| provider/lib/lawyer_panel.dart | CaseDetailPage |  |  |  |  |
| provider/lib/lawyer_panel.dart | LawyerClients |  |  |  |  |
| provider/lib/lawyer_panel.dart | ClientFormPage |  |  |  |  |
| provider/lib/lawyer_panel.dart | ClientDetailPage |  |  |  |  |
| provider/lib/lawyer_panel.dart | LawyerFinance |  |  |  |  |
| provider/lib/lawyer_panel.dart | LawyerSearch |  |  |  |  |
| provider/lib/lawyer_panel.dart | LawyerServices |  |  |  |  |
| provider/lib/lawyer_panel.dart | LawyerHours |  |  |  |  |
| provider/lib/lawyer_panel.dart | LawyerSettings |  |  |  |  |
| provider/lib/lawyer_panel.dart | LawyerWebsite |  |  |  |  |
| provider/lib/legal_client.dart | ClientLoginScreen |  |  |  |  |
| provider/lib/legal_client.dart | ClientPasswordScreen |  |  |  |  |
| provider/lib/legal_client.dart | ClientHome |  |  |  |  |
| provider/lib/legal_client.dart | ClientCaseScreen |  |  |  |  |
| provider/lib/legal_client.dart | ClientBookings |  |  |  |  |
| provider/lib/legal_client.dart | OfficeLanding |  |  |  |  |
| provider/lib/legal_client.dart | ClientThread |  |  |  |  |
| provider/lib/loyalty_scan.dart | LoyaltyScanScreen |  |  |  |  |
| provider/lib/main.dart | ProviderApp |  |  |  |  |
| provider/lib/main.dart | Root |  |  |  |  |
| provider/lib/main.dart | BusinessPicker |  |  |  |  |
| provider/lib/main.dart | BusinessCard |  |  |  |  |
| provider/lib/main.dart | BusinessLogo |  |  |  |  |
| provider/lib/main.dart | BusinessHome |  |  |  |  |
| provider/lib/main.dart | SettingsPage |  |  |  |  |
| provider/lib/main.dart | StaffPasswordPage |  |  |  |  |
| provider/lib/offers.dart | OffersScreen |  |  |  |  |
| provider/lib/offers.dart | OfferTypePage |  |  |  |  |
| provider/lib/offers.dart | OfferFormPage |  |  |  |  |
| provider/lib/offline_ops.dart | OfflineBanner |  |  |  |  |
| provider/lib/patients.dart | BookingPage |  |  |  |  |
| provider/lib/patients.dart | ScanPage |  |  |  |  |
| provider/lib/plan.dart | PlanTab |  |  |  |  |
| provider/lib/plan.dart | AutopilotTab |  |  |  |  |
| provider/lib/platform_admin.dart | AdminHome |  |  |  |  |
| provider/lib/platform_admin.dart | TenantDetailPage |  |  |  |  |
| provider/lib/platform_admin.dart | SupportBusiness |  |  |  |  |
| provider/lib/platform_more.dart | AdminMore |  |  |  |  |
| provider/lib/platform_more.dart | TaxonomyScreen |  |  |  |  |
| provider/lib/platform_more.dart | VisitorsScreen |  |  |  |  |
| provider/lib/platform_more.dart | AdminAiScreen |  |  |  |  |
| provider/lib/platform_more.dart | AiUsageScreen |  |  |  |  |
| provider/lib/platform_more.dart | WalletScreen |  |  |  |  |
| provider/lib/platform_more.dart | PlatformWhatsAppScreen |  |  |  |  |
| provider/lib/platform_more.dart | AuditScreen |  |  |  |  |
| provider/lib/platform_more.dart | SecurityScreen |  |  |  |  |
| provider/lib/products.dart | TaxonomyPage |  |  |  |  |
| provider/lib/products.dart | ProductFormPage |  |  |  |  |
| provider/lib/products.dart | CouponsScreen |  |  |  |  |
| provider/lib/questions.dart | QuestionsScreen |  |  |  |  |
| provider/lib/questions.dart | QuestionDetail |  |  |  |  |
| provider/lib/queue.dart | QueueScreen |  |  |  |  |
| provider/lib/register.dart | RegisterScreen |  |  |  |  |
| provider/lib/retail.dart | InvoiceScreen |  |  |  |  |
| provider/lib/retail.dart | InvoicesScreen |  |  |  |  |
| provider/lib/retail.dart | PosScreen |  |  |  |  |
| provider/lib/retail.dart | CodeScanPage |  |  |  |  |
| provider/lib/retail.dart | LabelsScreen |  |  |  |  |
| provider/lib/retail.dart | PurchasingScreen |  |  |  |  |
| provider/lib/retail.dart | ReportsScreen |  |  |  |  |
| provider/lib/retail.dart | CodGuardCard |  |  |  |  |
| provider/lib/retail.dart | MarketCard |  |  |  |  |
| provider/lib/segments.dart | PlatformTag |  |  |  |  |
| provider/lib/segments.dart | LoadingDots |  |  |  |  |
| provider/lib/segments.dart | BroadcastQueueCard |  |  |  |  |
| provider/lib/segments.dart | BroadcastRecipientRow |  |  |  |  |
| provider/lib/segments.dart | SegmentsScreen |  |  |  |  |
| provider/lib/settings.dart | ClinicSettings |  |  |  |  |
| provider/lib/settings.dart | StoreSettings |  |  |  |  |
| provider/lib/shell.dart | PanelShell |  |  |  |  |
| provider/lib/store_panel.dart | OrdersScreen |  |  |  |  |
| provider/lib/store_panel.dart | OrderDetail |  |  |  |  |
| provider/lib/store_panel.dart | ReturnsScreen |  |  |  |  |
| provider/lib/store_panel.dart | ReviewsScreen |  |  |  |  |
| provider/lib/store_panel.dart | ProductsScreen |  |  |  |  |
| provider/lib/store_panel.dart | InventoryScreen |  |  |  |  |
| provider/lib/store_panel.dart | CustomersScreen |  |  |  |  |
| provider/lib/store_panel.dart | CustomerDetail |  |  |  |  |
| provider/lib/templates.dart | TemplateCard |  |  |  |  |
| provider/lib/theme/template_widgets.dart | TemplateHero |  |  |  |  |
| provider/lib/theme/template_widgets.dart | TemplateStatTile |  |  |  |  |
| provider/lib/theme/template_widgets.dart | TemplateSectionTitle |  |  |  |  |
| provider/lib/theme/template_widgets.dart | TemplateNavBar |  |  |  |  |
| provider/lib/theme/template_widgets.dart | TemplateListCard |  |  |  |  |
| provider/lib/theme/template_widgets.dart | TemplateListFigure |  |  |  |  |
| provider/lib/train_room.dart | TrainRoomScreen |  |  |  |  |
| elmanassa/lib/doctors/directory.dart | DoctorDirectory |  |  |  |  |
| elmanassa/lib/doctors/directory.dart | DoctorCard |  |  |  |  |
| elmanassa/lib/doctors/directory.dart | DoctorPhoto |  |  |  |  |
| elmanassa/lib/doctors/filters.dart | DoctorFilterSheet |  |  |  |  |
| elmanassa/lib/doctors/profile.dart | DoctorProfile |  |  |  |  |
| elmanassa/lib/main.dart | ElmanassaApp |  |  |  |  |
| elmanassa/lib/main.dart | StartGate |  |  |  |  |
| elmanassa/lib/main.dart | Landing |  |  |  |  |
| elmanassa/lib/main.dart | PlatformGate |  |  |  |  |
| elmanassa/lib/main.dart | ChangeTempPassword |  |  |  |  |
| elmanassa/lib/main.dart | MyClinics |  |  |  |  |
| elmanassa/lib/main.dart | FindDoctorBanner |  |  |  |  |
| elmanassa/lib/main.dart | ClinicScreen |  |  |  |  |
| elmanassa/lib/main.dart | QueuePage |  |  |  |  |
| elmanassa/lib/main.dart | ClinicInfoPage |  |  |  |  |
| elmanassa/lib/main.dart | RecordPage |  |  |  |  |
| elmanassa/lib/main.dart | AccountPage |  |  |  |  |
| elmanassa/lib/patient_id.dart | PatientIdCard |  |  |  |  |
| elmanassa/lib/shop/account.dart | OrdersPage |  |  |  |  |
| elmanassa/lib/shop/account.dart | TrackPage |  |  |  |  |
| elmanassa/lib/shop/account.dart | GoogleSignInButton |  |  |  |  |
| elmanassa/lib/shop/account.dart | PhoneSignIn |  |  |  |  |
| elmanassa/lib/shop/catalog.dart | CatalogPage |  |  |  |  |
| elmanassa/lib/shop/catalog.dart | ProductTile |  |  |  |  |
| elmanassa/lib/shop/checkout.dart | CartPage |  |  |  |  |
| elmanassa/lib/shop/checkout.dart | CheckoutPage |  |  |  |  |
| elmanassa/lib/shop/checkout.dart | OrderDonePage |  |  |  |  |
| elmanassa/lib/shop/directory.dart | StoreDirectory |  |  |  |  |
| elmanassa/lib/shop/directory.dart | ShopCard |  |  |  |  |
| elmanassa/lib/shop/directory.dart | StoreOpener |  |  |  |  |
| elmanassa/lib/shop/info.dart | InfoPage |  |  |  |  |
| elmanassa/lib/shop/product.dart | ProductPage |  |  |  |  |
| elmanassa/lib/shop/shop.dart | ShopEntry |  |  |  |  |
| elmanassa/lib/shop/shop.dart | StoreLoader |  |  |  |  |
| elmanassa/lib/shop/shop.dart | StoreHome |  |  |  |  |
| elmanassa/lib/shot_main.dart | StoreLoaderProduct |  |  |  |  |

## Round 2026-12-12 (late): verification + fixes
- Web screenshot QA at 1440 (lawyer 12 routes, store 12 routes, clinic 10 routes): consistent banner/toolbar/table/empty states; fixes: single-stat tile in page header, profile two-column, duplicate counts removed (products, customers), card radius 20px on 57 files.
- Emulator walk: shop-owner app (home, orders, products, new product, purchasing, POS, offers, More, settings, channels) OK; Open marketplace (home, product detail, categories) OK; patient app login OK.
- Header `stats` added: lawyer inquiries/messages/services, store customers/products/reviews/returns/questions, clinic patients/appointments/queue.
- NOT done: structural per-page recomposition of the long tail (see earlier list), patient app after login (no local patient), clinic/service mobile flows, widths other than 1440/390, mobile release (version bump, signed AAB, owner Play upload).
- Deployed web only: 463ac641 live.

## Final verification sweep (2026-12-13)
- Web: every dashboard route audited automatically at 1440 and 390 (lawyer 28, store 45, clinic 17 + detail pages with seeded data: order, print, customer, encounter, receipt): 0 overflow, 0 console errors, 0 unexpected 404.
  Known: store offers/[id] shows "not found" for COUPON-type offers (backend GET /store/offers/{id} returns 404 for coupons; not changed).
- Widths 360/430/768/1024/1366/1920 on 31 representative routes each: 192 checks, 0 issues.
- English / LTR: 42 routes, dir=ltr everywhere, no overflow; remaining Arabic text is user data.
- Dark mode: lawyer (8), clinic (6), store (10) pages reviewed; fixed bright panels (bg-ink panels) and light chips in dark banners.
- Mobile on emulator: shop-owner app (24 More screens + sheets), Elhusseny (10 More screens, forms, case detail tabs, hearing sheet), Open (home, product, categories), patient app (4 tabs; no booking flow exists in the app).
- Mobile AABs (signed, untested on device): Elmustashar 1.2.0+4, Elhusseny 1.2.0+11, Business 1.4.0+56, Patient 1.4.0+19 in ~/Desktop/redesign-apps-2026-12-12. Open app has no signing key.
