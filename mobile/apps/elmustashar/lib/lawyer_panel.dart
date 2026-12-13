import 'dart:async';
import 'dart:convert' show base64Decode;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show Clipboard, ClipboardData;
import 'package:platform_core/platform_core.dart';

import 'office_app.dart';
import 'common.dart';
import 'theme/templates.dart';
import 'notifications.dart';
import 'notify.dart';
import 'extra.dart';
import 'setup.dart';
import 'domains_billing.dart';
import 'forms.dart';
import 'lawyer_more.dart';
import 'design_picker.dart';
import 'theme/charts.dart';
import 'shell.dart' show PanelSection, mergedSection;
import 'admin.dart' show StaffScreen;

// ======================================================================================= labels

bool get _ar => AppLocale.isAr;
String _l(String ar, String en) => _ar ? ar : en;

const kCaseTypes = ['CIVIL', 'CRIMINAL', 'FAMILY', 'COMMERCIAL', 'LABOUR', 'REAL_ESTATE', 'ADMINISTRATIVE', 'ECONOMIC', 'INHERITANCE', 'CONTRACTS', 'IP', 'TAX', 'ARBITRATION', 'CASSATION', 'CONSULTATION', 'OTHER'];
const _typeAr = {'CIVIL': 'مدني', 'CRIMINAL': 'جنائي', 'FAMILY': 'أحوال شخصية', 'COMMERCIAL': 'تجاري', 'LABOUR': 'عمالي', 'REAL_ESTATE': 'عقاري', 'ADMINISTRATIVE': 'إداري', 'ECONOMIC': 'اقتصادي', 'INHERITANCE': 'مواريث', 'CONTRACTS': 'عقود', 'IP': 'ملكية فكرية', 'TAX': 'ضرائب', 'ARBITRATION': 'تحكيم', 'CASSATION': 'نقض', 'CONSULTATION': 'استشارة', 'OTHER': 'أخرى'};
String caseType(Object? t) => _ar ? (_typeAr['$t'] ?? '$t') : '$t'.replaceAll('_', ' ').toLowerCase();
const _statusAr = {'OPEN': 'متداولة', 'UNDER_STUDY': 'تحت الدراسة', 'CLOSED': 'مغلقة', 'WON': 'كسب', 'LOST': 'خسارة', 'SETTLED': 'صلح', 'NONE': 'بدون نتيجة',
  'PENDING': 'في الانتظار', 'APPROVED': 'مؤكد', 'DENIED': 'مرفوض', 'CANCELLED': 'ملغي', 'DONE': 'تم', 'NO_SHOW': 'لم يحضر'};
String legalStatus(Object? s) => _ar ? (_statusAr['$s'] ?? '$s') : '$s'.replaceAll('_', ' ').toLowerCase();
Color legalTone(Object? s) => switch ('$s') {
      'OPEN' => const Color(0xFF2563EB), 'UNDER_STUDY' || 'PENDING' => const Color(0xFFD98200), 'WON' || 'APPROVED' || 'DONE' => const Color(0xFF1E9E5A),
      'LOST' || 'DENIED' || 'NO_SHOW' => const Color(0xFFD14343), 'SETTLED' => const Color(0xFF0EA5E9), _ => const Color(0xFF55677A),
    };
const _stepAr = {'HEARING': 'جلسة', 'DEADLINE': 'موعد نهائي', 'FILING': 'إيداع', 'MEETING': 'اجتماع', 'OTHER': 'موعد', 'BOOKING': 'استشارة', 'NOTE': 'ملاحظة'};
String stepKind(Object? k) => _ar ? (_stepAr['$k'] ?? '$k') : '$k'.toLowerCase();
const _pmAr = {'CASH': 'نقدي', 'TRANSFER': 'تحويل بنكي', 'INSTAPAY': 'إنستاباي', 'WALLET': 'محفظة', 'CHEQUE': 'شيك', 'OTHER': 'أخرى'};

Widget legalPill(Object? s) {
  final c = legalTone(s);
  return Container(padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3), decoration: BoxDecoration(color: c.withValues(alpha: .12), borderRadius: BorderRadius.circular(20)), child: Text(legalStatus(s), style: TextStyle(color: c, fontWeight: FontWeight.w800, fontSize: 12)));
}

Color calColor(Map<String, dynamic> i) {
  if (i['kind'] == 'BOOKING') return i['status'] == 'PENDING' ? const Color(0xFFF59E0B) : const Color(0xFF14B8A6);
  if (i['kind'] == 'NOTE') return const Color(0xFFEAB308);
  if (i['stepKind'] == 'DEADLINE') return const Color(0xFFEF4444);
  if (i['stepKind'] == 'HEARING') return const Color(0xFF6366F1);
  return const Color(0xFF8B5CF6);
}

List<Map<String, dynamic>> _maps(dynamic v) => ((v as List?) ?? const []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
/// A case number kept left-to-right inside Arabic text («#2026-0001», not «0001-2026#»).
String _no(Object? n) => '\u2066#$n\u2069';
String _hm(DateTime d) => '${d.hour.toString().padLeft(2, '0')}:${d.minute.toString().padLeft(2, '0')}';
String _dayLabel(DateTime d) => '${_ar ? const ['الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت', 'الأحد'][d.weekday - 1] : const ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][d.weekday - 1]} ${d.day}/${d.month}';

List<PanelSection> lawyerSections() {
  PanelSection p(String ar, String en, IconData i, Widget Function(Ctx) build, {dynamic screen, dynamic perm, String? hideWhenScreen}) => PanelSection(ar, en, i, screen: screen, perm: perm, hideWhenScreen: hideWhenScreen, build: build);
  return [
    PanelSection('أهم إعدادات الموقع', 'Key site settings', Icons.auto_awesome_rounded, screen: 'start', group: 'start', build: (c) => SetupScreen(ctx: c)),
    PanelSection('الرئيسية', 'Home', Icons.dashboard_rounded, group: 'daily', bottom: true, build: (c) => LawyerHome(ctx: c)),
    mergedSection('المواعيد', 'Agenda', Icons.calendar_month_rounded, group: 'daily', bottom: true, hint: _l('الأجندة وطلبات الحجز', 'Agenda and booking requests'), subs: [
      p('الأجندة', 'Agenda', Icons.calendar_month_rounded, (c) => LawyerSchedule(ctx: c), screen: 'schedule'),
      p('طلبات الحجز', 'Booking requests', Icons.event_available_rounded, (c) => LawyerBookings(ctx: c), screen: 'bookings'),
    ]),
    PanelSection('القضايا', 'Cases', Icons.work_rounded, screen: 'cases', group: 'work', bottom: true, build: (c) => LawyerCases(ctx: c)),
    PanelSection('الموكلون', 'Clients', Icons.people_alt_rounded, screen: 'clients', group: 'work', bottom: true, build: (c) => LawyerClients(ctx: c)),
    PanelSection('بحث شامل', 'Search', Icons.search_rounded, screen: ['cases', 'clients'], group: 'work', hint: _l('في القضايا والموكلين', 'Across cases and clients'), build: (c) => LawyerSearch(ctx: c)),
    mergedSection('الرسائل', 'Messages', Icons.forum_rounded, group: 'talk', hint: _l('المحادثات والاستعلامات ورسائل الموكلين', 'Chats, inquiries and client messages'), subs: [
      p('المحادثات', 'Chats', Icons.forum_rounded, (c) => LawyerInbox(ctx: c), screen: 'inbox'),
      p('الاستعلامات', 'Inquiries', Icons.phone_callback_rounded, (c) => LawyerInquiries(ctx: c), screen: 'inbox'),
      p('رسائل الموكلين', 'Client messages', Icons.mark_chat_unread_rounded, (c) => LawyerMessages(ctx: c), screen: 'clients'),
    ]),
    mergedSection('الأتعاب والمصروفات', 'Fees & expenses', Icons.account_balance_wallet_rounded, group: 'talk', hint: _l('المدفوعات والمستحق والمصروفات', 'Payments, dues and expenses'), subs: [
      p('الأتعاب', 'Fees', Icons.account_balance_wallet_rounded, (c) => LawyerFinance(ctx: c), screen: 'money'),
      p('المصروفات', 'Expenses', Icons.receipt_long_rounded, (c) => LawyerExpenses(ctx: c), screen: 'money'),
      p('مصروفاتي', 'My expenses', Icons.receipt_long_rounded, (c) => LawyerExpenses(ctx: c, mine: true), perm: 'legal.expense.own', hideWhenScreen: 'money'),
    ]),
    mergedSection('موقعي وقنواتي', 'Website & channels', Icons.public_rounded, group: 'site', hint: _l('الموقع والسوشيال والمساعد والواتساب', 'Website, social, assistant and WhatsApp'), subs: [
      p('موقعي', 'My website', Icons.public_rounded, (c) => LawyerWebsite(ctx: c), screen: 'website'),
      p('السوشيال والمساعد', 'Social & assistant', Icons.hub_rounded, (c) => LawyerChannels(ctx: c), screen: 'channels'),
      p('الواتساب', 'WhatsApp', Icons.chat_rounded, (c) => WhatsAppSettings(ctx: c), screen: 'whatsapp'),
    ]),
    mergedSection('إعداد المكتب', 'Office setup', Icons.tune_rounded, group: 'site', hint: _l('الخدمات ومواعيد العمل وإعدادات الحجز', 'Services, working hours and booking settings'), subs: [
      p('الخدمات', 'Services', Icons.checklist_rounded, (c) => LawyerServices(ctx: c), screen: 'services'),
      p('مواعيد العمل', 'Working hours', Icons.schedule_rounded, (c) => LawyerHours(ctx: c), screen: ['schedule', 'settings']),
      p('إعدادات الحجز', 'Booking settings', Icons.tune_rounded, (c) => BookingSettings(ctx: c), screen: 'settings'),
    ]),
    mergedSection('الفريق والمحامون', 'Team & lawyers', Icons.badge_rounded, group: 'account', hint: _l('محامو المكتب والموظفون وصلاحياتهم', 'Office lawyers, staff and their access'), subs: [
      p('محامو المكتب', 'Office lawyers', Icons.balance_rounded, (c) => FirmLawyersScreen(ctx: c), perm: 'legal.firm.manage'),
      p('الفريق', 'Staff', Icons.badge_rounded, (c) => StaffScreen(ctx: c), perm: 'staff.manage'),
    ]),
    PanelSection('النطاقات', 'Domains', Icons.language_rounded, screen: 'domains', group: 'account', build: (c) => DomainsScreen(ctx: c)),
    if (!OfficeApp.free) PanelSection('الفواتير والاشتراك', 'Billing', Icons.credit_card_rounded, screen: 'billing', group: 'account', build: (c) => BillingScreen(ctx: c)),
    PanelSection('الإشعارات', 'Notifications', Icons.notifications_rounded, group: 'account', build: (c) => NotificationsScreen(ctx: c)),
  ];
}

/// Opens what a lawyer push is about (a booking, a case, the schedule).
bool openLegalPush(BuildContext context, Ctx c, Map<String, dynamic> d) {
  if (d['caseId'] != null) { Navigator.of(context).push(MaterialPageRoute(builder: (_) => CaseDetailPage(ctx: c, id: '${d['caseId']}'))); return true; }
  if (d['type'] == 'LEGAL_BOOKING') { Navigator.of(context).push(MaterialPageRoute(builder: (_) => Scaffold(appBar: AppBar(title: Text(_l('طلبات الحجز', 'Bookings'))), body: LawyerBookings(ctx: c)))); return true; }
  if (d['type'] == 'LEGAL_SCHEDULE') { Navigator.of(context).push(MaterialPageRoute(builder: (_) => Scaffold(appBar: AppBar(title: Text(_l('الأجندة', 'Schedule'))), body: LawyerSchedule(ctx: c)))); return true; }
  return false;
}

// ======================================================================================= home

class LawyerHome extends StatelessWidget {
  const LawyerHome({super.key, required this.ctx});
  final Ctx ctx;
  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final today = ymd(DateTime.now());
    return Async<List<dynamic>>(
      load: () async => [await ctx.api.get('lawyer/overview'), await ctx.api.get('lawyer/schedule', query: {'from': today, 'to': today})],
      builder: (context, both, reload) {
        final o = Map<String, dynamic>.from(both[0] as Map);
        final agenda = _maps(both[1]);
        final fees = s.money((o['dueMinor'] as num?) ?? 0, ctx.currency);
        final got = s.money((o['collectedThisMonthMinor'] as num?) ?? 0, ctx.currency);
        void open(String ar, String en, Widget page) => Navigator.of(context).push(MaterialPageRoute(builder: (_) => Scaffold(appBar: AppBar(title: Text(_l(ar, en))), body: page)));
        return RefreshIndicator(
          onRefresh: reload,
          child: ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 32), children: [
            _Desk(
              date: _dayLabel(DateTime.now()),
              headline: _l('${agenda.length} موعد اليوم', '${agenda.length} items today'),
              stats: [
                _DeskStat(_l('طلبات للمراجعة', 'To review'), '${o['pendingBookings'] ?? 0}', hot: ((o['pendingBookings'] as num?) ?? 0) > 0),
                _DeskStat(_l('قضايا متداولة', 'Open cases'), '${o['openCases'] ?? 0}', hint: _l('${o['underStudy'] ?? 0} تحت الدراسة', '${o['underStudy'] ?? 0} under study')),
                _DeskStat(_l('أتعاب مستحقة', 'Fees due'), fees, hot: ((o['dueMinor'] as num?) ?? 0) > 0),
                _DeskStat(_l('المحصل هذا الشهر', 'Collected this month'), got, hint: o['winRate'] == null ? null : _l('نسبة الكسب ${o['winRate']}%', 'Win rate ${o['winRate']}%')),
              ],
            ),
            const SizedBox(height: 14),
            SizedBox(height: 48, child: ListView(scrollDirection: Axis.horizontal, children: [
              if (ctx.canWrite('cases')) _QuickPill(Icons.add_rounded, _l('قضية جديدة', 'New case'), primary: true, onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => CaseFormPage(ctx: ctx)))),
              if (ctx.canSee('schedule')) _QuickPill(Icons.calendar_month_rounded, _l('الأجندة', 'Agenda'), onTap: () => open('الأجندة', 'Agenda', LawyerSchedule(ctx: ctx))),
              if (ctx.canSee('clients')) _QuickPill(Icons.people_alt_rounded, _l('الموكلون', 'Clients'), onTap: () => open('الموكلون', 'Clients', LawyerClients(ctx: ctx))),
              if (ctx.canSee('money')) _QuickPill(Icons.account_balance_wallet_rounded, _l('الأتعاب', 'Fees'), onTap: () => open('الأتعاب والمصروفات', 'Fees & expenses', LawyerFinance(ctx: ctx))),
            ])),
            const SizedBox(height: 4),
            TemplateSectionTitle(_l('اليوم', 'Today')),
            if (agenda.isEmpty) Padding(padding: const EdgeInsets.all(20), child: Center(child: Text(_l('لا مواعيد اليوم', 'Nothing today'), style: const TextStyle(color: Color(0xFF55677A))))),
            for (final i in agenda) _CalTile(ctx: ctx, item: i, onChanged: reload),
            TemplateSectionTitle(_l('الجلسات والمواعيد القادمة', 'Coming hearings & deadlines')),
            for (final u in _maps(o['upcoming'])) Card(child: ListTile(
              leading: CircleAvatar(backgroundColor: const Color(0x226366F1), child: Text('${DateTime.parse('${u['startsAt']}').toLocal().day}', style: const TextStyle(fontWeight: FontWeight.w900, color: Color(0xFF4338CA)))),
              title: Text('${u['description']}', style: const TextStyle(fontWeight: FontWeight.w800)),
              subtitle: Text('${_no(u['number'])} · ${stepKind(u['kind'])} · ${fmtDate('${u['startsAt']}')}'),
              onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => CaseDetailPage(ctx: ctx, id: '${u['caseId']}'))),
            )),
          ]),
        );
      },
    );
  }
}

/// One figure on the desk card: label, value, optional hint; `hot` lights the value in brass (something needs attention).
class _DeskStat {
  const _DeskStat(this.label, this.value, {this.hint, this.hot = false});
  final String label, value;
  final String? hint;
  final bool hot;
}

/// The top of the home screen: the date, how many things are in today's diary, and the four figures that decide the day, all on one navy card.
class _Desk extends StatelessWidget {
  const _Desk({required this.date, required this.headline, required this.stats});
  final String date, headline;
  final List<_DeskStat> stats;
  static const _ivory = Color(0xFFFBF5E6), _brass = Color(0xFFD9B97F);

  Widget _cell(_DeskStat k) => Padding(
        padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(k.label, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: _ivory.withValues(alpha: 0.68))),
          const SizedBox(height: 4),
          FittedBox(fit: BoxFit.scaleDown, alignment: AlignmentDirectional.centerStart, child: Text(k.value, style: TextStyle(fontSize: 22, fontWeight: FontWeight.w900, color: k.hot ? const Color(0xFFE6C993) : _ivory))),
          if (k.hint != null) Padding(padding: const EdgeInsets.only(top: 2), child: Text(k.hint!, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12, color: _ivory.withValues(alpha: 0.55)))),
        ]),
      );

  @override
  Widget build(BuildContext context) {
    final line = Colors.white.withValues(alpha: 0.10);
    return Container(
      decoration: BoxDecoration(borderRadius: BorderRadius.circular(26), gradient: const LinearGradient(begin: AlignmentDirectional.topStart, end: AlignmentDirectional.bottomEnd, colors: [Color(0xFF0B1730), Color(0xFF1B3366)]), boxShadow: [BoxShadow(color: const Color(0xFF0B1730).withValues(alpha: 0.28), blurRadius: 26, offset: const Offset(0, 12))]),
      clipBehavior: Clip.antiAlias,
      child: Stack(children: [
        PositionedDirectional(top: -70, end: -50, child: Container(width: 230, height: 230, decoration: BoxDecoration(shape: BoxShape.circle, gradient: RadialGradient(colors: [const Color(0xFF4D6CB3).withValues(alpha: 0.30), Colors.transparent])))),
        Padding(padding: const EdgeInsets.fromLTRB(18, 18, 18, 16), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(date, style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800, color: _brass)),
          const SizedBox(height: 6),
          Text(headline, style: const TextStyle(fontSize: 30, fontWeight: FontWeight.w900, color: _ivory, height: 1.15)),
          const SizedBox(height: 16),
          Container(
            decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.06), borderRadius: BorderRadius.circular(18), border: Border.all(color: line)),
            child: Column(children: [
              Row(children: [Expanded(child: _cell(stats[0])), Container(width: 1, height: 64, color: line), Expanded(child: _cell(stats[1]))]),
              Container(height: 1, color: line),
              Row(children: [Expanded(child: _cell(stats[2])), Container(width: 1, height: 64, color: line), Expanded(child: _cell(stats[3]))]),
            ]),
          ),
        ])),
      ]),
    );
  }
}

/// A shortcut under the desk card: one tap to the screen a lawyer reaches for most.
class _QuickPill extends StatelessWidget {
  const _QuickPill(this.icon, this.label, {required this.onTap, this.primary = false});
  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final bool primary;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsetsDirectional.only(end: 10),
        child: Material(
          color: primary ? const Color(0xFF14213D) : Colors.white,
          shape: StadiumBorder(side: BorderSide(color: primary ? Colors.transparent : const Color(0xFFDCE6F3))),
          child: InkWell(
            customBorder: const StadiumBorder(),
            onTap: onTap,
            child: Padding(padding: const EdgeInsets.symmetric(horizontal: 16), child: Row(mainAxisSize: MainAxisSize.min, children: [
              Icon(icon, size: 19, color: primary ? const Color(0xFFD9B97F) : const Color(0xFF14213D)),
              const SizedBox(width: 8),
              Text(label, style: TextStyle(fontWeight: FontWeight.w800, fontSize: 14, color: primary ? Colors.white : const Color(0xFF14213D))),
            ])),
          ),
        ),
      );
}

class _CalTile extends StatelessWidget {
  const _CalTile({required this.ctx, required this.item, required this.onChanged});
  final Ctx ctx;
  final Map<String, dynamic> item;
  final Future<void> Function() onChanged;
  @override
  Widget build(BuildContext context) {
    final i = item;
    final c = calColor(i);
    final at = DateTime.parse('${i['startsAt']}').toLocal();
    return Card(
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: () {
          if (i['caseId'] != null) { Navigator.of(context).push(MaterialPageRoute(builder: (_) => CaseDetailPage(ctx: ctx, id: '${i['caseId']}'))).then((_) => onChanged()); return; }
          if (i['phone'] != null) dial('${i['phone']}');
        },
        child: IntrinsicHeight(child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Container(width: 5, color: c),
          Expanded(child: Padding(padding: const EdgeInsets.all(12), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('${i['allDay'] == true ? _l('طوال اليوم', 'All day') : _hm(at)} · ${stepKind(i['kind'] == 'STEP' ? i['stepKind'] : i['kind'])}${i['caseNumber'] != null ? ' · ${_no(i['caseNumber'])}' : ''}', style: TextStyle(color: c, fontWeight: FontWeight.w800, fontSize: 12)),
            const SizedBox(height: 2),
            Text('${i['title']}', style: TextStyle(fontWeight: FontWeight.w800, decoration: i['done'] == true ? TextDecoration.lineThrough : null)),
            if ('${i['location'] ?? ''}'.isNotEmpty) Text('${i['location']}', style: const TextStyle(fontSize: 12, color: Color(0xFF55677A))),
          ]))),
          if (i['kind'] == 'BOOKING' && i['phone'] != null) IconButton(tooltip: AppLocale.isAr ? 'إرسال رسالة' : 'Message', onPressed: () => whatsapp('${i['phone']}'), icon: const Icon(Icons.chat_rounded, color: Color(0xFF1E9E5A))),
          if (i['kind'] == 'NOTE' && ctx.canWrite('schedule')) IconButton(tooltip: AppLocale.isAr ? 'حذف' : 'Delete', onPressed: () async { if (await confirm(context, _l('حذف الملاحظة؟', 'Delete this note?'), danger: true) && context.mounted && await run(context, () => ctx.api.delete('lawyer/schedule/notes/${i['id']}'))) await onChanged(); }, icon: const Icon(Icons.delete_outline_rounded)),
        ])),
      ),
    );
  }
}

// ======================================================================================= schedule

class LawyerSchedule extends StatefulWidget {
  const LawyerSchedule({super.key, required this.ctx});
  final Ctx ctx;
  @override
  State<LawyerSchedule> createState() => _LawyerScheduleState();
}

class _LawyerScheduleState extends State<LawyerSchedule> {
  late DateTime _day = DateTime(DateTime.now().year, DateTime.now().month, DateTime.now().day);
  late DateTime _weekStart = _startOfWeek(_day);
  List<Map<String, dynamic>>? _items;
  Object? _error;

  static DateTime _startOfWeek(DateTime d) => d.subtract(Duration(days: (d.weekday + 1) % 7));   // Saturday first

  @override
  void initState() { super.initState(); _load(); }

  Future<void> _load() async {
    try {
      final r = await widget.ctx.api.get('lawyer/schedule', query: {'from': ymd(_weekStart), 'to': ymd(_weekStart.add(const Duration(days: 6)))});
      if (mounted) setState(() { _items = _maps(r); _error = null; });
    } catch (e) { if (mounted) setState(() => _error = e); }
  }

  void _week(int n) { setState(() { _weekStart = _weekStart.add(Duration(days: 7 * n)); _day = _weekStart; _items = null; }); _load(); }

  Future<void> _add() async {
    final ok = await showModalBottomSheet<bool>(context: context, isScrollControlled: true, showDragHandle: true, builder: (_) => _AddToSchedule(ctx: widget.ctx, day: _day));
    if (ok == true) _load();
  }

  @override
  Widget build(BuildContext context) {
    final days = List.generate(7, (i) => _weekStart.add(Duration(days: i)));
    final todays = (_items ?? []).where((i) { final d = DateTime.parse('${i['startsAt']}').toLocal(); return d.year == _day.year && d.month == _day.month && d.day == _day.day; }).toList();
    int countOn(DateTime d) => (_items ?? []).where((i) { final x = DateTime.parse('${i['startsAt']}').toLocal(); return x.year == d.year && x.month == d.month && x.day == d.day; }).length;
    final now = DateTime.now();
    return Scaffold(
      backgroundColor: Colors.transparent,
      floatingActionButton: widget.ctx.canWrite('schedule') ? FloatingActionButton.extended(onPressed: _add, icon: const Icon(Icons.add_rounded), label: Text(_l('إضافة', 'Add'))) : null,
      body: Column(children: [
        Padding(padding: const EdgeInsets.fromLTRB(8, 6, 8, 0), child: Row(children: [
          IconButton(tooltip: AppLocale.isAr ? 'التالي' : 'Next', onPressed: () => _week(-1), icon: Icon(_ar ? Icons.chevron_right_rounded : Icons.chevron_left_rounded)),
          Expanded(child: Text('${_weekStart.day}/${_weekStart.month} – ${days.last.day}/${days.last.month}/${days.last.year}', textAlign: TextAlign.center, style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16))),
          TextButton(onPressed: () { setState(() { _day = DateTime(now.year, now.month, now.day); _weekStart = _startOfWeek(_day); _items = null; }); _load(); }, child: Text(_l('اليوم', 'Today'))),
          IconButton(tooltip: AppLocale.isAr ? 'السابق' : 'Previous', onPressed: () => _week(1), icon: Icon(_ar ? Icons.chevron_left_rounded : Icons.chevron_right_rounded)),
        ])),
        Padding(padding: const EdgeInsets.fromLTRB(10, 2, 10, 6), child: Row(children: [
          for (final d in days) Expanded(child: Padding(padding: const EdgeInsets.symmetric(horizontal: 3), child: InkWell(
            borderRadius: BorderRadius.circular(18),
            onTap: () => setState(() => _day = d),
            child: AnimatedContainer(
              duration: const Duration(milliseconds: 260), curve: Curves.easeOutCubic, height: 78,
              decoration: BoxDecoration(
                color: d == _day ? const Color(0xFF14213D) : Theme.of(context).cardColor,
                borderRadius: BorderRadius.circular(18),
                border: Border.all(color: d.year == now.year && d.month == now.month && d.day == now.day && d != _day ? const Color(0xFFB08D57) : Colors.transparent, width: 1.6),
                boxShadow: [BoxShadow(color: const Color(0xFF14213D).withValues(alpha: d == _day ? 0.25 : 0.07), blurRadius: d == _day ? 14 : 8, offset: const Offset(0, 4))],
              ),
              child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                Text(_ar ? const ['ن', 'ث', 'ر', 'خ', 'ج', 'س', 'ح'][d.weekday - 1] : const ['M', 'T', 'W', 'T', 'F', 'S', 'S'][d.weekday - 1], style: TextStyle(fontSize: 12, color: d == _day ? Colors.white70 : const Color(0xFF55677A))),
                const SizedBox(height: 2),
                Text('${d.day}', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 19, color: d == _day ? Colors.white : null)),
                const SizedBox(height: 3),
                AnimatedContainer(duration: const Duration(milliseconds: 200), width: countOn(d) > 0 ? 18 : 6, height: 6, decoration: BoxDecoration(color: countOn(d) > 0 ? const Color(0xFFB08D57) : Colors.transparent, borderRadius: BorderRadius.circular(6))),
              ]),
            ),
          ))),
        ])),
        Expanded(child: _error != null ? errorState(_error!, _load) : _items == null ? const Center(child: CircularProgressIndicator()) : RefreshIndicator(
          onRefresh: _load,
          child: ListView(padding: const EdgeInsets.fromLTRB(16, 6, 16, 96), children: [
            Text(_dayLabel(_day), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 17)),
            const SizedBox(height: 6),
            if (todays.isEmpty) templateEmpty(context, _l('لا شيء في هذا اليوم — اضغط إضافة', 'Nothing on this day — tap Add'), icon: Icons.event_available_rounded),
            for (final i in todays) _CalTile(ctx: widget.ctx, item: i, onChanged: _load),
          ]),
        )),
      ]),
    );
  }
}

/// Add from the schedule: a case step (pick a case or create one here), a note, or a session booked by phone.
class _AddToSchedule extends StatefulWidget {
  const _AddToSchedule({required this.ctx, required this.day});
  final Ctx ctx;
  final DateTime day;
  @override
  State<_AddToSchedule> createState() => _AddToScheduleState();
}

class _AddToScheduleState extends State<_AddToSchedule> {
  final fe = FieldErrors();
  String kind = 'STEP', stepK = 'HEARING';
  late DateTime at = DateTime(widget.day.year, widget.day.month, widget.day.day, 10);
  final title = TextEditingController(), body = TextEditingController(), location = TextEditingController(), phone = TextEditingController(), caseTitle = TextEditingController();
  Map<String, dynamic>? pickedCase;
  bool newCase = false, busy = false;
  String newType = 'CIVIL';

  @override
  void initState() { super.initState(); fe.addListener(() { if (mounted) setState(() {}); }); }

  Future<void> _pickCase() async {
    final c = await showModalBottomSheet<Map<String, dynamic>>(context: context, isScrollControlled: true, showDragHandle: true, builder: (_) => _CasePicker(ctx: widget.ctx));
    if (c != null) setState(() { pickedCase = c; fe.clear('caseId'); });
  }

  Future<void> _save() async {
    final ok = fe.check({
      if (kind == 'STEP') 'step.description': title.text.trim().isEmpty ? _l('اكتب وصف الموعد', 'Describe this step') : null,
      if (kind == 'NOTE') 'title': title.text.trim().isEmpty ? _l('اكتب الملاحظة', 'Write the note') : null,
      if (kind == 'BOOKING') 'name': title.text.trim().isEmpty ? _l('اكتب اسم الموكل', "Write the client's name") : null,
      if (kind == 'STEP' && !newCase && pickedCase == null) 'caseId': _l('اختر قضية أو أنشئ واحدة جديدة', 'Pick a case or create a new one'),
      if (newCase && caseTitle.text.trim().length < 3) 'newCase.title': _l('اكتب عنوانًا واضحًا للقضية', 'Give the case a clear title'),
    });
    if (!ok) return;
    setState(() => busy = true);
    final nc = newCase ? {'title': caseTitle.text.trim(), 'caseType': newType} : null;
    final done = await runForm(context, fe, () async {
      if (kind == 'STEP') {
        await widget.ctx.api.post('lawyer/schedule/steps', {'caseId': newCase ? null : pickedCase?['id'], 'newCase': nc, 'step': {'kind': stepK, 'startsAt': at.toUtc().toIso8601String(), 'description': title.text.trim(), 'location': location.text.trim()}});
      } else if (kind == 'NOTE') {
        await widget.ctx.api.post('lawyer/schedule/notes', {'startsAt': at.toUtc().toIso8601String(), 'title': title.text.trim(), 'body': body.text.trim(), 'caseId': newCase ? null : pickedCase?['id'], 'newCase': nc});
      } else {
        await widget.ctx.api.post('lawyer/bookings', {'name': title.text.trim(), 'phone': phone.text.trim(), 'topic': body.text.trim(), 'startsAt': at.toUtc().toIso8601String(), 'caseId': pickedCase?['id']});
      }
    });
    if (!mounted) return;
    setState(() => busy = false);
    if (done) Navigator.pop(context, true);
  }

  @override
  Widget build(BuildContext context) {
    Widget err(String p) => fe.of(p) == null ? const SizedBox.shrink() : Text(fe.of(p)!, style: const TextStyle(color: Color(0xFFD14343), fontWeight: FontWeight.w700, fontSize: 12));
    return Padding(
      padding: EdgeInsets.fromLTRB(18, 0, 18, MediaQuery.of(context).viewInsets.bottom + 16),
      child: SingleChildScrollView(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
        SegmentedButton<String>(segments: [ButtonSegment(value: 'STEP', label: Text(_l('جلسة/موعد', 'Hearing'))), ButtonSegment(value: 'NOTE', label: Text(_l('ملاحظة', 'Note'))), ButtonSegment(value: 'BOOKING', label: Text(_l('استشارة', 'Session')))], selected: {kind}, onSelectionChanged: (v) => setState(() { kind = v.first; fe.clear(); })),
        const SizedBox(height: 12),
        if (kind == 'STEP') Wrap(spacing: 6, children: [for (final k in const ['HEARING', 'DEADLINE', 'FILING', 'MEETING', 'OTHER']) ChoiceChip(label: Text(stepKind(k)), selected: stepK == k, onSelected: (_) => setState(() => stepK = k))]),
        const SizedBox(height: 8),
        tf(title, kind == 'STEP' ? _l('ما هو؟ (مثال: الجلسة الأولى)', 'What is it?') : kind == 'NOTE' ? _l('الملاحظة', 'Note') : _l('اسم الموكل', 'Client name'), fe: fe, field: kind == 'STEP' ? 'step.description' : kind == 'NOTE' ? 'title' : 'name'),
        if (kind == 'BOOKING') tf(phone, _l('الموبايل', 'Phone'), ltr: true, fe: fe, field: 'phone'),
        if (kind == 'STEP') tf(location, _l('المكان', 'Place')),
        if (kind != 'STEP') tf(body, kind == 'NOTE' ? _l('التفاصيل', 'Details') : _l('الموضوع', 'Topic'), lines: 2),
        ListTile(
          key: fe.key('startsAt'), contentPadding: EdgeInsets.zero, leading: const Icon(Icons.event_rounded),
          title: Text('${_dayLabel(at)}  ${_hm(at)}', style: const TextStyle(fontWeight: FontWeight.w800)),
          subtitle: fe.of('startsAt') != null ? Text(fe.of('startsAt')!, style: const TextStyle(color: Color(0xFFD14343))) : null,
          onTap: () async {
            final d = await showDatePicker(context: context, firstDate: DateTime.now().subtract(const Duration(days: 365)), lastDate: DateTime.now().add(const Duration(days: 730)), initialDate: at);
            if (d == null || !context.mounted) return;
            final t = await showTimePicker(context: context, initialTime: TimeOfDay.fromDateTime(at));
            setState(() => at = DateTime(d.year, d.month, d.day, t?.hour ?? at.hour, t?.minute ?? at.minute));
          },
        ),
        const Divider(),
        Row(children: [
          Expanded(child: Text(_l('القضية', 'Case') + (kind == 'STEP' ? '' : _l(' (اختياري)', ' (optional)')), style: const TextStyle(fontWeight: FontWeight.w800))),
          if (kind != 'BOOKING') ChoiceChip(label: Text(_l('+ قضية جديدة', '+ New case')), selected: newCase, onSelected: (v) => setState(() { newCase = v; if (v) pickedCase = null; })),
        ]),
        const SizedBox(height: 6),
        if (newCase) ...[
          tf(caseTitle, _l('عنوان القضية', 'Case title'), fe: fe, field: 'newCase.title'),
          DropdownButtonFormField<String>(initialValue: newType, decoration: InputDecoration(labelText: _l('نوع القضية', 'Case type'), isDense: true), items: [for (final t in kCaseTypes) DropdownMenuItem(value: t, child: Text(caseType(t)))], onChanged: (v) => setState(() => newType = v ?? newType)),
        ] else OutlinedButton.icon(key: fe.key('caseId'), onPressed: _pickCase, icon: const Icon(Icons.work_outline_rounded), label: Text(pickedCase == null ? _l('اختر من القضايا الحالية', 'Pick from current cases') : '${_no(pickedCase!['number'])} · ${pickedCase!['title']}', overflow: TextOverflow.ellipsis)),
        err('caseId'),
        const SizedBox(height: 14),
        if (kind != 'NOTE') Text(_l('سيصلك تنبيه قبل الموعد بساعة', 'You get a reminder one hour before'), style: const TextStyle(fontSize: 12, color: Color(0xFF4338CA))),
        const SizedBox(height: 10),
        FilledButton(onPressed: busy ? null : _save, child: busy ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2)) : Text(_l('حفظ', 'Save'))),
      ])),
    );
  }
}

class _CasePicker extends StatefulWidget {
  const _CasePicker({required this.ctx});
  final Ctx ctx;
  @override
  State<_CasePicker> createState() => _CasePickerState();
}

class _CasePickerState extends State<_CasePicker> {
  final q = TextEditingController();
  List<Map<String, dynamic>> res = [];
  @override
  void initState() { super.initState(); _load(); }
  Future<void> _load() async {
    try {
      final r = await widget.ctx.api.get('lawyer/cases', query: {'pageSize': '30', 'status': 'OPEN,UNDER_STUDY', if (q.text.trim().isNotEmpty) 'q': q.text.trim()}) as Map;
      if (mounted) setState(() => res = _maps(r['data']));
    } catch (_) {}
  }
  @override
  Widget build(BuildContext context) => SizedBox(height: MediaQuery.of(context).size.height * .75, child: Column(children: [
        Padding(padding: const EdgeInsets.symmetric(horizontal: 16), child: TextField(controller: q, onChanged: (_) => _load(), decoration: InputDecoration(prefixIcon: const Icon(Icons.search_rounded), hintText: _l('بالرقم أو العنوان أو الموكل', 'Number, title or client')))),
        Expanded(child: ListView(children: [for (final c in res) ListTile(title: Text('${_no(c['number'])} · ${c['title']}', style: const TextStyle(fontWeight: FontWeight.w800)), subtitle: Text('${c['clientNames'] ?? ''}'), onTap: () => Navigator.pop(context, c))])),
      ]));
}

// ======================================================================================= bookings

class LawyerBookings extends StatefulWidget {
  const LawyerBookings({super.key, required this.ctx});
  final Ctx ctx;
  @override
  State<LawyerBookings> createState() => _LawyerBookingsState();
}

class _LawyerBookingsState extends State<LawyerBookings> {
  final int _n = 0;
  bool _linked = true;

  @override
  void initState() { super.initState(); officeLinked(widget.ctx).then((v) { if (mounted) setState(() => _linked = v); }); }

  Future<void> _deny(Map<String, dynamic> b, Future<void> Function() reload, bool notify) async {
    final note = TextEditingController();
    final ok = await showModalBottomSheet<bool>(context: context, isScrollControlled: true, showDragHandle: true, builder: (c) => StatefulBuilder(builder: (c, set) => Padding(
          padding: EdgeInsets.fromLTRB(18, 0, 18, MediaQuery.of(c).viewInsets.bottom + 16),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text(_l('رفض طلب ${b['guestName']}', "Deny ${b['guestName']}'s request"), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 17)),
            const SizedBox(height: 8),
            Wrap(spacing: 6, runSpacing: 6, children: [for (final r in [_l('الموعد لم يعد متاحًا — برجاء اختيار موعد آخر', 'This time is no longer available'), _l('الموضوع خارج نطاق تخصصي', 'Outside my practice'), _l('برجاء الاتصال بالمكتب', 'Please call the office')]) ActionChip(label: Text(r), onPressed: () => set(() => note.text = r))]),
            const SizedBox(height: 8),
            TextField(controller: note, maxLines: 2, decoration: InputDecoration(labelText: _l('السبب (يظهر للعميل)', 'Reason (shown to the client)'))),
            const SizedBox(height: 10),
            FilledButton(style: FilledButton.styleFrom(backgroundColor: const Color(0xFFD14343)), onPressed: () => note.text.trim().isEmpty ? null : Navigator.pop(c, true), child: Text(_l('رفض', 'Deny'))),
          ]),
        )));
    if (ok == true && mounted && await run(context, () => widget.ctx.api.put('lawyer/bookings/${b['id']}', {'status': 'DENIED', 'note': note.text.trim(), 'notifyClient': notify}))) await reload();
  }

  Future<void> _move(Map<String, dynamic> b, Future<void> Function() reload, bool notify) async {
    final start = DateTime.parse('${b['startsAt']}').toLocal();
    final d = await showDatePicker(context: context, firstDate: DateTime.now().subtract(const Duration(days: 1)), lastDate: DateTime.now().add(const Duration(days: 365)), initialDate: start.isBefore(DateTime.now()) ? DateTime.now() : start);
    if (d == null || !mounted) return;
    final slots = ((await widget.ctx.api.get('lawyer/slots', query: {'date': ymd(d)})) as List).cast<String>();
    if (!mounted) return;
    if (slots.isEmpty) { toast(context, _l('لا توجد أوقات متاحة في هذا اليوم', 'No free times this day'), isError: true); return; }
    final picked = await showModalBottomSheet<String>(context: context, showDragHandle: true, builder: (c) => Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 16), child: Wrap(spacing: 8, runSpacing: 8, children: [
          for (final sl in slots) ActionChip(label: Text(_hm(DateTime.parse(sl).toLocal())), onPressed: () => Navigator.pop(c, sl)),
        ])));
    if (picked != null && mounted && await run(context, () => widget.ctx.api.put('lawyer/bookings/${b['id']}', {'status': 'APPROVED', 'startsAt': picked, 'notifyClient': notify}))) await reload();
  }

  /// Everything about one booking request and every action on it in one place; each action tells the client on WhatsApp (ticked by default).
  Future<void> _details(Map<String, dynamic> b, Future<void> Function() reload) async {
    final ctx = widget.ctx;
    final at = DateTime.parse('${b['startsAt']}').toLocal();
    final pending = b['status'] == 'PENDING', approved = b['status'] == 'APPROVED';
    final write = ctx.canWrite('bookings') && (pending || approved);
    var notify = true;
    Widget fact(IconData i, Widget w) => Padding(padding: const EdgeInsets.symmetric(vertical: 5), child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [Icon(i, size: 18, color: const Color(0xFF55677A)), const SizedBox(width: 10), Expanded(child: w)]));
    final r = await showModalBottomSheet<String>(context: context, isScrollControlled: true, showDragHandle: true, builder: (c) => StatefulBuilder(builder: (c, set) => SafeArea(child: SingleChildScrollView(
      padding: EdgeInsets.fromLTRB(18, 0, 18, MediaQuery.of(c).viewInsets.bottom + 16),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [Expanded(child: Text('${b['guestName']}', style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 19))), legalPill(b['status'])]),
        Text('#${b['code']}', style: const TextStyle(color: Color(0xFF55677A), fontWeight: FontWeight.w700)),
        const SizedBox(height: 8),
        Container(padding: const EdgeInsets.all(12), decoration: BoxDecoration(color: const Color(0x0A000000), borderRadius: BorderRadius.circular(14)), child: Column(children: [
          fact(Icons.event_rounded, Text('${_dayLabel(at)} ${at.day}/${at.month}  ${_hm(at)}', style: const TextStyle(fontWeight: FontWeight.w800))),
          fact(Icons.work_outline_rounded, Text(dotted([b['serviceName'] ?? _l('استشارة', 'Consultation'), if ((b['priceMinor'] as num? ?? 0) > 0) fmtMoney(b['priceMinor'] as num)]))),
          fact(Icons.phone_rounded, Row(children: [Text(localPhone(b['guestPhone']), textDirection: TextDirection.ltr), const Spacer(), IconButton(tooltip: AppLocale.isAr ? 'اتصال' : 'Call', visualDensity: VisualDensity.compact, onPressed: () => dial('${b['guestPhone']}'), icon: const Icon(Icons.call_rounded)), IconButton(tooltip: AppLocale.isAr ? 'إرسال رسالة' : 'Message', visualDensity: VisualDensity.compact, onPressed: () => whatsapp('${b['guestPhone']}', _l('مرحبًا ${b['guestName']}، بخصوص حجزك ${b['code']}:', 'Hello ${b['guestName']}, about your booking ${b['code']}:')), icon: const Icon(Icons.chat_rounded, color: Color(0xFF1E9E5A)))])),
          if ('${b['caseType'] ?? ''}'.isNotEmpty) fact(Icons.folder_open_rounded, Text('${b['caseType']}')),
          if ('${b['topic'] ?? ''}'.isNotEmpty) fact(Icons.chat_bubble_outline_rounded, Text('${b['topic']}')),
          if ('${b['decisionNote'] ?? ''}'.isNotEmpty) fact(Icons.info_outline_rounded, Text('${b['decisionNote']}')),
        ])),
        BookingLawyerPicker(ctx: ctx, booking: b, onChanged: () { reload(); }),
        if (write) ...[
          NotifyClientBox(value: notify, linked: _linked, onChanged: (v) => set(() => notify = v)),
          if (pending) Row(children: [
            Expanded(child: FilledButton.icon(onPressed: () => Navigator.pop(c, 'approve:${_linked && notify}'), icon: const Icon(Icons.check_rounded), label: Text(_l('قبول', 'Approve')), style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(50)))),
            const SizedBox(width: 10),
            Expanded(child: OutlinedButton(onPressed: () => Navigator.pop(c, 'deny:${_linked && notify}'), style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(50)), child: Text(_l('رفض', 'Deny')))),
          ]),
          const SizedBox(height: 8),
          Wrap(spacing: 8, runSpacing: 6, children: [
            OutlinedButton.icon(onPressed: () => Navigator.pop(c, 'move:${_linked && notify}'), icon: const Icon(Icons.event_repeat_rounded, size: 18), label: Text(_l('تغيير الموعد', 'Move'))),
            if (approved && at.isAfter(DateTime.now())) OutlinedButton(onPressed: () => Navigator.pop(c, 'cancel:${_linked && notify}'), child: Text(_l('إلغاء الحجز', 'Cancel booking'))),
            if (approved && at.isBefore(DateTime.now())) OutlinedButton(onPressed: () => Navigator.pop(c, 'done:${_linked && notify}'), child: Text(_l('تم', 'Done'))),
            if (approved && at.isBefore(DateTime.now())) OutlinedButton(onPressed: () => Navigator.pop(c, 'noshow:${_linked && notify}'), child: Text(_l('لم يحضر', 'No-show'))),
          ]),
        ],
        if (ctx.canWrite('bookings') && b['clientId'] == null && (pending || approved)) TextButton.icon(onPressed: () => Navigator.pop(c, 'convert:false'), icon: const Icon(Icons.person_add_alt_1_rounded), label: Text(_l('تحويل إلى موكل', 'Convert to client'))),
        if (b['clientId'] != null) TextButton.icon(onPressed: () => Navigator.pop(c, 'client:false'), icon: const Icon(Icons.person_rounded), label: Text(_l('فتح الموكل', 'Open the client'))),
      ]),
    ))));
    if (r == null || !mounted) return;
    final parts = r.split(':'), act = parts[0], tell = parts[1] == 'true';
    Future<void> put(String status) async { if (await run(context, () => ctx.api.put('lawyer/bookings/${b['id']}', {'status': status, 'notifyClient': tell}))) await reload(); }
    switch (act) {
      case 'approve': await put('APPROVED');
      case 'deny': await _deny(b, reload, tell);
      case 'move': await _move(b, reload, tell);
      case 'cancel': await put('CANCELLED');
      case 'done': await put('DONE');
      case 'noshow': await put('NO_SHOW');
      case 'convert': if (await run(context, () => ctx.api.post('lawyer/bookings/${b['id']}/convert-client', {}))) { if (mounted) toast(context, _l('تم تحويله إلى موكل', 'Converted to a client')); await reload(); }
      case 'client': if (mounted) Navigator.of(context).push(MaterialPageRoute(builder: (_) => ClientDetailPage(ctx: ctx, id: '${b['clientId']}')));
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final ctx = widget.ctx;
    return PagedList(
      key: ValueKey('bk$_n'),
      api: ctx.api,
      path: 'lawyer/bookings',
      searchHint: _l('الاسم أو الموبايل أو الكود', 'Name, phone or code'),
      filterParam: 'status',
      filters: [('PENDING', legalStatus('PENDING')), ('APPROVED', legalStatus('APPROVED')), ('', s.all), ('DONE', legalStatus('DONE')), ('DENIED', legalStatus('DENIED')), ('CANCELLED', legalStatus('CANCELLED'))],
      dateRange: true, futureDates: true,
      emptyText: _l('لا توجد حجوزات — شارك رابط موقعك ليحجز العملاء', 'No bookings — share your website link'),
      itemBuilder: (c, b, reload) {
        final at = DateTime.parse('${b['startsAt']}').toLocal();
        final pending = b['status'] == 'PENDING';
        return Card(clipBehavior: Clip.antiAlias, child: InkWell(onTap: () => _details(b, reload), child: Padding(padding: const EdgeInsets.all(12), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            Container(width: 52, height: 56, alignment: Alignment.center, decoration: BoxDecoration(color: pending ? const Color(0x22F59E0B) : const Color(0x2214B8A6), borderRadius: BorderRadius.circular(14)),
                child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [Text('${at.day}', style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 20)), Text(_hm(at), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700))])),
            const SizedBox(width: 12),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('${b['guestName']}', style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16)),
              Text(dotted([_dayLabel(at), b['serviceName']]), style: const TextStyle(color: Color(0xFF55677A), fontSize: 12)),
            ])),
            legalPill(b['status']),
          ]),
          if ('${b['topic'] ?? ''}'.isNotEmpty) Container(margin: const EdgeInsets.only(top: 8), padding: const EdgeInsets.all(10), decoration: BoxDecoration(color: const Color(0x0A000000), borderRadius: BorderRadius.circular(10)), child: Text('${b['topic']}')),
          if (b['lawyerName'] != null) Padding(padding: const EdgeInsets.only(top: 6), child: Row(children: [const Icon(Icons.person_rounded, size: 16, color: Color(0xFF55677A)), const SizedBox(width: 4), Text('${b['lawyerName']}', style: const TextStyle(fontWeight: FontWeight.w700))])),
          const SizedBox(height: 6),
          Wrap(spacing: 6, runSpacing: 4, children: [
            ActionChip(avatar: const Icon(Icons.phone_rounded, size: 16), label: Text(localPhone(b['guestPhone']), textDirection: TextDirection.ltr), onPressed: () => dial('${b['guestPhone']}')),
            ActionChip(avatar: const Icon(Icons.chat_rounded, size: 16), label: const Text('WhatsApp'), onPressed: () => whatsapp('${b['guestPhone']}', _l('مرحبًا ${b['guestName']}، بخصوص حجزك ${b['code']}:', 'Hello ${b['guestName']}, about your booking ${b['code']}:'))),
            if (ctx.canWrite('bookings') && pending) FilledButton.icon(onPressed: () async { if (await run(c, () => ctx.api.put('lawyer/bookings/${b['id']}', {'status': 'APPROVED'}))) await reload(); }, icon: const Icon(Icons.check_rounded, size: 18), label: Text(_l('موافقة', 'Approve'))),
            if (ctx.canWrite('bookings') && pending) OutlinedButton(onPressed: () => _deny(b, reload, true), child: Text(_l('رفض', 'Deny'))),
            if (ctx.canWrite('bookings') && (pending || b['status'] == 'APPROVED')) TextButton(onPressed: () => _move(b, reload, true), child: Text(_l('تغيير الموعد', 'Move'))),
            if (ctx.canWrite('bookings') && b['status'] == 'APPROVED' && at.isBefore(DateTime.now())) TextButton(onPressed: () async { if (await run(c, () => ctx.api.put('lawyer/bookings/${b['id']}', {'status': 'DONE'}))) await reload(); }, child: Text(_l('تم', 'Done'))),
          ]),
        ]))));
      },
    );
  }
}

// ======================================================================================= cases

class LawyerCases extends StatefulWidget {
  const LawyerCases({super.key, required this.ctx, this.clientId});
  final Ctx ctx;
  final String? clientId;
  @override
  State<LawyerCases> createState() => _LawyerCasesState();
}

class _LawyerCasesState extends State<LawyerCases> {
  final Set<String> _status = {}, _outcome = {}, _types = {};
  int _n = 0;

  Future<void> _types_() async {
    final picked = Set<String>.from(_types);
    final ok = await showModalBottomSheet<bool>(context: context, showDragHandle: true, builder: (c) => StatefulBuilder(builder: (c, set) => Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 16), child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(_l('نوع القضية', 'Case type'), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 17)),
          const SizedBox(height: 8),
          Wrap(spacing: 6, runSpacing: 6, children: [for (final t in kCaseTypes) FilterChip(label: Text(caseType(t)), selected: picked.contains(t), onSelected: (v) => set(() => v ? picked.add(t) : picked.remove(t)))]),
          const SizedBox(height: 12),
          FilledButton(onPressed: () => Navigator.pop(c, true), child: Text(_l('عرض النتائج', 'Show results'))),
        ]))));
    if (ok == true) setState(() { _types..clear()..addAll(picked); _n++; });
  }

  Widget _chip(String label, Set<String> set, String v, Color color) => Padding(padding: const EdgeInsets.symmetric(horizontal: 3), child: FilterChip(
        label: Text(label), selected: set.contains(v), showCheckmark: false, selectedColor: color.withValues(alpha: .18),
        avatar: CircleAvatar(radius: 5, backgroundColor: color), onSelected: (x) => setState(() { x ? set.add(v) : set.remove(v); _n++; })));

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final ctx = widget.ctx;
    return PagedList(
      key: ValueKey('cases$_n'),
      api: ctx.api,
      path: 'lawyer/cases',
      query: {if (_status.isNotEmpty) 'status': _status.join(','), if (_outcome.isNotEmpty) 'outcome': _outcome.join(','), if (_types.isNotEmpty) 'type': _types.join(','), if (widget.clientId != null) 'clientId': widget.clientId},
      searchHint: _l('العنوان أو الرقم أو الخصم أو الموكل', 'Title, number, opponent or client'),
      dateRange: true, dateLabel: _l('تاريخ الفتح', 'Opened'),
      extraFilters: [
        _chip(legalStatus('OPEN'), _status, 'OPEN', legalTone('OPEN')),
        _chip(legalStatus('UNDER_STUDY'), _status, 'UNDER_STUDY', legalTone('UNDER_STUDY')),
        _chip(legalStatus('CLOSED'), _status, 'CLOSED', legalTone('CLOSED')),
        _chip(legalStatus('WON'), _outcome, 'WON', legalTone('WON')),
        _chip(legalStatus('LOST'), _outcome, 'LOST', legalTone('LOST')),
        Padding(padding: const EdgeInsets.symmetric(horizontal: 3), child: ActionChip(avatar: const Icon(Icons.category_rounded, size: 16), label: Text(_types.isEmpty ? _l('النوع', 'Type') : '${_l('النوع', 'Type')} (${_types.length})'), onPressed: _types_)),
      ],
      fab: ctx.canWrite('cases') ? FloatingActionButton.extended(onPressed: () async {
        final id = await Navigator.of(context).push<String>(MaterialPageRoute(builder: (_) => CaseFormPage(ctx: ctx, clientId: widget.clientId)));
        if (id != null && context.mounted) { setState(() => _n++); Navigator.of(context).push(MaterialPageRoute(builder: (_) => CaseDetailPage(ctx: ctx, id: id))); }
      }, icon: const Icon(Icons.add_rounded), label: Text(_l('قضية جديدة', 'New case'))) : null,
      emptyText: _l('لا توجد قضايا', 'No cases'),
      itemBuilder: (c, k, reload) {
        final due = ((k['billedMinor'] as num?) ?? 0) - ((k['paidMinor'] as num?) ?? 0);
        final next = k['nextStepAt'] == null ? null : DateTime.parse('${k['nextStepAt']}').toLocal();
        return TemplateListCard(
          edge: k['outcome'] != 'NONE' ? legalTone(k['outcome']) : legalTone(k['status']),
          title: '${k['title']}',
          subtitle: dotted([_no(k['number']), caseType(k['caseType']), if ('${k['clientNames'] ?? ''}'.isNotEmpty) '${k['clientNames']}']),
          trailing: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.end, children: [legalPill(k['status']), if (k['outcome'] != 'NONE') Padding(padding: const EdgeInsets.only(top: 4), child: legalPill(k['outcome']))]),
          footer: next == null && due <= 0 ? null : Row(children: [
            if (next != null) Container(padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2), decoration: BoxDecoration(color: const Color(0x226366F1), borderRadius: BorderRadius.circular(8)), child: Text('${_dayLabel(next)} ${_hm(next)}', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: Color(0xFF4338CA)))),
            const Spacer(),
            if (due > 0) Text('${_l('مستحق', 'Due')} ${s.money(due, ctx.currency)}', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w900, color: Color(0xFFD14343))),
          ]),
          onTap: () => Navigator.of(c).push(MaterialPageRoute(builder: (_) => CaseDetailPage(ctx: ctx, id: '${k['id']}'))).then((_) => reload()),
        );
      },
    );
  }
}

/// New / edit case.
class CaseFormPage extends StatefulWidget {
  const CaseFormPage({super.key, required this.ctx, this.initial, this.clientId});
  final Ctx ctx;
  final Map<String, dynamic>? initial;
  final String? clientId;
  @override
  State<CaseFormPage> createState() => _CaseFormPageState();
}

class _CaseFormPageState extends State<CaseFormPage> {
  final fe = FieldErrors();
  late final i = widget.initial ?? const <String, dynamic>{};
  late final title = TextEditingController(text: '${i['title'] ?? ''}'), court = TextEditingController(text: '${i['court'] ?? ''}'), circuit = TextEditingController(text: '${i['circuit'] ?? ''}'),
      courtNo = TextEditingController(text: '${i['courtCaseNo'] ?? ''}'), opponent = TextEditingController(text: '${i['opponent'] ?? ''}'), opponentLawyer = TextEditingController(text: '${i['opponentLawyer'] ?? ''}'),
      fee = TextEditingController(text: (i['agreedFeeMinor'] as num? ?? 0) > 0 ? fmtMoney(i['agreedFeeMinor'] as num) : ''), desc = TextEditingController(text: '${i['description'] ?? ''}');
  late String type = '${i['caseType'] ?? 'CIVIL'}', status = '${i['status'] ?? 'OPEN'}', outcome = '${i['outcome'] ?? 'NONE'}';
  late List<Map<String, dynamic>> clients = _maps(i['clients']);
  bool busy = false;

  @override
  void initState() {
    super.initState();
    fe.addListener(() { if (mounted) setState(() {}); });
    if (widget.clientId != null && clients.isEmpty) {
      widget.ctx.api.get('lawyer/clients/${widget.clientId}').then((c) { if (mounted) setState(() => clients = [Map<String, dynamic>.from(c as Map)]); }).catchError((_) {});
    }
  }

  Future<void> _addClient() async {
    final c = await showModalBottomSheet<Map<String, dynamic>>(context: context, isScrollControlled: true, showDragHandle: true, builder: (_) => _ClientPicker(ctx: widget.ctx));
    if (c != null && !clients.any((x) => x['id'] == c['id'])) setState(() => clients.add(c));
  }

  Future<void> _save() async {
    if (!fe.check({'title': title.text.trim().length < 3 ? _l('اكتب عنوانًا واضحًا للقضية', 'Give the case a clear title') : null})) return;
    setState(() => busy = true);
    String? id;
    final body = {'title': title.text.trim(), 'caseType': type, 'status': status, 'outcome': outcome, 'court': court.text.trim(), 'circuit': circuit.text.trim(), 'courtCaseNo': courtNo.text.trim(), 'opponent': opponent.text.trim(),
      'opponentLawyer': opponentLawyer.text.trim(), 'agreedFeeMinor': fee.text.trim().isEmpty ? 0 : toMinor(fee.text), 'description': desc.text.trim(), 'clientIds': [for (final c in clients) c['id']], 'clientRole': '${i['clientRole'] ?? ''}'};
    final ok = await runForm(context, fe, () async {
      final r = widget.initial == null ? await widget.ctx.api.post('lawyer/cases', body) : await widget.ctx.api.put('lawyer/cases/${widget.initial!['id']}', body);
      id = '${(r as Map)['id']}';
    });
    if (!mounted) return;
    setState(() => busy = false);
    if (ok) Navigator.pop(context, id);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(widget.initial == null ? _l('قضية جديدة', 'New case') : _l('تعديل القضية', 'Edit case'))),
      body: ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 100), children: [
        tf(title, _l('عنوان القضية', 'Case title'), fe: fe, field: 'title', hint: _l('مثال: نزاع إيجار — شقة مدينة نصر', 'e.g. Rent dispute')),
        DropdownButtonFormField<String>(initialValue: type, decoration: InputDecoration(labelText: _l('نوع القضية', 'Case type')), items: [for (final t in kCaseTypes) DropdownMenuItem(value: t, child: Text(caseType(t)))], onChanged: (v) => setState(() => type = v ?? type)),
        const SizedBox(height: 10),
        Text(_l('الحالة', 'Status'), style: const TextStyle(fontWeight: FontWeight.w800)),
        Wrap(spacing: 6, children: [for (final st in const ['UNDER_STUDY', 'OPEN', 'CLOSED']) ChoiceChip(label: Text(legalStatus(st)), selected: status == st, onSelected: (_) => setState(() { status = st; if (st == 'UNDER_STUDY') outcome = 'NONE'; }))]),
        if (status != 'UNDER_STUDY') Wrap(key: fe.key('outcome'), spacing: 6, children: [for (final o in const ['NONE', 'WON', 'LOST', 'SETTLED']) ChoiceChip(label: Text(legalStatus(o)), selected: outcome == o, onSelected: (_) => setState(() => outcome = o))]),
        if (fe.of('outcome') != null) Text(fe.of('outcome')!, style: const TextStyle(color: Color(0xFFD14343), fontSize: 12)),
        const SizedBox(height: 10),
        Text(_l('الموكلون', 'Clients'), style: const TextStyle(fontWeight: FontWeight.w800)),
        Wrap(key: fe.key('clientIds'), spacing: 6, runSpacing: 6, children: [
          for (final c in clients) InputChip(label: Text('${c['name']}'), onDeleted: () => setState(() => clients.remove(c))),
          ActionChip(avatar: const Icon(Icons.person_add_alt_rounded, size: 18), label: Text(_l('إضافة موكل', 'Add client')), onPressed: _addClient),
        ]),
        const SizedBox(height: 10),
        tf(court, _l('المحكمة', 'Court')), tf(circuit, _l('الدائرة', 'Circuit')), tf(courtNo, _l('رقم القضية', 'Case no.'), ltr: true),
        tf(opponent, _l('الخصم', 'Opponent')), tf(opponentLawyer, _l('محامي الخصم', "Opponent's lawyer")),
        tf(fee, '${_l('الأتعاب المتفق عليها', 'Agreed fee')} (${widget.ctx.currency})', number: true, ltr: true, fe: fe, field: 'agreedFeeMinor'),
        tf(desc, _l('ملخص القضية', 'Case summary'), lines: 4),
      ]),
      bottomNavigationBar: SafeArea(child: Padding(padding: const EdgeInsets.fromLTRB(16, 6, 16, 10), child: FilledButton(onPressed: busy ? null : _save, child: busy ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2)) : Text(_l('حفظ', 'Save'))))),
    );
  }
}

class _ClientPicker extends StatefulWidget {
  const _ClientPicker({required this.ctx});
  final Ctx ctx;
  @override
  State<_ClientPicker> createState() => _ClientPickerState();
}

class _ClientPickerState extends State<_ClientPicker> {
  final q = TextEditingController();
  List<Map<String, dynamic>> res = [];
  @override
  void initState() { super.initState(); _load(); }
  Future<void> _load() async {
    try {
      final r = await widget.ctx.api.get('lawyer/clients', query: {'pageSize': '30', if (q.text.trim().isNotEmpty) 'q': q.text.trim()}) as Map;
      if (mounted) setState(() => res = _maps(r['data']));
    } catch (_) {}
  }
  @override
  Widget build(BuildContext context) => SizedBox(height: MediaQuery.of(context).size.height * .75, child: Column(children: [
        Padding(padding: const EdgeInsets.symmetric(horizontal: 16), child: TextField(controller: q, onChanged: (_) => _load(), decoration: InputDecoration(prefixIcon: const Icon(Icons.search_rounded), hintText: _l('ابحث في الموكلين', 'Search clients')))),
        ListTile(leading: const Icon(Icons.person_add_alt_1_rounded), title: Text(_l('موكل جديد', 'New client'), style: const TextStyle(fontWeight: FontWeight.w800)), onTap: () async {
          final c = await Navigator.of(context).push<Map<String, dynamic>>(MaterialPageRoute(builder: (_) => ClientFormPage(ctx: widget.ctx, name: q.text.trim())));
          if (c != null && context.mounted) Navigator.pop(context, c);
        }),
        const Divider(height: 1),
        Expanded(child: ListView(children: [for (final c in res) ListTile(title: Text('${c['name']}', style: const TextStyle(fontWeight: FontWeight.w800)), subtitle: Text(localPhone(c['phone']), textDirection: TextDirection.ltr, textAlign: TextAlign.start), onTap: () => Navigator.pop(context, c))])),
      ]));
}

/// One case: overview, hearings timeline, actions with fees, payments, documents.
class CaseDetailPage extends StatefulWidget {
  const CaseDetailPage({super.key, required this.ctx, required this.id});
  final Ctx ctx;
  final String id;
  @override
  State<CaseDetailPage> createState() => _CaseDetailPageState();
}

class _CaseDetailPageState extends State<CaseDetailPage> {
  Map<String, dynamic>? k;
  Object? error;
  Ctx get ctx => widget.ctx;
  bool _linked = true;

  @override
  void initState() { super.initState(); _load(); officeLinked(ctx).then((v) { if (mounted) setState(() => _linked = v); }); }

  Future<void> _load() async {
    try { final r = await ctx.api.get('lawyer/cases/${widget.id}'); if (mounted) setState(() { k = Map<String, dynamic>.from(r as Map); error = null; }); } catch (e) { if (mounted) setState(() => error = e); }
  }

  /// Changing the status asks once: tell the client on WhatsApp (on by default) and, on a win with a Google review link, ask for a review too.
  Future<void> _set(Map<String, dynamic> body) async {
    final won = body['outcome'] == 'WON';
    var hasReview = false;
    if (won) { try { hasReview = '${(await ctx.api.get('lawyer/profile') as Map)['googleReviewUrl'] ?? ''}'.trim().isNotEmpty; } catch (_) {} }
    if (!mounted) return;
    var tell = true, review = true;
    final label = body['status'] == 'CLOSED' ? (body['outcome'] == 'NONE' ? legalStatus('CLOSED') : legalStatus(body['outcome'])) : legalStatus(body['status']);
    final ok = await showModalBottomSheet<bool>(context: context, isScrollControlled: true, showDragHandle: true, builder: (c) => StatefulBuilder(builder: (c, set) => Padding(
      padding: EdgeInsets.fromLTRB(18, 0, 18, MediaQuery.of(c).viewInsets.bottom + 16),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(_l('تغيير حالة القضية', 'Change case status'), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 17)),
        const SizedBox(height: 10),
        Container(padding: const EdgeInsets.all(14), decoration: BoxDecoration(color: const Color(0x0A000000), borderRadius: BorderRadius.circular(14)), child: Text(label, textAlign: TextAlign.center, style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 18))),
        NotifyClientBox(value: tell, linked: _linked, onChanged: (v) => set(() => tell = v)),
        if (won && hasReview) NotifyClientBox(value: review, linked: _linked, amber: true, label: _l('اطلب تقييمًا على جوجل', 'Ask for a Google review'), hint: _l('هيوصلهم رابط التقييم', 'They get your review link too'), onChanged: (v) => set(() => review = v)),
        const SizedBox(height: 8),
        Row(children: [Expanded(child: OutlinedButton(onPressed: () => Navigator.pop(c, false), child: Text(_l('إلغاء', 'Cancel')))), const SizedBox(width: 10), Expanded(child: FilledButton(onPressed: () => Navigator.pop(c, true), child: Text(_l('حفظ', 'Save'))))]),
      ]),
    )));
    if (ok != true || !mounted) return;
    if (!await run(context, () => ctx.api.put('lawyer/cases/${widget.id}/status', body))) return;
    if (_linked) {
      var sent = false;
      if (won && hasReview && review) { try { await ctx.api.post('lawyer/cases/${widget.id}/review-request', {}); sent = true; } catch (_) {} }
      else if (tell) {
        final key = body['status'] == 'CLOSED' && body['outcome'] != 'NONE' ? body['outcome'] : body['status'];
        sent = await tellCaseClients(ctx, widget.id, switch ('$key') {
          'WON' => _l('خبر سعيد: كسبنا القضية. مبروك!', 'Good news: your case was won. Congratulations!'),
          'LOST' => _l('انتهت القضية. اتصل بالمكتب للتفاصيل.', 'Your case ended. Please call the office for the details.'),
          'SETTLED' => _l('انتهت القضية بالصلح.', 'Your case ended with a settlement.'),
          'CLOSED' => _l('تم إغلاق قضيتك.', 'Your case is now closed.'),
          'OPEN' => _l('قضيتك الآن مفتوحة وجارية.', 'Your case is now open and in progress.'),
          _ => _l('قضيتك قيد الدراسة.', 'Your case is under study.'),
        });
      }
      if ((tell || (won && hasReview && review)) && mounted) toast(context, sent ? _l('تم إبلاغ العميل على واتساب', 'Client told on WhatsApp') : _l('تم الحفظ لكن رسالة واتساب لم تُرسل', 'Saved, but the WhatsApp message was not sent'), isError: !sent);
    }
    await _load();
  }

  Future<void> _step([Map<String, dynamic>? st]) async {
    final fe = FieldErrors();
    final desc = TextEditingController(text: '${st?['description'] ?? ''}'), loc = TextEditingController(text: '${st?['location'] ?? ''}'), result = TextEditingController(text: '${st?['result'] ?? ''}');
    String kind = '${st?['kind'] ?? 'HEARING'}';
    DateTime at = st == null ? DateTime.now().add(const Duration(days: 1)).copyWith(hour: 10, minute: 0) : DateTime.parse('${st['startsAt']}').toLocal();
    bool done = st?['done'] == true;
    var tell = true;
    final ok = await showModalBottomSheet<bool>(context: context, isScrollControlled: true, showDragHandle: true, builder: (c) => StatefulBuilder(builder: (c, set) {
      fe.addListener(() { if (c.mounted) set(() {}); });
      return Padding(padding: EdgeInsets.fromLTRB(18, 0, 18, MediaQuery.of(c).viewInsets.bottom + 16), child: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Wrap(spacing: 6, children: [for (final x in const ['HEARING', 'DEADLINE', 'FILING', 'MEETING', 'OTHER']) ChoiceChip(label: Text(stepKind(x)), selected: kind == x, onSelected: (_) => set(() => kind = x))]),
        const SizedBox(height: 8),
        tf(desc, _l('ما هو؟', 'What is it?'), fe: fe, field: 'description'),
        tf(loc, _l('المكان', 'Place')),
        ListTile(contentPadding: EdgeInsets.zero, leading: const Icon(Icons.event_rounded), title: Text('${_dayLabel(at)}  ${_hm(at)}', style: const TextStyle(fontWeight: FontWeight.w800)), onTap: () async {
          final d = await showDatePicker(context: c, firstDate: DateTime.now().subtract(const Duration(days: 365 * 3)), lastDate: DateTime.now().add(const Duration(days: 730)), initialDate: at);
          if (d == null || !c.mounted) return;
          final t = await showTimePicker(context: c, initialTime: TimeOfDay.fromDateTime(at));
          set(() => at = DateTime(d.year, d.month, d.day, t?.hour ?? at.hour, t?.minute ?? at.minute));
        }),
        if (st != null) ...[tf(result, _l('ما تم', 'What happened'), lines: 2), Material(type: MaterialType.transparency, child: SwitchListTile(contentPadding: EdgeInsets.zero, value: done, onChanged: (v) => set(() => done = v), title: Text(_l('تم', 'Done'))))],
        NotifyClientBox(value: tell, linked: _linked, onChanged: (v) => set(() => tell = v)),
        const SizedBox(height: 10),
        FilledButton(onPressed: () async {
          if (!fe.check({'description': desc.text.trim().isEmpty ? _l('اكتب وصف الموعد', 'Describe this step') : null})) return;
          final body = {'kind': kind, 'startsAt': at.toUtc().toIso8601String(), 'description': desc.text.trim(), 'location': loc.text.trim(), 'result': result.text.trim(), 'done': done};
          if (await runForm(c, fe, () => st == null ? ctx.api.post('lawyer/cases/${widget.id}/steps', body) : ctx.api.put('lawyer/cases/${widget.id}/steps/${st['id']}', body)) && c.mounted) {
            if (tell && _linked) { final sent = await tellCaseClients(ctx, widget.id, _l('جلسة: ${desc.text.trim()}، ${whenText(at)}', 'Session: ${desc.text.trim()}, ${whenText(at)}')); if (c.mounted) toast(c, sent ? _l('تم إبلاغ العميل على واتساب', 'Client told on WhatsApp') : _l('تم الحفظ لكن رسالة واتساب لم تُرسل', 'Saved, but the WhatsApp message was not sent'), isError: !sent); }
            if (c.mounted) Navigator.pop(c, true);
          }
        }, child: Text(_l('حفظ', 'Save'))),
      ])));
    }));
    if (ok == true) await _load();
  }

  Future<void> _action([Map<String, dynamic>? a]) async {
    final fe = FieldErrors();
    final title = TextEditingController(text: '${a?['title'] ?? ''}'), notes = TextEditingController(text: '${a?['notes'] ?? ''}'), fee = TextEditingController(text: (a?['feeMinor'] as num? ?? 0) > 0 ? fmtMoney(a!['feeMinor'] as num) : '');
    var tell = true;
    final ok = await showModalBottomSheet<bool>(context: context, isScrollControlled: true, showDragHandle: true, builder: (c) => StatefulBuilder(builder: (c, set) {
      fe.addListener(() { if (c.mounted) set(() {}); });
      return Padding(padding: EdgeInsets.fromLTRB(18, 0, 18, MediaQuery.of(c).viewInsets.bottom + 16), child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Wrap(spacing: 6, runSpacing: 6, children: [for (final x in [_l('رفع الدعوى', 'Filed the lawsuit'), _l('حضور الجلسة', 'Attended the hearing'), _l('تقديم مذكرة', 'Submitted a memo'), _l('استشارة', 'Consultation')]) ActionChip(label: Text(x), onPressed: () => set(() => title.text = x))]),
        const SizedBox(height: 8),
        tf(title, _l('الإجراء', 'Action'), fe: fe, field: 'title'),
        tf(fee, '${_l('الأتعاب (اختياري)', 'Fee (optional)')} (${ctx.currency})', number: true, ltr: true, fe: fe, field: 'feeMinor'),
        tf(notes, _l('ملاحظات', 'Notes'), lines: 3),
        NotifyClientBox(value: tell, linked: _linked, onChanged: (v) => set(() => tell = v)),
        FilledButton(onPressed: () async {
          if (!fe.check({'title': title.text.trim().isEmpty ? _l('اكتب ما تم', 'Describe what was done') : null})) return;
          final body = {'title': title.text.trim(), 'notes': notes.text.trim(), 'feeMinor': fee.text.trim().isEmpty ? 0 : toMinor(fee.text)};
          if (await runForm(c, fe, () => a == null ? ctx.api.post('lawyer/cases/${widget.id}/actions', body) : ctx.api.put('lawyer/cases/${widget.id}/actions/${a['id']}', body)) && c.mounted) {
            if (tell && _linked) { final sent = await tellCaseClients(ctx, widget.id, _l('إجراء جديد في قضيتك: ${title.text.trim()}', 'New step in your case: ${title.text.trim()}')); if (c.mounted) toast(c, sent ? _l('تم إبلاغ العميل على واتساب', 'Client told on WhatsApp') : _l('تم الحفظ لكن رسالة واتساب لم تُرسل', 'Saved, but the WhatsApp message was not sent'), isError: !sent); }
            if (c.mounted) Navigator.pop(c, true);
          }
        }, child: Text(_l('حفظ', 'Save'))),
      ]));
    }));
    if (ok == true) await _load();
  }

  Future<void> _payment() async {
    final fe = FieldErrors();
    final amount = TextEditingController(text: (k!['balanceMinor'] as num? ?? 0) > 0 ? fmtMoney(k!['balanceMinor'] as num) : ''), note = TextEditingController();
    String method = 'CASH';
    final ok = await showModalBottomSheet<bool>(context: context, isScrollControlled: true, showDragHandle: true, builder: (c) => StatefulBuilder(builder: (c, set) {
      fe.addListener(() { if (c.mounted) set(() {}); });
      return Padding(padding: EdgeInsets.fromLTRB(18, 0, 18, MediaQuery.of(c).viewInsets.bottom + 16), child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        tf(amount, '${_l('المبلغ', 'Amount')} (${ctx.currency})', number: true, ltr: true, fe: fe, field: 'amountMinor'),
        Wrap(spacing: 6, runSpacing: 6, children: [for (final m in _pmAr.keys) ChoiceChip(label: Text(_ar ? _pmAr[m]! : m[0] + m.substring(1).toLowerCase()), selected: method == m, onSelected: (_) => set(() => method = m))]),
        const SizedBox(height: 8),
        tf(note, _l('ملاحظة', 'Note')),
        FilledButton(onPressed: () async {
          if (!fe.check({'amountMinor': (num.tryParse(amount.text.trim()) ?? 0) <= 0 ? _l('اكتب المبلغ المستلم', 'Enter the amount received') : null})) return;
          final clients = _maps(k!['clients']);
          if (await runForm(c, fe, () => ctx.api.post('lawyer/cases/${widget.id}/payments', {'amountMinor': toMinor(amount.text), 'method': method, 'note': note.text.trim(), if (clients.isNotEmpty) 'clientId': clients.first['id']})) && c.mounted) Navigator.pop(c, true);
        }, child: Text(_l('تسجيل الدفعة', 'Record payment'))),
      ]));
    }));
    if (ok == true) await _load();
  }

  /// Shows an update or a document to the case's clients in their portal and app (or hides it again).
  Future<void> _share(String what, String itemId, bool shared) async {
    if (await run(context, () => ctx.api.put('lawyer/cases/${widget.id}/$what/$itemId/share', {'shared': shared}))) {
      if (mounted) toast(context, shared ? _l('أصبح ظاهرًا للموكل', 'The client can see it now') : _l('تم إخفاؤه عن الموكل', 'Hidden from the client'));
      await _load();
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    String money(num m) => s.money(m, ctx.currency);
    if (k == null) return Scaffold(appBar: AppBar(), body: error != null ? errorState(error!, _load) : const Center(child: CircularProgressIndicator()));
    final c = k!;
    final write = ctx.canWrite('cases');
    final closed = c['status'] == 'CLOSED';
    final addable = write && !closed;
    final steps = _maps(c['steps']), actions = _maps(c['actions']), payments = _maps(c['payments']), docs = _maps(c['documents']), clients = _maps(c['clients']);
    final billed = (c['billedMinor'] as num?) ?? 0, paid = (c['paidMinor'] as num?) ?? 0;
    return DefaultTabController(length: 5, child: Scaffold(
      appBar: AppBar(
        title: Text('${c['title']}'),
        actions: [
          if (write) IconButton(tooltip: AppLocale.isAr ? 'تعديل' : 'Edit', icon: const Icon(Icons.edit_rounded), onPressed: () async { if (await Navigator.of(context).push<String>(MaterialPageRoute(builder: (_) => CaseFormPage(ctx: ctx, initial: c))) != null) await _load(); }),
          PopupMenuButton<String>(onSelected: (v) async {
            if (v == 'invoice') await printInvoice(context, ctx, widget.id);
            if (v == 'remind' && context.mounted) {
              Map<String, dynamic>? r;
              if (await run(context, () async { r = Map<String, dynamic>.from(await ctx.api.post('lawyer/cases/${widget.id}/remind-due', {}) as Map); }) && context.mounted) {
                final n = (r?['queued'] as num?) ?? 0;
                toast(context, n > 0 ? _l('$n رسالة هتتبعت من واتساب المكتب خلال دقيقة', '$n message(s) will be sent from your WhatsApp in a minute') : _l('اتبعت تذكير لهم النهارده بالفعل', 'A reminder was already sent today'));
              }
            }
          }, itemBuilder: (_) => [
            PopupMenuItem(value: 'invoice', child: ListTile(leading: const Icon(Icons.print_rounded), title: Text(_l('فاتورة أتعاب', 'Fees invoice')))),
            if (ctx.canSee('money') && (c['balanceMinor'] as num? ?? 0) > 0) PopupMenuItem(value: 'remind', child: ListTile(leading: const Icon(Icons.send_rounded), title: Text(_l('تذكير الموكل بالمتبقي', 'Remind the client of what is due')))),
          ]),
        ],
        bottom: TabBar(isScrollable: true, tabAlignment: TabAlignment.start, labelColor: const Color(0xFFFBF5E6), unselectedLabelColor: const Color(0xB3FBF5E6), indicator: const UnderlineTabIndicator(borderSide: BorderSide(color: Color(0xFFD9B97F), width: 3), borderRadius: BorderRadius.vertical(top: Radius.circular(3)), insets: EdgeInsets.symmetric(horizontal: 8)), indicatorSize: TabBarIndicatorSize.label, dividerColor: Colors.transparent, tabs: [Tab(text: _l('نظرة عامة', 'Overview')), Tab(text: '${_l('الجلسات', 'Hearings')} (${steps.length})'), Tab(text: '${_l('الإجراءات', 'Actions')} (${actions.length})'), Tab(text: '${_l('المدفوعات', 'Payments')} (${payments.length})'), Tab(text: '${_l('المستندات', 'Documents')} (${docs.length})')]),
      ),
      body: TabBarView(children: [
        RefreshIndicator(onRefresh: _load, child: ListView(padding: const EdgeInsets.all(16), children: [
          Row(children: [legalPill(c['status']), const SizedBox(width: 6), if (c['outcome'] != 'NONE') legalPill(c['outcome']), const Spacer(), Text(_no(c['number']), style: const TextStyle(fontWeight: FontWeight.w900, color: Color(0xFF55677A)))]),
          const SizedBox(height: 10),
          Card(child: Padding(padding: const EdgeInsets.all(14), child: Column(children: [
            Row(children: [
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(_l('الأتعاب', 'Billed'), style: const TextStyle(fontSize: 12, color: Color(0xFF55677A))), Text(money(billed), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16))])),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(_l('المحصل', 'Collected'), style: const TextStyle(fontSize: 12, color: Color(0xFF55677A))), Text(money(paid), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16, color: Color(0xFF1E9E5A)))])),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(_l('المتبقي', 'Due'), style: const TextStyle(fontSize: 12, color: Color(0xFF55677A))), Text(money(billed - paid), style: TextStyle(fontWeight: FontWeight.w900, fontSize: 16, color: billed - paid > 0 ? const Color(0xFFD14343) : const Color(0xFF1E9E5A)))])),
            ]),
            const SizedBox(height: 8),
            LinearProgressIndicator(value: billed > 0 ? (paid / billed).clamp(0, 1).toDouble() : 0, minHeight: 6, borderRadius: BorderRadius.circular(6)),
          ]))),
          if (write && closed) Container(margin: const EdgeInsets.only(top: 8), padding: const EdgeInsets.all(12), decoration: BoxDecoration(color: const Color(0x22F59E0B), borderRadius: BorderRadius.circular(12), border: Border.all(color: const Color(0xFFF59E0B))), child: Row(children: [Expanded(child: Text(_l('القضية مغلقة. أعد فتحها للإضافة.', 'Closed case. Reopen it to add more.'), style: const TextStyle(fontWeight: FontWeight.w800))), FilledButton(style: FilledButton.styleFrom(minimumSize: const Size(0, 44)), onPressed: () => _set({'status': 'OPEN', 'outcome': 'NONE'}), child: Text(_l('إعادة فتح', 'Reopen')))])),
          if (write) ...[
            Padding(padding: const EdgeInsets.only(top: 2, bottom: 2), child: Text(_l('غيّر حالة القضية أو سجّل نتيجتها', 'Change the case status or record its result'), style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: Color(0xFF5E6B80)))),
            const SizedBox(height: 4),
            Wrap(spacing: 6, runSpacing: 6, children: [
              if (c['status'] != 'OPEN') ActionChip(avatar: const Icon(Icons.play_arrow_rounded, size: 18), label: Text(legalStatus('OPEN')), onPressed: () => _set({'status': 'OPEN', 'outcome': 'NONE'})),
              if (c['status'] != 'UNDER_STUDY') ActionChip(label: Text(legalStatus('UNDER_STUDY')), onPressed: () => _set({'status': 'UNDER_STUDY', 'outcome': 'NONE'})),
              ActionChip(avatar: const Icon(Icons.emoji_events_rounded, size: 18), label: Text(legalStatus('WON')), onPressed: () => _set({'status': 'CLOSED', 'outcome': 'WON'})),
              ActionChip(avatar: const Icon(Icons.cancel_outlined, size: 18), label: Text(legalStatus('LOST')), onPressed: () => _set({'status': 'CLOSED', 'outcome': 'LOST'})),
              ActionChip(avatar: const Icon(Icons.handshake_rounded, size: 18), label: Text(legalStatus('SETTLED')), onPressed: () => _set({'status': 'CLOSED', 'outcome': 'SETTLED'})),
            ]),
          ],
          const SizedBox(height: 10),
          Card(child: Padding(padding: const EdgeInsets.all(14), child: Column(children: [
            kv(_l('النوع', 'Type'), caseType(c['caseType'])), kv(_l('المحكمة', 'Court'), '${c['court'] ?? ''}'), kv(_l('الدائرة', 'Circuit'), '${c['circuit'] ?? ''}'),
            kv(_l('رقم القضية', 'Case no.'), '${c['courtCaseNo'] ?? ''}'), kv(_l('الخصم', 'Opponent'), '${c['opponent'] ?? ''}'), kv(_l('محامي الخصم', "Opponent's lawyer"), '${c['opponentLawyer'] ?? ''}'),
            kv(_l('تاريخ الفتح', 'Opened'), '${c['openedOn'] ?? ''}'),
          ]))),
          if ('${c['description'] ?? ''}'.isNotEmpty) Card(child: Padding(padding: const EdgeInsets.all(14), child: Text('${c['description']}'))),
          const SizedBox(height: 6),
          Text(_l('الموكلون', 'Clients'), style: const TextStyle(fontWeight: FontWeight.w900)),
          for (final cl in clients) Card(child: ListTile(
            leading: const CircleAvatar(child: Icon(Icons.person_rounded)),
            title: Text('${cl['name']}', style: const TextStyle(fontWeight: FontWeight.w800)),
            subtitle: Text(localPhone(cl['phone']), textDirection: TextDirection.ltr, textAlign: TextAlign.start),
            trailing: Row(mainAxisSize: MainAxisSize.min, children: [IconButton(tooltip: AppLocale.isAr ? 'اتصال' : 'Call', onPressed: () => dial('${cl['phone']}'), icon: const Icon(Icons.phone_rounded)), IconButton(tooltip: AppLocale.isAr ? 'إرسال رسالة' : 'Message', onPressed: () => whatsapp('${cl['phone']}'), icon: const Icon(Icons.chat_rounded, color: Color(0xFF1E9E5A)))]),
            onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => ClientDetailPage(ctx: ctx, id: '${cl['id']}'))),
          )),
          LawyerAssignCard(ctx: ctx, path: 'lawyer/cases/${widget.id}', current: _maps(c['lawyers']), onSaved: _load),
          if (write) TextButton(onPressed: () async { if (await confirm(context, _l('حذف القضية وكل ما بها؟', 'Delete this case and everything in it?'), danger: true) && context.mounted && await run(context, () => ctx.api.delete('lawyer/cases/${widget.id}')) && context.mounted) Navigator.pop(context); }, child: Text(_l('حذف القضية', 'Delete case'), style: const TextStyle(color: Color(0xFFD14343)))),
        ])),
        Scaffold(
          backgroundColor: Colors.transparent,
          floatingActionButton: addable ? FloatingActionButton.extended(heroTag: 'st', onPressed: _step, icon: const Icon(Icons.add_rounded), label: Text(_l('جلسة / موعد', 'Hearing / date'))) : null,
          body: steps.isEmpty ? emptyState(_l('لا توجد جلسات بعد', 'No hearings yet'), icon: Icons.event_busy_rounded) : ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 90), children: [
            for (final st in steps) Card(child: ListTile(
              leading: IconButton(tooltip: AppLocale.isAr ? 'تم' : 'Done', onPressed: write ? () async { if (await run(context, () => ctx.api.put('lawyer/cases/${widget.id}/steps/${st['id']}', {...st, 'done': st['done'] != true}))) await _load(); } : null, icon: Icon(st['done'] == true ? Icons.check_circle_rounded : Icons.radio_button_unchecked_rounded, color: st['done'] == true ? const Color(0xFF1E9E5A) : const Color(0xFF6366F1))),
              title: Text('${st['description']}', style: TextStyle(fontWeight: FontWeight.w800, decoration: st['done'] == true ? TextDecoration.lineThrough : null)),
              subtitle: Text(dotted([stepKind(st['kind']), fmtDate('${st['startsAt']}'), st['location'], if ('${st['result'] ?? ''}'.isNotEmpty) '${_l('ما تم', 'Result')}: ${st['result']}'])),
              onTap: write ? () => _step(st) : null,
              trailing: write ? IconButton(tooltip: AppLocale.isAr ? 'حذف' : 'Delete', icon: const Icon(Icons.delete_outline_rounded), onPressed: () async { if (await run(context, () => ctx.api.delete('lawyer/cases/${widget.id}/steps/${st['id']}'))) await _load(); }) : null,
            )),
          ]),
        ),
        Scaffold(
          backgroundColor: Colors.transparent,
          floatingActionButton: addable ? FloatingActionButton.extended(heroTag: 'ac', onPressed: _action, icon: const Icon(Icons.add_rounded), label: Text(_l('إجراء', 'Action'))) : null,
          body: actions.isEmpty ? emptyState(_l('لم تُسجَّل إجراءات بعد', 'No actions yet'), icon: Icons.note_alt_outlined) : ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 90), children: [
            Text('${_l('أتعاب الإجراءات', 'Action fees')}: ${money((c['actionFeesMinor'] as num?) ?? 0)} · ${_l('المتفق عليه', 'Agreed')}: ${money((c['agreedFeeMinor'] as num?) ?? 0)}', style: const TextStyle(fontWeight: FontWeight.w800)),
            for (final a in actions) Card(child: ListTile(
              title: Text('${a['title']}', style: const TextStyle(fontWeight: FontWeight.w800)),
              subtitle: Text(dotted([a['actionDate'], a['notes'], if (a['sharedWithClient'] == true) _l('ظاهر للموكل', 'Visible to client')])),
              trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                if ((a['feeMinor'] as num? ?? 0) > 0) Text(money(a['feeMinor'] as num), style: const TextStyle(fontWeight: FontWeight.w900)),
                if (write) IconButton(tooltip: a['sharedWithClient'] == true ? _l('إخفاء عن الموكل', 'Hide from the client') : _l('إظهار للموكل', 'Show to the client'), onPressed: () => _share('actions', '${a['id']}', a['sharedWithClient'] != true), icon: Icon(a['sharedWithClient'] == true ? Icons.visibility_rounded : Icons.visibility_off_outlined, color: a['sharedWithClient'] == true ? const Color(0xFF1E9E5A) : const Color(0xFF8A9AAB))),
              ]),
              onTap: write ? () => _action(a) : null,
              onLongPress: write ? () async { if (await confirm(context, _l('حذف الإجراء؟', 'Delete this action?'), danger: true) && context.mounted && await run(context, () => ctx.api.delete('lawyer/cases/${widget.id}/actions/${a['id']}'))) await _load(); } : null,
            )),
          ]),
        ),
        Scaffold(
          backgroundColor: Colors.transparent,
          floatingActionButton: ctx.can('legal.finance.manage') ? FloatingActionButton.extended(heroTag: 'pa', onPressed: _payment, icon: const Icon(Icons.add_rounded), label: Text(_l('دفعة', 'Payment'))) : null,
          body: payments.isEmpty ? emptyState(_l('لا توجد مدفوعات بعد', 'No payments yet'), icon: Icons.payments_outlined) : ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 90), children: [
            for (final p in payments) Card(child: ListTile(
              leading: const CircleAvatar(backgroundColor: Color(0x221E9E5A), child: Icon(Icons.payments_rounded, color: Color(0xFF1E9E5A))),
              title: Text(money(p['amountMinor'] as num), style: const TextStyle(fontWeight: FontWeight.w900, color: Color(0xFF1E9E5A))),
              subtitle: Text(dotted([p['paidOn'], _ar ? _pmAr['${p['method']}'] : p['method'], p['clientName'], p['note'], if (p['receiptNo'] != null) '${_l('إيصال', 'Receipt')} ${'${p['receiptNo']}'.padLeft(5, '0')}'])),
              onTap: () => printReceipt(context, ctx, '${p['id']}'),
              trailing: ctx.can('legal.finance.manage') ? IconButton(tooltip: AppLocale.isAr ? 'حذف' : 'Delete', icon: const Icon(Icons.delete_outline_rounded), onPressed: () async { if (await confirm(context, _l('حذف الدفعة؟', 'Delete this payment?'), danger: true) && context.mounted && await run(context, () => ctx.api.delete('lawyer/cases/${widget.id}/payments/${p['id']}'))) await _load(); }) : null,
            )),
          ]),
        ),
        Scaffold(
          backgroundColor: Colors.transparent,
          floatingActionButton: write ? FloatingActionButton.extended(heroTag: 'dc', onPressed: () async {
            String? id;
            if (await run(context, () async { final f = await pickAndUploadFile(context, ctx.api, 'LEGAL_DOCUMENT', visibility: 'TENANT_INTERNAL'); id = f?.id; if (f != null) await ctx.api.post('lawyer/cases/${widget.id}/documents', {'fileId': f.id, 'name': f.name}); }) && id != null) await _load();
          }, icon: const Icon(Icons.upload_file_rounded), label: Text(_l('رفع مستند', 'Upload'))) : null,
          body: docs.isEmpty ? emptyState(_l('لا توجد مستندات بعد', 'No documents yet'), icon: Icons.folder_open_rounded) : ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 90), children: [
            for (final d in docs) Card(child: ListTile(
              leading: Icon('${d['contentType']}'.contains('pdf') ? Icons.picture_as_pdf_rounded : Icons.image_rounded, color: '${d['contentType']}'.contains('pdf') ? const Color(0xFFD14343) : const Color(0xFF0EA5E9)),
              title: Text('${d['name']}', style: const TextStyle(fontWeight: FontWeight.w800)),
              subtitle: Text(dotted([fmtDate('${d['createdAt']}'), if (d['uploadedByClientName'] != null) _l('أرسله الموكل', 'Sent by the client') else if (d['sharedWithClient'] == true) _l('ظاهر للموكل', 'Visible to client')])),
              onTap: () => openDocument(context, ctx, '${d['url']}', '${d['name']}'),
              trailing: write ? Row(mainAxisSize: MainAxisSize.min, children: [
                if (d['uploadedByClientName'] == null) IconButton(tooltip: d['sharedWithClient'] == true ? _l('إخفاء عن الموكل', 'Hide from the client') : _l('إظهار للموكل', 'Show to the client'), onPressed: () => _share('documents', '${d['id']}', d['sharedWithClient'] != true), icon: Icon(d['sharedWithClient'] == true ? Icons.visibility_rounded : Icons.visibility_off_outlined, color: d['sharedWithClient'] == true ? const Color(0xFF1E9E5A) : const Color(0xFF8A9AAB))),
                IconButton(tooltip: AppLocale.isAr ? 'حذف' : 'Delete', icon: const Icon(Icons.delete_outline_rounded), onPressed: () async { if (await confirm(context, _l('حذف المستند؟', 'Delete this document?'), danger: true) && context.mounted && await run(context, () => ctx.api.delete('lawyer/cases/${widget.id}/documents/${d['id']}'))) await _load(); }),
              ]) : null,
            )),
          ]),
        ),
      ]),
    ));
  }
}

// ======================================================================================= clients

class LawyerClients extends StatefulWidget {
  const LawyerClients({super.key, required this.ctx});
  final Ctx ctx;
  @override
  State<LawyerClients> createState() => _LawyerClientsState();
}

class _LawyerClientsState extends State<LawyerClients> {
  int _n = 0;
  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final ctx = widget.ctx;
    return PagedList(
      key: ValueKey('cl$_n'),
      api: ctx.api,
      path: 'lawyer/clients',
      searchHint: _l('الاسم أو الموبايل أو الرقم القومي', 'Name, phone or national ID'),
      dateRange: true, dateLabel: _l('تاريخ الإضافة', 'Added'),
      fab: ctx.canWrite('clients') ? FloatingActionButton.extended(onPressed: () async { if (await Navigator.of(context).push(MaterialPageRoute(builder: (_) => ClientFormPage(ctx: ctx))) != null) setState(() => _n++); }, icon: const Icon(Icons.person_add_alt_1_rounded), label: Text(_l('موكل جديد', 'New client'))) : null,
      emptyText: _l('لا يوجد موكلون بعد', 'No clients yet'),
      itemBuilder: (c, x, reload) {
        final t = AppTemplate.of(c);
        final due = (x['balanceMinor'] as num? ?? 0);
        return TemplateListCard(
          edge: due > 0 ? const Color(0xFFD98200) : null,
          leading: CircleAvatar(backgroundColor: t.accent.withValues(alpha: 0.2), child: Text('${x['name']}'.characters.first, style: TextStyle(color: t.ink, fontWeight: FontWeight.w900))),
          title: '${x['name']}${x['kind'] == 'COMPANY' ? _l(' · شركة', ' · Company') : ''}',
          subtitle: dotted([localPhone(x['phone']), _l('${x['caseCount'] ?? 0} قضية', '${x['caseCount'] ?? 0} cases')]),
          trailing: due > 0 ? TemplateListFigure(s.money(due, ctx.currency), caption: _l('مستحق', 'Due')) : Icon(Directionality.of(c) == TextDirection.rtl ? Icons.chevron_left_rounded : Icons.chevron_right_rounded, color: t.muted),
          onTap: () => Navigator.of(c).push(MaterialPageRoute(builder: (_) => ClientDetailPage(ctx: ctx, id: '${x['id']}'))).then((_) => reload()),
        );
      },
    );
  }
}

class ClientFormPage extends StatefulWidget {
  const ClientFormPage({super.key, required this.ctx, this.initial, this.name = ''});
  final Ctx ctx;
  final Map<String, dynamic>? initial;
  final String name;
  @override
  State<ClientFormPage> createState() => _ClientFormPageState();
}

class _ClientFormPageState extends State<ClientFormPage> {
  final fe = FieldErrors();
  late final i = widget.initial ?? const <String, dynamic>{};
  late final name = TextEditingController(text: '${i['name'] ?? widget.name}'), phone = TextEditingController(text: localPhone(i['phone'])), phone2 = TextEditingController(text: localPhone(i['phone2'])),
      email = TextEditingController(text: '${i['email'] ?? ''}'), nid = TextEditingController(text: '${i['nationalId'] ?? ''}'), address = TextEditingController(text: '${i['address'] ?? ''}'), notes = TextEditingController(text: '${i['notes'] ?? ''}');
  late String kind = '${i['kind'] ?? 'PERSON'}';
  bool busy = false;

  @override
  void initState() { super.initState(); fe.addListener(() { if (mounted) setState(() {}); }); }

  Future<void> _save() async {
    if (!fe.check({'name': name.text.trim().length < 2 ? _l('اكتب اسم الموكل', "Write the client's name") : null})) return;
    setState(() => busy = true);
    Map<String, dynamic>? res;
    final body = {'name': name.text.trim(), 'phone': phone.text.trim(), 'phone2': phone2.text.trim(), 'email': email.text.trim(), 'nationalId': nid.text.trim(), 'address': address.text.trim(), 'notes': notes.text.trim(), 'kind': kind, 'tags': i['tags'] ?? []};
    final ok = await runForm(context, fe, () async {
      res = Map<String, dynamic>.from((widget.initial == null ? await widget.ctx.api.post('lawyer/clients', body) : await widget.ctx.api.put('lawyer/clients/${widget.initial!['id']}', body)) as Map);
    });
    if (!mounted) return;
    setState(() => busy = false);
    if (ok) Navigator.pop(context, res);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(widget.initial == null ? _l('موكل جديد', 'New client') : _l('تعديل الموكل', 'Edit client'))),
        body: ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 100), children: [
          SegmentedButton<String>(segments: [ButtonSegment(value: 'PERSON', label: Text(_l('فرد', 'Person'))), ButtonSegment(value: 'COMPANY', label: Text(_l('شركة', 'Company')))], selected: {kind}, onSelectionChanged: (v) => setState(() => kind = v.first)),
          const SizedBox(height: 12),
          tf(name, _l('الاسم', 'Name'), fe: fe, field: 'name'),
          tf(phone, _l('الموبايل', 'Phone'), ltr: true, fe: fe, field: 'phone'),
          tf(phone2, _l('موبايل آخر', 'Second phone'), ltr: true, fe: fe, field: 'phone2'),
          tf(email, _l('البريد الإلكتروني', 'Email'), ltr: true, fe: fe, field: 'email'),
          tf(nid, kind == 'COMPANY' ? _l('رقم السجل التجاري', 'Commercial register') : _l('الرقم القومي', 'National ID'), ltr: true, fe: fe, field: 'nationalId'),
          tf(address, _l('العنوان', 'Address')),
          tf(notes, _l('ملاحظات', 'Notes'), lines: 3),
        ]),
        bottomNavigationBar: SafeArea(child: Padding(padding: const EdgeInsets.fromLTRB(16, 6, 16, 10), child: FilledButton(onPressed: busy ? null : _save, child: busy ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2)) : Text(_l('حفظ', 'Save'))))),
      );
}

class ClientDetailPage extends StatelessWidget {
  const ClientDetailPage({super.key, required this.ctx, required this.id});
  final Ctx ctx;
  final String id;
  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    return Scaffold(
      appBar: AppBar(title: Text(_l('الموكل', 'Client'))),
      body: Async<Map<String, dynamic>>(
        load: () async => Map<String, dynamic>.from(await ctx.api.get('lawyer/clients/$id') as Map),
        builder: (context, c, reload) => RefreshIndicator(onRefresh: reload, child: ListView(padding: const EdgeInsets.all(16), children: [
          Row(children: [
            CircleAvatar(radius: 28, child: Text('${c['name']}'.characters.first, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w900))),
            const SizedBox(width: 12),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('${c['name']}${c['kind'] == 'COMPANY' ? _l(' · شركة', ' · Company') : ''}', style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 19)),
              Text(localPhone(c['phone']), textDirection: TextDirection.ltr, style: const TextStyle(color: Color(0xFF55677A))),
            ])),
            if (ctx.canWrite('clients')) IconButton(tooltip: AppLocale.isAr ? 'تعديل' : 'Edit', icon: const Icon(Icons.edit_rounded), onPressed: () async { if (await Navigator.of(context).push(MaterialPageRoute(builder: (_) => ClientFormPage(ctx: ctx, initial: c))) != null) await reload(); }),
          ]),
          const SizedBox(height: 8),
          Wrap(spacing: 6, children: [
            if ('${c['phone']}'.isNotEmpty) ActionChip(avatar: const Icon(Icons.phone_rounded, size: 16), label: Text(_l('اتصال', 'Call')), onPressed: () => dial('${c['phone']}')),
            if ('${c['phone']}'.isNotEmpty) ActionChip(avatar: const Icon(Icons.chat_rounded, size: 16), label: const Text('WhatsApp'), onPressed: () => whatsapp('${c['phone']}')),
          ]),
          const SizedBox(height: 8),
          Card(child: Padding(padding: const EdgeInsets.all(14), child: Row(children: [
            Expanded(child: Column(children: [Text(_l('الأتعاب', 'Billed'), style: const TextStyle(fontSize: 12)), Text(s.money((c['billedMinor'] as num?) ?? 0, ctx.currency), style: const TextStyle(fontWeight: FontWeight.w900))])),
            Expanded(child: Column(children: [Text(_l('المحصل', 'Paid'), style: const TextStyle(fontSize: 12)), Text(s.money((c['paidMinor'] as num?) ?? 0, ctx.currency), style: const TextStyle(fontWeight: FontWeight.w900, color: Color(0xFF1E9E5A)))])),
            Expanded(child: Column(children: [Text(_l('المتبقي', 'Due'), style: const TextStyle(fontSize: 12)), Text(s.money((c['balanceMinor'] as num?) ?? 0, ctx.currency), style: TextStyle(fontWeight: FontWeight.w900, color: ((c['balanceMinor'] as num?) ?? 0) > 0 ? const Color(0xFFD14343) : const Color(0xFF1E9E5A)))])),
          ]))),
          _ClientAppCard(ctx: ctx, c: c, reload: reload),
          LawyerAssignCard(ctx: ctx, path: 'lawyer/clients/$id', current: _maps(c['lawyers']), onSaved: () { reload(); }),
          if ('${c['notes'] ?? ''}'.isNotEmpty) Card(child: Padding(padding: const EdgeInsets.all(14), child: Text('${c['notes']}'))),
          Row(children: [
            Expanded(child: Text(_l('القضايا', 'Cases'), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16))),
            if (ctx.canWrite('cases')) TextButton.icon(onPressed: () async {
              final cid = await Navigator.of(context).push<String>(MaterialPageRoute(builder: (_) => CaseFormPage(ctx: ctx, clientId: id)));
              if (cid != null && context.mounted) { await reload(); if (context.mounted) Navigator.of(context).push(MaterialPageRoute(builder: (_) => CaseDetailPage(ctx: ctx, id: cid))); }
            }, icon: const Icon(Icons.add_rounded), label: Text(_l('قضية جديدة', 'New case'))),
          ]),
          for (final k in _maps(c['cases'])) Card(child: ListTile(
            title: Text('${k['title']}', style: const TextStyle(fontWeight: FontWeight.w800)),
            subtitle: Text(dotted([_no(k['number']), caseType(k['caseType']), k['court']])),
            trailing: legalPill(k['outcome'] != 'NONE' ? k['outcome'] : k['status']),
            onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => CaseDetailPage(ctx: ctx, id: '${k['id']}'))).then((_) => reload()),
          )),
          if (_maps(c['cases']).isEmpty) Padding(padding: const EdgeInsets.all(16), child: Text(_l('لا توجد قضايا بعد', 'No cases yet'), style: const TextStyle(color: Color(0xFF55677A)))),
        ])),
      ),
    );
  }
}

/// The client's access to the office app: the lawyer turns it on, and sends the temporary password by WhatsApp.
class _ClientAppCard extends StatelessWidget {
  const _ClientAppCard({required this.ctx, required this.c, required this.reload});
  final Ctx ctx;
  final Map<String, dynamic> c;
  final Future<void> Function() reload;

  Future<void> _act(BuildContext context, String action) async {
    if (action == 'DISABLE') {
      final yes = await showDialog<bool>(context: context, builder: (x) => AlertDialog(title: Text(_l('إيقاف دخول الموكل؟', 'Turn access off?')), content: Text(_l('سيتم تسجيل خروجه من التطبيق.', 'They will be signed out of the app.')),
          actions: [TextButton(onPressed: () => Navigator.pop(x, false), child: Text(_l('رجوع', 'Back'))), FilledButton(onPressed: () => Navigator.pop(x, true), child: Text(_l('إيقاف', 'Turn off')))]));
      if (yes != true) return;
    }
    Map<String, dynamic>? r;
    if (!context.mounted || !await run(context, () async { r = Map<String, dynamic>.from(await ctx.api.post('lawyer/clients/${c['id']}/app-access', {'action': action}) as Map); })) return;
    await reload();
    if (r?['password'] == null || !context.mounted) return;
    final msg = '${r!['message']}';
    await showModalBottomSheet<void>(context: context, isScrollControlled: true, showDragHandle: true, builder: (x) => SafeArea(child: Padding(
      padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(_l('أرسل بيانات الدخول للموكل', 'Send the sign-in details'), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w900)),
        const SizedBox(height: 12),
        Container(padding: const EdgeInsets.all(14), decoration: BoxDecoration(color: const Color(0xFFF4F6F9), borderRadius: BorderRadius.circular(14)), child: Column(children: [
          Row(children: [Expanded(child: Text(_l('رقم الدخول', 'Sign-in number'))), Text('${r!['phone']}', textDirection: TextDirection.ltr, style: const TextStyle(fontWeight: FontWeight.w900))]),
          const SizedBox(height: 8),
          Row(children: [Expanded(child: Text(_l('كلمة المرور المؤقتة', 'Temporary password'))), SelectableText('${r!['password']}', style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 20, letterSpacing: 3))]),
        ])),
        const SizedBox(height: 8),
        Text(_l('تظهر الآن فقط، والموكل سيغيّرها عند أول دخول.', 'Shown only now; the client changes it at the first sign-in.'), style: const TextStyle(color: Color(0xFF55677A), fontSize: 12.5)),
        const SizedBox(height: 14),
        FilledButton.icon(style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(50), backgroundColor: const Color(0xFF25D366)),
            onPressed: () => launch('https://wa.me/${r!['whatsapp']}?text=${Uri.encodeComponent(msg)}'), icon: const Icon(Icons.chat_rounded), label: Text(_l('إرسال عبر واتساب', 'Send by WhatsApp'))),
        const SizedBox(height: 8),
        OutlinedButton.icon(onPressed: () async { await Clipboard.setData(ClipboardData(text: msg)); if (x.mounted) toast(x, _l('تم نسخ الرسالة', 'Message copied')); },
            icon: const Icon(Icons.copy_rounded), label: Text(_l('نسخ الرسالة', 'Copy the message'))),
      ]),
    )));
  }

  @override
  Widget build(BuildContext context) {
    final on = c['portalEnabled'] == true, hasPhone = '${c['phone'] ?? ''}'.isNotEmpty, write = ctx.canWrite('clients');
    return Card(child: Padding(padding: const EdgeInsets.all(14), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Row(children: [
        const Icon(Icons.phone_iphone_rounded, color: Color(0xFF14213D)),
        const SizedBox(width: 8),
        Expanded(child: Text(_l('تطبيق الموكل', 'Client app'), style: const TextStyle(fontWeight: FontWeight.w900))),
        Container(padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3), decoration: BoxDecoration(color: (on ? const Color(0xFF1E9E5A) : const Color(0xFF55677A)).withValues(alpha: .12), borderRadius: BorderRadius.circular(20)),
            child: Text(on ? _l('مفعّل', 'On') : _l('غير مفعّل', 'Off'), style: TextStyle(color: on ? const Color(0xFF1E9E5A) : const Color(0xFF55677A), fontWeight: FontWeight.w800, fontSize: 12))),
      ]),
      const SizedBox(height: 6),
      Text(on ? (c['portalLastLoginAt'] == null ? _l('مفعّل — لم يدخل بعد', 'On — has not signed in yet') : '${_l('مفعّل — آخر دخول', 'On — last sign-in')} ${fmtDate('${c['portalLastLoginAt']}')}')
              : _l('يتابع قضاياه وجلساتها ويحجز مواعيده من تطبيق المكتب برقم موبايله.', 'They follow their cases and hearings and book sessions in the office app with their mobile.'),
          style: const TextStyle(color: Color(0xFF55677A), fontSize: 13)),
      if (!hasPhone) Padding(padding: const EdgeInsets.only(top: 6), child: Text(_l('أضف رقم موبايل الموكل أولًا.', "Add the client's mobile first."), style: const TextStyle(color: Color(0xFFD98200), fontSize: 12.5))),
      if (write && hasPhone) Padding(padding: const EdgeInsets.only(top: 8), child: Wrap(spacing: 8, runSpacing: 6, children: [
        if (!on) FilledButton.icon(onPressed: () => _act(context, 'ENABLE'), icon: const Icon(Icons.lock_open_rounded), label: Text(_l('تفعيل دخول التطبيق', 'Give app access')))
        else ...[
          OutlinedButton(onPressed: () => _act(context, 'RESET'), child: Text(_l('كلمة مرور مؤقتة جديدة', 'New temporary password'))),
          TextButton(onPressed: () => _act(context, 'DISABLE'), child: Text(_l('إيقاف الدخول', 'Turn off'), style: const TextStyle(color: Color(0xFFD14343)))),
        ],
      ])),
    ])));
  }
}

// ======================================================================================= the lawyer's WhatsApp evening report

/// He links his own WhatsApp once (like WhatsApp Web); every evening at 8 pm tomorrow's report goes from his number to his own chat.
class LawyerWhatsAppCard extends StatefulWidget {
  const LawyerWhatsAppCard({super.key, required this.ctx});
  final Ctx ctx;
  @override
  State<LawyerWhatsAppCard> createState() => LawyerWhatsAppCardState();
}

class LawyerWhatsAppCardState extends State<LawyerWhatsAppCard> {
  Map<String, dynamic>? _i;
  String? _qr, _pairing;
  bool _busy = false;
  Timer? _poll;

  @override
  void initState() { super.initState(); _load(); }

  @override
  void dispose() { _poll?.cancel(); super.dispose(); }

  Future<void> _load() async {
    try {
      final r = Map<String, dynamic>.from(await widget.ctx.api.get('lawyer/whatsapp') as Map);
      if (!mounted) return;
      setState(() => _i = r);
      _watch();
    } catch (_) {}
  }

  bool get _waiting => _i?['enabled'] == true && _i?['status'] != 'CONNECTED';

  void _watch() {
    _poll?.cancel();
    if (!_waiting) return;
    Future<void> tick() async {
      try {
        final q = Map<String, dynamic>.from(await widget.ctx.api.get('lawyer/whatsapp/qr') as Map);
        if (!mounted) return;
        setState(() { _qr = q['qr'] as String?; _pairing = q['pairingCode'] as String?; });
        if (q['status'] == 'CONNECTED') { _poll?.cancel(); await _load(); }
      } catch (_) {}
    }
    tick();
    _poll = Timer.periodic(const Duration(seconds: 6), (_) => tick());
  }

  Future<void> _do(Future<void> Function() f) async {
    setState(() => _busy = true);
    await run(context, f);
    if (mounted) setState(() => _busy = false);
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    final i = _i;
    if (i == null) return const SizedBox.shrink();
    final connected = i['enabled'] == true && i['status'] == 'CONNECTED';
    return Card(child: Padding(padding: const EdgeInsets.all(14), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Row(children: [
        const Icon(Icons.chat_rounded, color: Color(0xFF1E9E5A)),
        const SizedBox(width: 8),
        Expanded(child: Text(_l('التقرير اليومي على واتساب', 'Daily report on WhatsApp'), style: const TextStyle(fontWeight: FontWeight.w900))),
        if (i['enabled'] == true) Text(connected ? _l('مرتبط', 'Linked') : _l('بانتظار الربط', 'Waiting'), style: TextStyle(color: connected ? const Color(0xFF1E9E5A) : const Color(0xFFD98200), fontWeight: FontWeight.w800, fontSize: 12)),
      ]),
      const SizedBox(height: 6),
      Text(_l('كل يوم 8 مساءً تصلك جلسات الغد واستشاراته وطلبات الحجز والمستحقات من رقمك إلى محادثتك مع نفسك — تلقائيًا ومجانًا.',
          "Every day at 8 pm tomorrow's hearings, sessions, waiting requests and dues are sent from your number to your own chat — automatic and free."), style: const TextStyle(color: Color(0xFF55677A), fontSize: 13)),
      if (i['available'] == false) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_l('غير متاح على هذا الخادم.', 'Not available on this server.')))
      else if (i['enabled'] != true) ...[
        const SizedBox(height: 10),
        FilledButton.icon(onPressed: _busy ? null : () => _do(() async { await widget.ctx.api.post('lawyer/whatsapp/enable', {'acceptedRisk': true}); }),
            icon: const Icon(Icons.link_rounded), label: Text(_l('ربط واتساب الخاص بي', 'Link my WhatsApp'))),
      ] else if (!connected) ...[
        const SizedBox(height: 8),
        Text(_l('من هاتف آخر أو من الكمبيوتر اعرض هذا الكود، ثم على هاتفك: واتساب ← الأجهزة المرتبطة ← ربط جهاز. أو استخدم رمز الربط.', 'Show this code on another screen, then on your phone: WhatsApp → Linked devices → Link a device. Or use the pairing code.'), style: const TextStyle(fontSize: 12.5)),
        const SizedBox(height: 8),
        if (_qr != null) Center(child: Container(color: Colors.white, padding: const EdgeInsets.all(8), child: Image.memory(base64Decode(_qr!.split(',').last), width: 220, height: 220, gaplessPlayback: true)))
        else const Center(child: Padding(padding: EdgeInsets.all(16), child: CircularProgressIndicator())),
        if (_pairing != null) Center(child: Padding(padding: const EdgeInsets.only(top: 6), child: SelectableText('${_l('رمز الربط', 'Pairing code')}: $_pairing', style: const TextStyle(fontWeight: FontWeight.w900)))),
      ] else ...[
        const SizedBox(height: 8),
        Text('${_l('مرتبط', 'Linked')}: +${i['phone'] ?? ''}', textDirection: TextDirection.ltr, textAlign: TextAlign.start, style: const TextStyle(fontWeight: FontWeight.w800, color: Color(0xFF1E9E5A))),
        Material(type: MaterialType.transparency, child: SwitchListTile(contentPadding: EdgeInsets.zero, value: i['waReport'] == true, title: Text(_l('أرسل لي التقرير كل يوم 8 مساءً', 'Send me the report daily at 8 pm')),
            onChanged: _busy ? null : (v) => _do(() async { await widget.ctx.api.patch('lawyer/profile', {'waReport': v}); }))),
        OutlinedButton.icon(onPressed: _busy ? null : () async {
          setState(() => _busy = true);
          bool sent = false;
          await run(this.context, () async { sent = (await widget.ctx.api.post('lawyer/whatsapp/report/send-now', {}) as Map)['sent'] == true; });
          if (!mounted) return;
          setState(() => _busy = false);
          toast(this.context, sent ? _l('تم الإرسال — افتح محادثتك مع نفسك', 'Sent — open your own chat') : _l('لم يُرسل: الهاتف غير مرتبط الآن', 'Not sent: the phone is not linked right now'), isError: !sent);
        }, icon: const Icon(Icons.send_rounded), label: Text(_l('أرسل تقرير الغد الآن', "Send tomorrow's report now"))),
      ],
      if (i['enabled'] == true) Align(alignment: AlignmentDirectional.centerStart, child: TextButton(onPressed: _busy ? null : () => _do(() async { await widget.ctx.api.post('lawyer/whatsapp/disable', {}); }),
          child: Text(_l('فك ربط واتساب', 'Unlink WhatsApp'), style: const TextStyle(color: Color(0xFFD14343))))),
    ])));
  }
}

// ======================================================================================= finance, search

class LawyerFinance extends StatefulWidget {
  const LawyerFinance({super.key, required this.ctx});
  final Ctx ctx;
  @override
  State<LawyerFinance> createState() => _LawyerFinanceState();
}

class _LawyerFinanceState extends State<LawyerFinance> {
  DateTimeRange? _range;
  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final ctx = widget.ctx;
    String money(num m) => s.money(m, ctx.currency);
    return Async<Map<String, dynamic>>(
      key: ValueKey(_range),
      load: () async => Map<String, dynamic>.from(await ctx.api.get('lawyer/finance', query: rangeQuery(_range)) as Map),
      builder: (context, f, reload) {
        final monthly = _maps(f['monthly']);
        return RefreshIndicator(onRefresh: reload, child: ListView(padding: const EdgeInsets.all(16), children: [
          Align(alignment: AlignmentDirectional.centerStart, child: DateRangeChip(value: _range, onChanged: (r) => setState(() => _range = r))),
          const SizedBox(height: 8),
          Row(children: [
            Expanded(child: _tile(_l('الأتعاب', 'Billed'), money((f['billedMinor'] as num?) ?? 0), const Color(0xFF2563EB))),
            const SizedBox(width: 8),
            Expanded(child: _tile(_l('المحصل', 'Collected'), money((f['collectedMinor'] as num?) ?? 0), const Color(0xFF1E9E5A))),
            const SizedBox(width: 8),
            Expanded(child: _tile(_l('المستحق', 'Due'), money((f['dueMinor'] as num?) ?? 0), const Color(0xFFD14343))),
          ]),
          const SizedBox(height: 12),
          MonthlyBars(title: _l('الدخل الشهري', 'Monthly income'), ar: _ar, months: [for (final m in monthly) '${m['month']}'], values: [for (final m in monthly) (m['collectedMinor'] as num?) ?? 0]),
          const SizedBox(height: 14),
          Text(_l('الأعلى مستحقات', 'Who owes most'), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16)),
          for (final k in _maps(f['topDue'])) Card(child: ListTile(
            title: Text('${k['title']}', style: const TextStyle(fontWeight: FontWeight.w800)), subtitle: Text(dotted([_no(k['number']), k['clientNames']])),
            trailing: Text(money(k['dueMinor'] as num), style: const TextStyle(fontWeight: FontWeight.w900, color: Color(0xFFD14343))),
            onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => CaseDetailPage(ctx: ctx, id: '${k['id']}'))),
          )),
          const SizedBox(height: 10),
          Text(_l('آخر المدفوعات', 'Recent payments'), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16)),
          for (final p in _maps(f['recentPayments'])) Card(child: ListTile(
            title: Text('${p['clientName'] ?? p['title']}', style: const TextStyle(fontWeight: FontWeight.w800)), subtitle: Text(dotted([p['paidOn'], _ar ? _pmAr['${p['method']}'] : p['method'], _no(p['number'])])),
            trailing: Text('+${money(p['amountMinor'] as num)}', style: const TextStyle(fontWeight: FontWeight.w900, color: Color(0xFF1E9E5A))),
            onTap: p['id'] == null ? null : () => printReceipt(context, widget.ctx, '${p['id']}'),
          )),
        ]));
      },
    );
  }

  Widget _tile(String label, String value, Color c) => Container(
        padding: const EdgeInsets.fromLTRB(12, 11, 12, 11),
        decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16), boxShadow: [BoxShadow(color: const Color(0xFF14213D).withValues(alpha: 0.06), blurRadius: 14, offset: const Offset(0, 5))]),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [Container(width: 8, height: 8, decoration: BoxDecoration(color: c, shape: BoxShape.circle)), const SizedBox(width: 6), Expanded(child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12.5, color: Color(0xFF5E6B80), fontWeight: FontWeight.w700)))]),
          const SizedBox(height: 6),
          FittedBox(fit: BoxFit.scaleDown, alignment: AlignmentDirectional.centerStart, child: Text(value, style: TextStyle(fontWeight: FontWeight.w900, fontSize: 16, color: c == const Color(0xFFD14343) ? c : const Color(0xFF14213D)))),
        ]),
      );
}

class LawyerSearch extends StatefulWidget {
  const LawyerSearch({super.key, required this.ctx});
  final Ctx ctx;
  @override
  State<LawyerSearch> createState() => _LawyerSearchState();
}

class _LawyerSearchState extends State<LawyerSearch> {
  final q = TextEditingController();
  Map<String, dynamic>? r;
  int _seq = 0;
  Future<void> _go(String v) async {
    final mine = ++_seq;
    if (v.trim().length < 2) { setState(() => r = null); return; }
    await Future<void>.delayed(const Duration(milliseconds: 300));
    if (mine != _seq) return;
    try { final x = await widget.ctx.api.get('lawyer/search', query: {'q': v.trim()}); if (mounted && mine == _seq) setState(() => r = Map<String, dynamic>.from(x as Map)); } catch (_) {}
  }
  @override
  Widget build(BuildContext context) {
    final ctx = widget.ctx;
    Widget group(String title, IconData icon, List<Map<String, dynamic>> items, Widget Function(Map<String, dynamic>) row) => items.isEmpty ? const SizedBox.shrink() : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Padding(padding: const EdgeInsets.fromLTRB(4, 12, 4, 4), child: Row(children: [Icon(icon, size: 18, color: const Color(0xFF55677A)), const SizedBox(width: 6), Text('$title (${items.length})', style: const TextStyle(fontWeight: FontWeight.w900, color: Color(0xFF55677A)))])),
          for (final i in items) Card(child: row(i)),
        ]);
    void openCase(Object? id) => Navigator.of(context).push(MaterialPageRoute(builder: (_) => CaseDetailPage(ctx: ctx, id: '$id')));
    return ListView(padding: const EdgeInsets.all(16), children: [
      TextField(controller: q, autofocus: false, onChanged: _go, decoration: InputDecoration(prefixIcon: const Icon(Icons.search_rounded), hintText: _l('اسم، رقم قضية، محكمة، خصم، موبايل…', 'Name, case no., court, opponent, phone…'))),
      if (r == null) Padding(padding: const EdgeInsets.all(24), child: Text(_l('ابحث في الموكلين والقضايا والجلسات والإجراءات والملاحظات والمستندات. (احمد = أحمد)', 'Search clients, cases, hearings, actions, notes and documents.'), textAlign: TextAlign.center, style: const TextStyle(color: Color(0xFF55677A)))),
      if (r != null) ...[
        group(_l('القضايا', 'Cases'), Icons.work_rounded, _maps(r!['cases']), (k) => ListTile(title: Text('${k['title']}', style: const TextStyle(fontWeight: FontWeight.w800)), subtitle: Text(dotted([_no(k['number']), k['courtCaseNo'], k['court']])), trailing: legalPill(k['status']), onTap: () => openCase(k['id']))),
        group(_l('الموكلون', 'Clients'), Icons.people_alt_rounded, _maps(r!['clients']), (c) => ListTile(title: Text('${c['name']}', style: const TextStyle(fontWeight: FontWeight.w800)), subtitle: Text(localPhone(c['phone'])), onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => ClientDetailPage(ctx: ctx, id: '${c['id']}'))))),
        group(_l('الجلسات والمواعيد', 'Hearings'), Icons.event_rounded, _maps(r!['steps']), (s) => ListTile(title: Text('${s['description']}'), subtitle: Text(dotted([stepKind(s['kind']), fmtDate('${s['startsAt']}'), _no(s['number'])])), onTap: () => openCase(s['caseId']))),
        group(_l('الإجراءات', 'Actions'), Icons.note_alt_rounded, _maps(r!['actions']), (a) => ListTile(title: Text('${a['title']}'), subtitle: Text(dotted([_no(a['number']), a['caseTitle'], a['actionDate']])), onTap: () => openCase(a['caseId']))),
        group(_l('الملاحظات', 'Notes'), Icons.sticky_note_2_rounded, _maps(r!['notes']), (n) => ListTile(title: Text('${n['title']}'), subtitle: Text(fmtDate('${n['startsAt']}')), onTap: n['caseId'] == null ? null : () => openCase(n['caseId']))),
        group(_l('المستندات', 'Documents'), Icons.description_rounded, _maps(r!['documents']), (d) => ListTile(title: Text('${d['name']}'), subtitle: Text(_no(d['number'])), onTap: () => openDocument(context, widget.ctx, '${d['url']}', '${d['name']}'))),
        if (['cases', 'clients', 'steps', 'actions', 'notes', 'documents'].every((k) => _maps(r![k]).isEmpty)) Padding(padding: const EdgeInsets.all(24), child: Center(child: Text(_l('لا نتائج', 'Nothing found')))),
      ],
    ]);
  }
}

// ======================================================================================= services, hours, settings

class LawyerServices extends StatelessWidget {
  const LawyerServices({super.key, required this.ctx});
  final Ctx ctx;

  Future<bool> _edit(BuildContext context, [Map<String, dynamic>? sv]) async {
    final name = TextEditingController(text: '${sv?['name'] ?? ''}'), desc = TextEditingController(text: '${sv?['description'] ?? ''}'), price = TextEditingController(text: sv?['priceMinor'] == null ? '' : fmtMoney(sv!['priceMinor'] as num));
    int dur = (sv?['durationMinutes'] as num?)?.toInt() ?? 30;
    String mode = '${sv?['mode'] ?? 'OFFICE'}';
    bool active = sv?['isActive'] != false;
    return formSheet(context, title: sv == null ? _l('خدمة جديدة', 'New service') : _l('تعديل الخدمة', 'Edit service'), canSave: () => name.text.trim().isNotEmpty,
        body: (x, set) => [
              tf(name, _l('اسم الخدمة', 'Service name'), onChanged: (_) => set(() {})),
              tf(desc, _l('الوصف', 'Description'), lines: 2),
              Wrap(spacing: 6, children: [for (final d in const [15, 30, 45, 60, 90]) ChoiceChip(label: Text(_l('$d دقيقة', '$d min')), selected: dur == d, onSelected: (_) => set(() => dur = d))]),
              const SizedBox(height: 8),
              Wrap(spacing: 6, children: [for (final m in const ['OFFICE', 'ONLINE', 'PHONE']) ChoiceChip(label: Text(_ar ? const {'OFFICE': 'بالمكتب', 'ONLINE': 'أونلاين', 'PHONE': 'تليفونيًا'}[m]! : const {'OFFICE': 'At the office', 'ONLINE': 'Online', 'PHONE': 'By phone'}[m]!), selected: mode == m, onSelected: (_) => set(() => mode = m))]),
              const SizedBox(height: 8),
              tf(price, '${_l('السعر (فارغ = لا يظهر)', 'Price (empty = hidden)')} (${ctx.currency})', number: true, ltr: true),
              Material(type: MaterialType.transparency, child: SwitchListTile(contentPadding: EdgeInsets.zero, value: active, onChanged: (v) => set(() => active = v), title: Text(_l('إظهار على الموقع', 'Show on the website')))),
            ],
        onSave: () async {
          final body = {'name': name.text.trim(), 'description': desc.text.trim(), 'durationMinutes': dur, 'priceMinor': price.text.trim().isEmpty ? null : toMinor(price.text), 'mode': mode, 'active': active};
          if (sv == null) { await ctx.api.post('lawyer/services', body); } else { await ctx.api.put('lawyer/services/${sv['id']}', body); }
        });
  }

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    return Async<List<dynamic>>(
      load: () async => await ctx.api.get('lawyer/services') as List,
      builder: (context, list, reload) => RefreshIndicator(onRefresh: reload, child: ListView(padding: const EdgeInsets.all(16), children: [
        if (ctx.canWrite('services')) FilledButton.icon(onPressed: () async { if (await _edit(context)) await reload(); }, icon: const Icon(Icons.add_rounded), label: Text(_l('خدمة جديدة', 'New service'))),
        const SizedBox(height: 8),
        for (final sv in _maps(list)) Card(child: ListTile(
          leading: Icon(const {'OFFICE': Icons.account_balance_rounded, 'ONLINE': Icons.videocam_rounded, 'PHONE': Icons.call_rounded}['${sv['mode']}'] ?? Icons.account_balance_rounded, size: 28, color: const Color(0xFF14213D)),
          title: Text('${sv['name']}', style: TextStyle(fontWeight: FontWeight.w900, color: sv['isActive'] == false ? const Color(0xFF9AA9BA) : null)),
          subtitle: Text(dotted([_l('${sv['durationMinutes']} دقيقة', '${sv['durationMinutes']} min'), sv['priceMinor'] == null ? null : s.money(sv['priceMinor'] as num, ctx.currency), if (sv['isActive'] == false) _l('مخفية', 'hidden')])),
          onTap: ctx.canWrite('services') ? () async { if (await _edit(context, sv)) await reload(); } : null,
          trailing: ctx.canWrite('services') ? IconButton(tooltip: AppLocale.isAr ? 'حذف' : 'Delete', icon: const Icon(Icons.delete_outline_rounded), onPressed: () async { if (await confirm(context, _l('حذف الخدمة؟', 'Delete this service?'), danger: true) && context.mounted && await run(context, () => ctx.api.delete('lawyer/services/${sv['id']}'))) await reload(); }) : null,
        )),
      ])),
    );
  }
}

class LawyerHours extends StatefulWidget {
  const LawyerHours({super.key, required this.ctx});
  final Ctx ctx;
  @override
  State<LawyerHours> createState() => _LawyerHoursState();
}

class _LawyerHoursState extends State<LawyerHours> {
  List<Map<String, dynamic>>? hours;
  List<Map<String, dynamic>> off = [];
  final fe = FieldErrors();
  static const _order = [6, 7, 1, 2, 3, 4, 5];
  @override
  void initState() { super.initState(); fe.addListener(() { if (mounted) setState(() {}); }); _load(); }
  Future<void> _load() async {
    try { final r = Map<String, dynamic>.from(await widget.ctx.api.get('lawyer/hours') as Map); if (mounted) setState(() { hours = _maps(r['hours']); off = _maps(r['timeOff']); }); } catch (e) { if (mounted) toast(context, errorText(e), isError: true); }
  }
  Future<TimeOfDay?> _t(String v) => showTimePicker(context: context, initialTime: TimeOfDay(hour: int.parse(v.split(':')[0]), minute: int.parse(v.split(':')[1])));
  String _fmt(TimeOfDay t) => '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}';
  @override
  Widget build(BuildContext context) {
    if (hours == null) return const Center(child: CircularProgressIndicator());
    final write = widget.ctx.canWrite(['schedule', 'settings']);
    String day(int w) => _ar ? const {1: 'الإثنين', 2: 'الثلاثاء', 3: 'الأربعاء', 4: 'الخميس', 5: 'الجمعة', 6: 'السبت', 7: 'الأحد'}[w]! : const {1: 'Mon', 2: 'Tue', 3: 'Wed', 4: 'Thu', 5: 'Fri', 6: 'Sat', 7: 'Sun'}[w]!;
    return ListView(padding: const EdgeInsets.all(16), children: [
      for (final w in _order) Builder(builder: (context) {
        final on = hours!.any((h) => h['weekday'] == w);
        final ranges = hours!.where((h) => h['weekday'] == w).toList();
        Widget part(String v, Future<void> Function() pick) => InkWell(
              borderRadius: BorderRadius.circular(8),
              onTap: !write ? null : pick,
              child: ConstrainedBox(constraints: const BoxConstraints(minHeight: 44, minWidth: 64), child: Center(child: Text(v, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15, color: Color(0xFF14213D), fontFeatures: [FontFeature.tabularFigures()])))),
            );
        return Card(child: Padding(padding: const EdgeInsets.fromLTRB(14, 6, 10, 12), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Expanded(child: Text(day(w), style: TextStyle(fontWeight: FontWeight.w900, fontSize: 16, color: on ? const Color(0xFF14213D) : const Color(0xFF8A97A8)))),
            Text(on ? _l('مفتوح', 'Open') : _l('إجازة', 'Closed'), style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: on ? const Color(0xFF166B43) : const Color(0xFF8A97A8))),
            const SizedBox(width: 6),
            Switch(value: on, onChanged: !write ? null : (v) => setState(() => v ? hours!.add({'weekday': w, 'start': '11:00', 'end': '17:00'}) : hours!.removeWhere((h) => h['weekday'] == w))),
          ]),
          if (ranges.isNotEmpty) Wrap(spacing: 8, runSpacing: 8, children: [
            for (final h in ranges) Column(key: fe.key('hours[${hours!.indexOf(h)}].start'), crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
              Container(
                decoration: BoxDecoration(color: const Color(0xFFF7F1E3), borderRadius: BorderRadius.circular(12), border: Border.all(color: const Color(0xFFB08D57).withValues(alpha: 0.6))),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  part('${h['start']}', () async { final t = await _t('${h['start']}'); if (t != null) setState(() => h['start'] = _fmt(t)); }),
                  const Text('–', style: TextStyle(fontWeight: FontWeight.w800, color: Color(0xFF8A7440))),
                  part('${h['end']}', () async { final t = await _t('${h['end']}'); if (t != null) setState(() => h['end'] = _fmt(t)); }),
                ]),
              ),
              if (fe.under('hours[${hours!.indexOf(h)}]') != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text(fe.under('hours[${hours!.indexOf(h)}]')!, style: const TextStyle(color: Color(0xFFB42318), fontSize: 12.5, fontWeight: FontWeight.w700))),
            ]),
          ]),
        ])));
      }),
      if (write) FilledButton(onPressed: () async { if (await runForm(context, fe, () => widget.ctx.api.put('lawyer/hours', {'hours': hours})) && context.mounted) toast(context, _l('تم الحفظ', 'Saved')); }, child: Text(_l('حفظ مواعيد العمل', 'Save hours'))),
      const SizedBox(height: 16),
      Text(_l('إجازات وغياب', 'Away / holidays'), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16)),
      for (final o in off) Card(child: ListTile(title: Text('${o['reason']}'.isEmpty ? _l('غير متاح', 'Away') : '${o['reason']}'), subtitle: Text('${fmtDate('${o['startsAt']}')} → ${fmtDate('${o['endsAt']}')}'),
          trailing: write ? IconButton(tooltip: AppLocale.isAr ? 'حذف' : 'Delete', icon: const Icon(Icons.delete_outline_rounded), onPressed: () async { if (await run(context, () => widget.ctx.api.delete('lawyer/time-off/${o['id']}'))) await _load(); }) : null)),
      if (write) OutlinedButton.icon(onPressed: () async {
        final r = await showDateRangePicker(context: context, firstDate: DateTime.now(), lastDate: DateTime.now().add(const Duration(days: 365)));
        if (r == null || !context.mounted) return;
        if (await run(context, () => widget.ctx.api.post('lawyer/time-off', {'startsAt': r.start.toUtc().toIso8601String(), 'endsAt': r.end.add(const Duration(days: 1)).toUtc().toIso8601String(), 'reason': ''}))) await _load();
      }, icon: const Icon(Icons.beach_access_rounded), label: Text(_l('إضافة إجازة', 'Add time off'))),
    ]);
  }
}

/// Booking rules and reminders (the website itself is designed in [LawyerWebsite]).
class LawyerSettings extends StatelessWidget {
  const LawyerSettings({super.key, required this.ctx});
  final Ctx ctx;
  @override
  Widget build(BuildContext context) => ListView(padding: const EdgeInsets.all(16), children: [
        if (ctx.canWrite('whatsapp')) LawyerWhatsAppCard(ctx: ctx),
        Card(child: ListTile(
          leading: const Icon(Icons.public_rounded, color: Color(0xFFB08D57)),
          title: Text(_l('موقعك', 'Your website'), style: const TextStyle(fontWeight: FontWeight.w900)),
          subtitle: Text(ctx.host, textDirection: TextDirection.ltr, textAlign: TextAlign.start),
          trailing: Wrap(children: [IconButton(tooltip: AppLocale.isAr ? 'فتح' : 'Open', onPressed: () => launch('https://${ctx.host}'), icon: const Icon(Icons.open_in_new_rounded)), IconButton(tooltip: _l('تصميم موقعي', 'Design my website'), onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => Scaffold(appBar: AppBar(title: Text(_l('موقعي', 'My website'))), body: LawyerWebsite(ctx: ctx)))), icon: const Icon(Icons.design_services_rounded))]),
        )),
        FormCard(
          ctx: ctx, titleAr: 'قواعد الحجز والتذكيرات', titleEn: 'Booking rules & reminders', loadPath: 'lawyer/profile', savePath: 'lawyer/profile', method: 'PATCH',
          fields: const [
            F(FK.toggle, 'bookingEnabled', 'العملاء يمكنهم الحجز من موقعي', 'Clients can book on my website'),
            F(FK.toggle, 'autoApprove', 'تأكيد الحجوزات تلقائيًا', 'Confirm bookings automatically'),
            F(FK.number, 'slotMinutes', 'مدة الجلسة (دقيقة)', 'Session length (min)'),
            F(FK.number, 'bufferMinutes', 'استراحة بين الجلسات (دقيقة)', 'Break between (min)'),
            F(FK.number, 'minNoticeHours', 'الحجز قبلها بـ (ساعات)', 'Book at least (hours ahead)'),
            F(FK.number, 'maxDaysAhead', 'حتى (أيام مقدمًا)', 'Up to (days ahead)'),
            F(FK.number, 'reminderDaysBefore', 'ذكّرني قبل الجلسات (أيام)', 'Remind me before hearings (days)'),
            F(FK.toggle, 'dailyDigest', 'ملخص مسائي لأجندة الغد', 'Evening digest of tomorrow'),
          ],
        ),
      ]);
}

// ======================================================================================= website designer

const _kAreaIcons = ['⚖️', '🛡️', '👪', '🏢', '👷', '🏠', '🏛️', '📊', '📜', '✍️', '💡', '🧾', '🤝', '🔨', '📁'];

/// The lawyer's public website from the phone: design, photo and cover, practice areas, achievements, education, testimonials, FAQ and contact.
class LawyerWebsite extends StatefulWidget {
  const LawyerWebsite({super.key, required this.ctx, this.only});
  final Ctx ctx;
  /// One setup step's part only (media, areas, credentials, contact, proof, google, design); null shows everything.
  final String? only;
  @override
  State<LawyerWebsite> createState() => _LawyerWebsiteState();
}

class _LawyerWebsiteState extends State<LawyerWebsite> {
  Map<String, dynamic>? _p;
  List<Map<String, dynamic>> _areas = [];
  final _fe = FieldErrors();
  bool _dirty = false, _saving = false;
  int _v = 0; // bumps when list rows move, so their text fields rebuild with the right values
  Ctx get ctx => widget.ctx;

  @override
  void initState() { super.initState(); _load(); }

  /// Edits not yet published are sent when the screen closes (a setup step's «حفظ والتالي», or going back), so nothing typed is lost.
  @override
  void dispose() {
    if (_dirty && !_saving && _p != null && '${_p!['displayName'] ?? ''}'.trim().isNotEmpty) { ctx.api.patch('lawyer/profile', _body()).catchError((_) => null); }
    _fe.dispose();
    super.dispose();
  }

  bool _show(String id) => widget.only == null || widget.only == id;

  Map<String, dynamic> _body() {
    final p = _p!;
    return {
      for (final k in ['displayName', 'title', 'headline', 'bio', 'photoUrl', 'coverUrl', 'barNumber', 'barLevel', 'officeAddress', 'officeCity', 'mapUrl', 'phone', 'whatsapp', 'email', 'template',
        'practiceAreas', 'languages', 'education', 'achievements', 'testimonials', 'faq', 'social', 'googleReviewUrl', 'governorate', 'listedInDirectory']) k: p[k],
      'yearsExperience': int.tryParse('${p['yearsExperience'] ?? 0}') ?? 0,
    };
  }

  Future<void> _load() async {
    try {
      final r = await Future.wait([ctx.api.get('lawyer/profile'), ctx.api.get('lawyer/meta')]);
      if (!mounted) return;
      setState(() { _p = Map<String, dynamic>.from(r[0] as Map); _areas = _maps((r[1] as Map)['practiceAreas']); _dirty = false; _v++; });
    } catch (e) { if (mounted) toast(context, errorText(e), isError: true); }
  }

  void _set(String k, dynamic v) { _p![k] = v; _fe.clear(k); if (!_dirty) setState(() => _dirty = true); }
  void _redraw() => setState(() { _dirty = true; _v++; });
  List<Map<String, dynamic>> _list(String k) => (_p![k] = _maps(_p![k]));
  // the website keeps its pictures as web paths (/api/bff/files/...); the app reads the same file straight from the API
  String? _img(String? u) => u == null || u.isEmpty ? null : u.startsWith('/') ? 'https://${ctx.host}${u.replaceFirst('/api/bff/', '/api/v1/')}' : u;

  Future<void> _upload(String key, double aspect, String variant) async {
    String? id;
    if (await run(context, () async { id = await pickAndUpload(context, ctx.api, 'LOGO', aspect: aspect); }) && id != null) {
      _set(key, '/api/bff/files/$id/content?variant=$variant');
      setState(() {});
    }
  }

  Future<void> _save() async {
    final p = _p!;
    if (!_fe.check({'displayName': '${p['displayName'] ?? ''}'.trim().isEmpty ? _l('اكتب اسمك كما يراه العملاء', 'Write your name as clients should see it') : null})) return;
    setState(() => _saving = true);
    final ok = await runForm(context, _fe, () async { await ctx.api.patch('lawyer/profile', _body()); });
    if (!mounted) return;
    setState(() => _saving = false);
    if (ok) { _dirty = false; toast(context, _l('تم النشر على موقعك ✓', 'Published on your website ✓')); await _load(); }
  }

  Widget _text(String key, String ar, String en, {int lines = 1, bool ltr = false, bool number = false, String? hint}) => Padding(
        key: _fe.key(key),
        padding: const EdgeInsets.only(bottom: 10),
        child: TextFormField(
          key: ValueKey('$key$_v'),
          initialValue: '${_p![key] ?? ''}',
          maxLines: lines,
          textDirection: ltr ? TextDirection.ltr : null,
          keyboardType: number ? TextInputType.number : (lines > 1 ? TextInputType.multiline : null),
          onChanged: (v) => _set(key, number ? (int.tryParse(v) ?? 0) : v),
          decoration: InputDecoration(labelText: _l(ar, en), hintText: hint, errorText: _fe.of(key), errorMaxLines: 3),
        ),
      );

  Widget _rowField(Map<String, dynamic> row, String key, String label, {int lines = 1, bool ltr = false, double? width}) {
    final f = TextFormField(
      key: ValueKey('${identityHashCode(row)}$key$_v'),
      initialValue: '${row[key] ?? ''}',
      maxLines: lines,
      textDirection: ltr ? TextDirection.ltr : null,
      onChanged: (v) { row[key] = v; if (!_dirty) setState(() => _dirty = true); },
      decoration: InputDecoration(labelText: label, isDense: true),
    );
    return Padding(padding: const EdgeInsets.only(bottom: 8), child: width == null ? f : SizedBox(width: width, child: f));
  }

  Widget _listEditor(String key, Map<String, dynamic> blank, Widget Function(Map<String, dynamic> row) body, {String? addAr, String? addEn}) {
    final items = _list(key);
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      for (var i = 0; i < items.length; i++)
        Container(
          margin: const EdgeInsets.only(bottom: 8),
          padding: const EdgeInsets.fromLTRB(12, 12, 4, 4),
          decoration: BoxDecoration(color: const Color(0xFFF4F6F9), borderRadius: BorderRadius.circular(14)),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Expanded(child: body(items[i])),
            Column(children: [
              if (i > 0) IconButton(visualDensity: VisualDensity.compact, tooltip: _l('لأعلى', 'Move up'), onPressed: () { final x = items.removeAt(i); items.insert(i - 1, x); _redraw(); }, icon: const Icon(Icons.arrow_upward_rounded, size: 20)),
              IconButton(visualDensity: VisualDensity.compact, tooltip: _l('حذف', 'Remove'), onPressed: () { items.removeAt(i); _redraw(); }, icon: const Icon(Icons.close_rounded, size: 20, color: Color(0xFFD14343))),
            ]),
          ]),
        ),
      TextButton.icon(onPressed: () { items.add(Map<String, dynamic>.from(blank)); _redraw(); }, icon: const Icon(Icons.add_rounded), label: Text(_l(addAr ?? 'إضافة', addEn ?? 'Add'))),
    ]);
  }

  /// A picture slot: the label, the picture (or a calm placeholder), and one brass round button to upload / change it plus a remove button when there is one.
  Widget _mediaTile({required String label, double? width, required double height, required String? url, required IconData emptyIcon, String? emptyText, required String uploadLabel, required VoidCallback onUpload, required VoidCallback onRemove}) {
    return SizedBox(width: width, child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(label, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5, color: Color(0xFF5E6B80))),
      const SizedBox(height: 6),
      Stack(children: [
        ClipRRect(
          borderRadius: BorderRadius.circular(16),
          child: Container(
            height: height, width: double.infinity, color: const Color(0xFFE8EEF4),
            child: url == null
                ? Column(mainAxisAlignment: MainAxisAlignment.center, children: [Icon(emptyIcon, size: 44, color: const Color(0xFF8A97A8)), if (emptyText != null) Padding(padding: const EdgeInsets.fromLTRB(8, 6, 8, 0), child: Text(emptyText, textAlign: TextAlign.center, style: const TextStyle(color: Color(0xFF6B7A8C), fontSize: 12.5)))])
                : Image.network(url, fit: BoxFit.cover, errorBuilder: (_, __, ___) => const Center(child: Icon(Icons.broken_image_outlined, color: Color(0xFF8A97A8)))),
          ),
        ),
        PositionedDirectional(end: 8, bottom: 8, child: Material(color: const Color(0xFF14213D), shape: const CircleBorder(), elevation: 2, child: IconButton(tooltip: url == null ? uploadLabel : _l('تغيير', 'Change'), onPressed: onUpload, icon: Icon(url == null ? Icons.add_a_photo_rounded : Icons.edit_rounded, color: Colors.white, size: 20), style: IconButton.styleFrom(minimumSize: const Size(44, 44))))),
        if (url != null) PositionedDirectional(start: 8, top: 8, child: Material(color: Colors.white, shape: const CircleBorder(), elevation: 2, child: IconButton(tooltip: _l('حذف', 'Remove'), onPressed: onRemove, icon: const Icon(Icons.close_rounded, color: Color(0xFFD14343), size: 20), style: IconButton.styleFrom(minimumSize: const Size(40, 40))))),
      ]),
    ]));
  }

  Widget _card(String ar, String en, IconData icon, List<Widget> children, {String? hintAr, String? hintEn}) => Card(
        margin: const EdgeInsets.only(bottom: 12),
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Row(children: [Icon(icon, size: 20, color: const Color(0xFFB08D57)), const SizedBox(width: 8), Expanded(child: Text(_l(ar, en), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 15)))]),
            if (hintAr != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text(_l(hintAr, hintEn!), style: const TextStyle(color: Color(0xFF55677A), fontSize: 12.5))),
            const SizedBox(height: 12),
            ...children,
          ]),
        ),
      );

  @override
  Widget build(BuildContext context) {
    final p = _p;
    if (p == null) return const Center(child: CircularProgressIndicator());
    final tpl = '${p['template'] ?? 'classic'}';
    final photo = _img(p['photoUrl'] as String?), cover = _img(p['coverUrl'] as String?);
    final social = Map<String, dynamic>.from((p['social'] as Map?) ?? const {});
    p['social'] = social;
    final chosen = _list('practiceAreas').map((a) => a['key']).toSet();
    return ListenableBuilder(
      listenable: _fe,
      builder: (context, _) => Stack(children: [
        ListView(padding: const EdgeInsets.fromLTRB(14, 14, 14, 96), children: [
          Card(
            margin: const EdgeInsets.only(bottom: 12),
            color: const Color(0xFF14213D),
            child: ListTile(
              leading: const Icon(Icons.public_rounded, color: Color(0xFFB08D57)),
              title: Text(_l('موقعك على الإنترنت', 'Your website'), style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w900)),
              subtitle: Text(ctx.host, textDirection: TextDirection.ltr, textAlign: TextAlign.start, style: const TextStyle(color: Color(0xFFCBD5E1))),
              trailing: IconButton(tooltip: _l('افتح الموقع', 'Open the website'), onPressed: () => launch('https://${ctx.host}'), icon: const Icon(Icons.open_in_new_rounded, color: Colors.white)),
            ),
          ),
          if (_show('design')) _card('التصميم', 'Design', Icons.palette_rounded, [
            DesignChooser(ctx: ctx, current: tpl, savedTheme: p['siteTheme'], write: ctx.canWrite('website'), onSaved: (t, tokens) => setState(() { p['template'] = t; p['siteTheme'] = tokens == null ? null : {'tokens': tokens}; })),
          ]),
          if (_show('media')) _card('صورتك والغلاف', 'Your photo & cover', Icons.photo_camera_rounded, hintAr: 'صورة شخصية واضحة بخلفية هادئة تزيد ثقة العملاء', hintEn: 'A clear portrait on a calm background builds trust', [
            Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              _mediaTile(label: _l('الصورة الشخصية', 'Portrait'), width: 118, height: 148, url: photo, emptyIcon: Icons.person_rounded, uploadLabel: _l('رفع صورة', 'Upload photo'), onUpload: () => _upload('photoUrl', 4 / 5, 'medium'), onRemove: () { _set('photoUrl', null); setState(() {}); }),
              const SizedBox(width: 14),
              Expanded(child: _mediaTile(label: _l('الغلاف', 'Cover'), height: 148, url: cover, emptyIcon: Icons.image_outlined, emptyText: _l('صورة المكتب أو المحكمة', 'Office or court picture'), uploadLabel: _l('رفع غلاف', 'Upload cover'), onUpload: () => _upload('coverUrl', 16 / 7, 'original'), onRemove: () { _set('coverUrl', null); setState(() {}); })),
            ]),
          ]),
          if (_show('credentials')) _card('بياناتك', 'About you', Icons.badge_rounded, [
            _text('title', 'اللقب', 'Title', hint: _l('المستشار / الأستاذ', 'Counsellor')),
            _text('displayName', 'الاسم كما يظهر للعملاء', 'Name as clients see it'),
            _text('headline', 'سطر واحد عنك', 'One line about you', hint: _l('محامٍ بالنقض والإدارية العليا', 'Attorney before the Court of Cassation')),
            _text('bio', 'نبذة', 'Biography', lines: 5),
            Row(children: [
              Expanded(child: _text('yearsExperience', 'سنوات الخبرة', 'Years', number: true, ltr: true)),
              const SizedBox(width: 8),
              Expanded(child: _text('barNumber', 'رقم القيد', 'Bar no.', ltr: true)),
            ]),
            _text('barLevel', 'القيد بالنقابة', 'Bar admission', hint: _l('مقيد بالنقض', 'Admitted before the Court of Cassation')),
          ]),
          if (_show('areas')) _card('مجالات العمل', 'Practice areas', Icons.gavel_rounded, [
            Wrap(spacing: 6, runSpacing: 6, children: [
              for (final a in _areas.where((a) => !chosen.contains(a['key'])))
                ActionChip(
                  label: Text('+ ${_l('${a['nameAr']}', '${a['nameEn']}')}'),
                  onPressed: () { _list('practiceAreas').add({'key': a['key'], 'title': _l('${a['nameAr']}', '${a['nameEn']}'), 'description': '', 'icon': a['icon'] ?? '⚖️'}); _redraw(); },
                ),
            ]),
            const SizedBox(height: 10),
            _listEditor('practiceAreas', {'key': 'custom', 'title': '', 'description': '', 'icon': '⚖️'}, addAr: 'مجال آخر', addEn: 'Another area', (row) => Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  DropdownButton<String>(
                    value: _kAreaIcons.contains(row['icon']) ? row['icon'] as String : '⚖️',
                    underline: const SizedBox.shrink(),
                    items: [for (final i in _kAreaIcons) DropdownMenuItem(value: i, child: Text(i, style: const TextStyle(fontSize: 22)))],
                    onChanged: (v) { row['icon'] = v; _redraw(); },
                  ),
                  const SizedBox(width: 8),
                  Expanded(child: Column(children: [_rowField(row, 'title', _l('اسم المجال', 'Area')), _rowField(row, 'description', _l('وصف قصير', 'Short description'), lines: 2)])),
                ])),
          ]),
          if (_show('credentials')) _card('أرقام وإنجازات', 'Numbers & achievements', Icons.emoji_events_rounded, hintAr: 'تظهر كأرقام كبيرة: ٥٠٠+ قضية، ٢٥ سنة خبرة', hintEn: 'Shown as big numbers: 500+ cases, 25 years', [
            _listEditor('achievements', {'value': '', 'label': ''}, (row) => Row(children: [
                  _rowField(row, 'value', '500+', ltr: true, width: 84),
                  const SizedBox(width: 8),
                  Expanded(child: _rowField(row, 'label', _l('قضية ناجحة', 'cases won'))),
                ])),
          ]),
          if (_show('credentials')) _card('المؤهلات', 'Education', Icons.school_rounded, [
            _listEditor('education', {'title': '', 'place': '', 'year': ''}, (row) => Column(children: [
                  _rowField(row, 'title', _l('المؤهل', 'Degree')),
                  Row(children: [Expanded(child: _rowField(row, 'place', _l('الجهة', 'Where'))), const SizedBox(width: 8), _rowField(row, 'year', _l('السنة', 'Year'), ltr: true, width: 76)]),
                ])),
          ]),
          if (_show('proof')) _card('آراء العملاء', 'Testimonials', Icons.format_quote_rounded, [
            _listEditor('testimonials', {'name': '', 'text': '', 'rating': 5}, (row) => Column(children: [
                  Row(children: [
                    Expanded(child: _rowField(row, 'name', _l('الاسم', 'Name'))),
                    const SizedBox(width: 8),
                    DropdownButton<int>(
                      value: [5, 4, 3].contains(row['rating']) ? row['rating'] as int : 5,
                      underline: const SizedBox.shrink(),
                      items: [for (final r in [5, 4, 3]) DropdownMenuItem(value: r, child: Text('★' * r, style: const TextStyle(color: Color(0xFFB08D57))))],
                      onChanged: (v) { row['rating'] = v; _redraw(); },
                    ),
                  ]),
                  _rowField(row, 'text', _l('رأيه', 'What they said'), lines: 2),
                ])),
          ]),
          if (_show('proof')) _card('أسئلة شائعة', 'FAQ', Icons.help_outline_rounded, [
            _listEditor('faq', {'q': '', 'a': ''}, (row) => Column(children: [_rowField(row, 'q', _l('السؤال', 'Question')), _rowField(row, 'a', _l('الإجابة', 'Answer'), lines: 2)])),
          ]),
          if (_show('google')) _card('جوجل ودليل المحامين', 'Google & the directory', Icons.travel_explore_rounded, [SeoCard(p: p, ctx: ctx, onChanged: () => setState(() => _dirty = true))]),
          if (_show('contact')) _card('التواصل والمكتب', 'Contact & office', Icons.place_rounded, [
            _text('phone', 'الموبايل', 'Phone', ltr: true),
            _text('whatsapp', 'واتساب', 'WhatsApp', ltr: true),
            _text('email', 'البريد', 'Email', ltr: true),
            _text('officeCity', 'المدينة', 'City'),
            _text('officeAddress', 'عنوان المكتب', 'Office address'),
            _text('mapUrl', 'رابط الخريطة', 'Map link', ltr: true, hint: 'https://maps.google.com/...'),
            for (final k in ['facebook', 'linkedin', 'instagram', 'youtube'])
              Padding(
                key: _fe.key('social.$k'),
                padding: const EdgeInsets.only(bottom: 10),
                child: TextFormField(
                  key: ValueKey('social$k$_v'),
                  initialValue: '${social[k] ?? ''}',
                  textDirection: TextDirection.ltr,
                  onChanged: (v) { social[k] = v; _fe.clear('social.$k'); if (!_dirty) setState(() => _dirty = true); },
                  decoration: InputDecoration(labelText: k[0].toUpperCase() + k.substring(1), hintText: 'https://', errorText: _fe.of('social.$k')),
                ),
              ),
          ]),
        ]),
        if (_dirty || _saving) PositionedDirectional(
          start: 0, end: 0, bottom: 0,
          child: DecoratedBox(
            decoration: const BoxDecoration(gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [Color(0x00EEF4FC), Color(0xF2EEF4FC), Color(0xFFEEF4FC)], stops: [0, 0.35, 1])),
            child: SafeArea(top: false, child: Padding(
              padding: const EdgeInsets.fromLTRB(14, 22, 14, 10),
              child: FilledButton.icon(
                style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52), backgroundColor: const Color(0xFF14213D), foregroundColor: Colors.white, disabledBackgroundColor: const Color(0xFFDDF3E7), disabledForegroundColor: const Color(0xFF166B43)),
                onPressed: !_dirty || _saving ? null : _save,
                icon: _saving ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : Icon(_dirty ? Icons.publish_rounded : Icons.check_circle_rounded),
                label: Text(_dirty ? _l('نشر التعديلات على موقعي', 'Publish changes') : _l('كل التعديلات منشورة', 'Everything is published'), style: const TextStyle(fontWeight: FontWeight.w900)),
              ),
            )),
          ),
        ),
      ]),
    );
  }
}
