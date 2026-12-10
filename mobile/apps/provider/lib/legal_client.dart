import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart' show defaultTargetPlatform, TargetPlatform;
import 'package:open_filex/open_filex.dart';
import 'package:path_provider/path_provider.dart';
import 'package:flutter/material.dart';
import 'package:platform_core/platform_core.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'common.dart';
import 'forms.dart' show pickAndUploadFile;
import 'lawyer_panel.dart' show caseType, legalPill, stepKind;
import 'push.dart';
import 'single_business.dart';

// The office app for the lawyer's CLIENTS (only in a single-office app such as com.elhusseiny.lawyer). A client signs in with the mobile
// number the lawyer saved and the temporary password the lawyer sent, chooses their own password, then follows their cases (status,
// hearings, fees, payments), books sessions and gets reminders. Everything goes to the office's own address.

bool get _ar => AppLocale.isAr;
String _l(String ar, String en) => _ar ? ar : en;
List<Map<String, dynamic>> _maps(dynamic v) => ((v as List?) ?? const []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
const _navy = Color(0xFF0B1D3A);
const _gold = Color(0xFFC9A227);

/// The office's own address and the client's sign-in there (kept apart from the staff sign-in).
class ClientAuth {
  static final base = SingleBusiness.officeBase;
  static final session = Session('lawclient', refreshBase: base);
  static final api = ApiClient(baseUrl: base, session: session);

  static Future<Map<String, dynamic>> login(String phone, String password) async {
    final r = await api.post('lawyer/portal/login', {'phone': phone, 'password': password}) as Map<String, dynamic>;
    await session.save(r);
    return Map<String, dynamic>.from(r['user'] as Map);
  }

  static Future<void> changePassword(String current, String next) async {
    final r = await api.post('lawyer/portal/change-password', {'currentPassword': current, 'newPassword': next}) as Map<String, dynamic>;
    await session.save(r);
  }

  static Future<void> signOut() async {
    final t = await PushService.token();
    if (t != null) { try { await api.delete('lawyer/portal/devices', {'token': t}); } catch (_) {} }
    await AuthRepository(api).logout();
  }
}

// ============================================================================================ sign-in

class ClientLoginScreen extends StatefulWidget {
  const ClientLoginScreen({super.key, required this.onSignedIn, required this.onStaff, this.onBack});
  final VoidCallback onSignedIn;
  final VoidCallback onStaff;
  final VoidCallback? onBack;
  @override
  State<ClientLoginScreen> createState() => _ClientLoginScreenState();
}

class _ClientLoginScreenState extends State<ClientLoginScreen> {
  final _phone = TextEditingController(), _pw = TextEditingController();
  final _fe = FieldErrors();
  bool _busy = false, _hide = true;

  Future<void> _go() async {
    if (!_fe.check({
      'phone': _phone.text.trim().isEmpty ? _l('اكتب رقم موبايلك المسجل لدى المكتب', 'Write the mobile number the office has') : null,
      'password': _pw.text.isEmpty ? _l('اكتب كلمة المرور', 'Write your password') : null,
    })) { setState(() {}); return; }
    setState(() => _busy = true);
    Map<String, dynamic>? user;
    final ok = await runForm(context, _fe, () async { user = await ClientAuth.login(_phone.text.trim(), _pw.text); });
    if (!mounted) return;
    setState(() => _busy = false);
    if (!ok) return;
    if (user?['mustChangePassword'] == true) {
      final changed = await Navigator.of(context).push<bool>(MaterialPageRoute(builder: (_) => ClientPasswordScreen(forced: true, current: _pw.text)));
      if (changed != true) { await ClientAuth.signOut(); return; }
    }
    widget.onSignedIn();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        body: ListenableBuilder(
          listenable: _fe,
          builder: (context, _) => ListView(padding: EdgeInsets.zero, children: [
            GradientHeader(
              child: SafeArea(
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(20, 8, 20, 34),
                  child: Column(children: [
                    const Align(alignment: AlignmentDirectional.centerStart, child: LanguageChip(onDark: true)),
                    const SizedBox(height: 8),
                    const DecoratedBox(decoration: BoxDecoration(color: Colors.white, shape: BoxShape.circle), child: Padding(padding: EdgeInsets.all(5), child: BrandLogo(size: 92))),
                    const SizedBox(height: 14),
                    Text(_ar ? SingleBusiness.nameAr : SingleBusiness.nameEn, textAlign: TextAlign.center, style: const TextStyle(color: Colors.white, fontSize: 24, fontWeight: FontWeight.w900)),
                    const SizedBox(height: 6),
                    Text(_l('تابع قضاياك وجلساتك واحجز موعدك', 'Follow your cases and hearings, book your session'), textAlign: TextAlign.center, style: TextStyle(color: Colors.white.withValues(alpha: .85))),
                  ]),
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.all(20),
              child: Card(
                child: Padding(
                  padding: const EdgeInsets.all(18),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    Text(_l('دخول الموكلين', 'Client sign-in'), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w900)),
                    const SizedBox(height: 4),
                    Text(_l('بالرقم المسجل لدى المكتب وكلمة المرور التي أرسلها لك المكتب.', 'With the number the office has and the password the office sent you.'), style: const TextStyle(color: Color(0xFF6B7A8C), fontSize: 13)),
                    const SizedBox(height: 16),
                    Padding(key: _fe.key('phone'), padding: const EdgeInsets.only(bottom: 12), child: TextField(controller: _phone, keyboardType: TextInputType.phone, textDirection: TextDirection.ltr, onChanged: (_) => _fe.clear('phone'),
                        decoration: InputDecoration(labelText: _l('رقم الموبايل', 'Mobile number'), hintText: '01xxxxxxxxx', prefixIcon: const Icon(Icons.phone_iphone_rounded), errorText: _fe.of('phone')))),
                    Padding(key: _fe.key('password'), padding: const EdgeInsets.only(bottom: 16), child: TextField(controller: _pw, obscureText: _hide, onChanged: (_) => _fe.clear('password'), onSubmitted: (_) => _go(),
                        decoration: InputDecoration(labelText: _l('كلمة المرور', 'Password'), prefixIcon: const Icon(Icons.lock_outline_rounded), errorText: _fe.of('password'),
                            suffixIcon: IconButton(onPressed: () => setState(() => _hide = !_hide), icon: Icon(_hide ? Icons.visibility_outlined : Icons.visibility_off_outlined))))),
                    FilledButton(style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52), backgroundColor: _navy), onPressed: _busy ? null : _go,
                        child: _busy ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : Text(_l('دخول', 'Sign in'), style: const TextStyle(fontWeight: FontWeight.w900))),
                    const SizedBox(height: 10),
                    Text(_l('ليس لديك بيانات دخول؟ اطلبها من المكتب.', 'No sign-in details? Ask the office.'), textAlign: TextAlign.center, style: const TextStyle(color: Color(0xFF6B7A8C), fontSize: 12.5)),
                  ]),
                ),
              ),
            ),
            Center(child: TextButton.icon(onPressed: widget.onStaff, icon: const Icon(Icons.badge_outlined), label: Text(_l('دخول فريق المكتب', 'Office team sign-in')))),
            if (widget.onBack != null) Center(child: TextButton.icon(onPressed: widget.onBack, icon: const Icon(Icons.home_rounded), label: Text(_l('صفحة المكتب', 'Office page')))),
            const SizedBox(height: 24),
          ]),
        ),
      );
}

/// First sign-in (forced) or later from the account tab.
class ClientPasswordScreen extends StatefulWidget {
  const ClientPasswordScreen({super.key, this.forced = false, this.current});
  final bool forced;
  final String? current;
  @override
  State<ClientPasswordScreen> createState() => _ClientPasswordScreenState();
}

class _ClientPasswordScreenState extends State<ClientPasswordScreen> {
  late final _cur = TextEditingController(text: widget.current ?? '');
  final _next = TextEditingController(), _again = TextEditingController();
  final _fe = FieldErrors();
  bool _busy = false;

  Future<void> _save() async {
    if (!_fe.check({
      'currentPassword': _cur.text.isEmpty ? _l('اكتب كلمة المرور الحالية', 'Write your current password') : null,
      'newPassword': _next.text.length < 8 ? _l('8 أحرف أو أرقام على الأقل', 'At least 8 characters') : null,
      'again': _again.text != _next.text ? _l('غير مطابقة', 'Does not match') : null,
    })) { setState(() {}); return; }
    setState(() => _busy = true);
    final ok = await runForm(context, _fe, () => ClientAuth.changePassword(_cur.text, _next.text));
    if (!mounted) return;
    setState(() => _busy = false);
    if (ok) { toast(context, _l('تم حفظ كلمة المرور ✓', 'Password saved ✓')); Navigator.of(context).pop(true); }
  }

  Widget _f(TextEditingController c, String key, String label) => Padding(key: _fe.key(key), padding: const EdgeInsets.only(bottom: 12),
      child: TextField(controller: c, obscureText: true, onChanged: (_) => _fe.clear(key), decoration: InputDecoration(labelText: label, errorText: _fe.of(key), prefixIcon: const Icon(Icons.lock_outline_rounded))));

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(_l('كلمة مرور جديدة', 'New password')), automaticallyImplyLeading: !widget.forced),
        body: ListenableBuilder(
          listenable: _fe,
          builder: (context, _) => ListView(padding: const EdgeInsets.all(20), children: [
            if (widget.forced) Container(margin: const EdgeInsets.only(bottom: 16), padding: const EdgeInsets.all(14), decoration: BoxDecoration(color: const Color(0xFFEFF4FF), borderRadius: BorderRadius.circular(14)),
                child: Text(_l('أهلًا بك! اختر كلمة مرور خاصة بك بدل كلمة المرور المؤقتة.', 'Welcome! Choose your own password instead of the temporary one.'), style: const TextStyle(fontWeight: FontWeight.w700))),
            if (!widget.forced || (widget.current ?? '').isEmpty) _f(_cur, 'currentPassword', _l('كلمة المرور الحالية', 'Current password')),
            _f(_next, 'newPassword', _l('كلمة المرور الجديدة', 'New password')),
            _f(_again, 'again', _l('أعد كتابتها', 'Type it again')),
            const SizedBox(height: 8),
            FilledButton(style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52), backgroundColor: _navy), onPressed: _busy ? null : _save,
                child: _busy ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : Text(_l('حفظ', 'Save'), style: const TextStyle(fontWeight: FontWeight.w900))),
          ]),
        ),
      );
}

// ============================================================================================ the client's home (4 tabs)

class ClientHome extends StatefulWidget {
  const ClientHome({super.key, required this.onSignedOut});
  final VoidCallback onSignedOut;
  @override
  State<ClientHome> createState() => _ClientHomeState();
}

class _ClientHomeState extends State<ClientHome> {
  int _tab = 0;
  Map<String, dynamic>? _home, _office;
  final _bookingsKey = GlobalKey<_ClientBookingsState>();

  @override
  void initState() {
    super.initState();
    _load();
    PushService.ensure((token) async { await ClientAuth.api.post('lawyer/portal/devices', {'token': token, 'platform': defaultTargetPlatform == TargetPlatform.iOS ? 'ios' : 'android'}); });
    pushOpened.addListener(_fromPush);
    WidgetsBinding.instance.addPostFrameCallback((_) => _fromPush());
  }

  @override
  void dispose() {
    pushOpened.removeListener(_fromPush);
    super.dispose();
  }

  void _fromPush() {
    final d = pushOpened.value;
    if (d == null || !mounted) return;
    pushOpened.value = null;
    if (d['type'] == 'LEGAL_CLIENT_CASE' && d['caseId'] != null) { Navigator.of(context).push(MaterialPageRoute(builder: (_) => ClientCaseScreen(id: '${d['caseId']}'))); return; }
    if (d['type'] == 'LEGAL_CLIENT_BOOKING') { setState(() => _tab = 2); _bookingsKey.currentState?._load(); }
  }

  Future<void> _load() async {
    try {
      final r = await Future.wait([ClientAuth.api.get('lawyer/portal/home'), ClientAuth.api.get('lawyer/public/profile')]);
      if (mounted) setState(() { _home = Map<String, dynamic>.from(r[0] as Map); _office = Map<String, dynamic>.from(r[1] as Map); });
    } on ApiException catch (e) {
      if (!mounted) return;
      if (e.status == 401 || e.status == 403) { await ClientAuth.session.clear(); widget.onSignedOut(); return; }
      toast(context, errorText(e), isError: true);
    } catch (e) {
      if (mounted) toast(context, errorText(e), isError: true);
    }
  }

  Future<void> _signOut() async {
    await ClientAuth.signOut();
    widget.onSignedOut();
  }

  @override
  Widget build(BuildContext context) {
    final pages = [
      _HomeTab(home: _home, office: _office, onRefresh: _load, onBook: () => setState(() => _tab = 1)),
      _BookTab(office: _office, cases: _maps(_home?['cases']), onBooked: () { setState(() => _tab = 2); _bookingsKey.currentState?._load(); _load(); }),
      ClientBookings(key: _bookingsKey, onChanged: _load),
      Scaffold(appBar: AppBar(title: Text(_l('رسائلي للمكتب', 'Messages with the office'))), body: const ClientThread()),
      _AccountTab(home: _home, office: _office, onSignOut: _signOut),
    ];
    return Scaffold(
      body: IndexedStack(index: _tab, children: pages),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tab,
        onDestinationSelected: (i) => setState(() => _tab = i),
        destinations: [
          NavigationDestination(icon: const Icon(Icons.home_outlined), selectedIcon: const Icon(Icons.home_rounded), label: _l('الرئيسية', 'Home')),
          NavigationDestination(icon: const Icon(Icons.event_available_outlined), selectedIcon: const Icon(Icons.event_available_rounded), label: _l('احجز موعد', 'Book')),
          NavigationDestination(icon: const Icon(Icons.calendar_month_outlined), selectedIcon: const Icon(Icons.calendar_month_rounded), label: _l('مواعيدي', 'My sessions')),
          NavigationDestination(icon: const Icon(Icons.forum_outlined), selectedIcon: const Icon(Icons.forum_rounded), label: _l('الرسائل', 'Messages')),
          NavigationDestination(icon: const Icon(Icons.person_outline_rounded), selectedIcon: const Icon(Icons.person_rounded), label: _l('حسابي', 'Account')),
        ],
      ),
    );
  }
}

String _when(String? iso) {
  if (iso == null) return '';
  final d = DateTime.parse(iso).toLocal();
  final today = DateTime.now();
  final day = DateTime(d.year, d.month, d.day).difference(DateTime(today.year, today.month, today.day)).inDays;
  final dayTxt = day == 0 ? _l('اليوم', 'Today') : day == 1 ? _l('غدًا', 'Tomorrow')
      : '${_ar ? const ['الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت', 'الأحد'][d.weekday - 1] : const ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][d.weekday - 1]} ${d.day}/${d.month}';
  final h = d.hour % 12 == 0 ? 12 : d.hour % 12;
  return '$dayTxt ${'$h:${d.minute.toString().padLeft(2, '0')}'} ${d.hour < 12 ? _l('ص', 'AM') : _l('م', 'PM')}';
}

String _no(Object? n) => '\u2066#$n\u2069';

class _HomeTab extends StatelessWidget {
  const _HomeTab({required this.home, required this.office, required this.onRefresh, required this.onBook});
  final Map<String, dynamic>? home, office;
  final Future<void> Function() onRefresh;
  final VoidCallback onBook;
  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    if (home == null) return const Center(child: CircularProgressIndicator());
    final cases = _maps(home!['cases']), upcoming = _maps(home!['upcoming']);
    final first = '${home!['name'] ?? ''}';
    return RefreshIndicator(
      onRefresh: onRefresh,
      child: ListView(padding: EdgeInsets.zero, children: [
        GradientHeader(
          child: SafeArea(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(20, 14, 20, 26),
              child: Row(children: [
                const DecoratedBox(decoration: BoxDecoration(color: Colors.white, shape: BoxShape.circle), child: Padding(padding: EdgeInsets.all(3), child: BrandLogo(size: 54))),
                const SizedBox(width: 14),
                Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(_l('أهلًا $first', 'Hello $first'), style: const TextStyle(color: Colors.white, fontSize: 22, fontWeight: FontWeight.w900)),
                  Text(_ar ? SingleBusiness.nameAr : SingleBusiness.nameEn, style: TextStyle(color: Colors.white.withValues(alpha: .85))),
                ])),
              ]),
            ),
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            if (upcoming.isNotEmpty) _NextCard(item: upcoming.first) else Card(child: ListTile(
              leading: const Icon(Icons.event_available_rounded, color: _gold),
              title: Text(_l('لا مواعيد قادمة', 'Nothing coming up'), style: const TextStyle(fontWeight: FontWeight.w800)),
              subtitle: Text(_l('احجز استشارة مع المكتب في أي وقت', 'Book a session with the office any time')),
              trailing: FilledButton(onPressed: onBook, style: FilledButton.styleFrom(backgroundColor: _navy, minimumSize: const Size(0, 40), padding: const EdgeInsets.symmetric(horizontal: 16)), child: Text(_l('احجز', 'Book'))),
            )),
            if (upcoming.length > 1) ...[
              const SizedBox(height: 6),
              for (final u in upcoming.skip(1).take(3)) Card(child: ListTile(
                dense: true,
                leading: Icon(u['kind'] == 'BOOKING' ? Icons.chat_rounded : Icons.gavel_rounded, color: _navy),
                title: Text('${u['title']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700)),
                subtitle: Text(_when('${u['startsAt']}')),
              )),
            ],
            const SizedBox(height: 18),
            Text(_l('قضاياي', 'My cases'), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w900)),
            const SizedBox(height: 8),
            if (cases.isEmpty) Padding(padding: const EdgeInsets.all(24), child: Text(_l('لا توجد قضايا مسجلة باسمك بعد.', 'No cases under your name yet.'), textAlign: TextAlign.center, style: const TextStyle(color: Color(0xFF6B7A8C))))
            else for (final k in cases) _CaseCard(k: k, money: (m) => s.money(m, 'EGP')),
          ]),
        ),
      ]),
    );
  }
}

class _NextCard extends StatelessWidget {
  const _NextCard({required this.item});
  final Map<String, dynamic> item;
  @override
  Widget build(BuildContext context) {
    final booking = item['kind'] == 'BOOKING';
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(gradient: const LinearGradient(colors: [_navy, Color(0xFF1E3A5F)]), borderRadius: BorderRadius.circular(20), boxShadow: const [BoxShadow(color: Color(0x330B1D3A), blurRadius: 16, offset: Offset(0, 6))]),
      child: Row(children: [
        Container(width: 48, height: 48, decoration: BoxDecoration(color: _gold.withValues(alpha: .18), borderRadius: BorderRadius.circular(14)), child: Icon(booking ? Icons.chat_rounded : Icons.gavel_rounded, color: _gold)),
        const SizedBox(width: 12),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(booking ? _l('موعدك القادم في المكتب', 'Your next session') : '${_l('القادم', 'Next')}: ${stepKind(item['stepKind'])}', style: const TextStyle(color: _gold, fontWeight: FontWeight.w800, fontSize: 12.5)),
          const SizedBox(height: 2),
          Text(_when('${item['startsAt']}'), style: const TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.w900)),
          Text([item['title'], if ('${item['place'] ?? ''}'.isNotEmpty) item['place'], if (item['caseNumber'] != null) _no(item['caseNumber'])].join(' • '),
              maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(color: Colors.white.withValues(alpha: .85))),
          if (booking && item['status'] == 'PENDING') Padding(padding: const EdgeInsets.only(top: 6), child: Text(_l('بانتظار تأكيد المكتب', 'Waiting for the office to confirm'), style: const TextStyle(color: Color(0xFFFCD34D), fontSize: 12, fontWeight: FontWeight.w700))),
        ])),
      ]),
    );
  }
}

class _CaseCard extends StatelessWidget {
  const _CaseCard({required this.k, required this.money});
  final Map<String, dynamic> k;
  final String Function(num) money;
  @override
  Widget build(BuildContext context) {
    final due = ((k['billedMinor'] as num?) ?? 0) - ((k['paidMinor'] as num?) ?? 0);
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => ClientCaseScreen(id: '${k['id']}'))),
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [legalPill(k['status']), const SizedBox(width: 6), if (k['outcome'] != 'NONE') legalPill(k['outcome']), const Spacer(),
              Text(_no(k['number']), style: const TextStyle(fontWeight: FontWeight.w900, color: Color(0xFF6B7C8D), fontSize: 12))]),
            const SizedBox(height: 8),
            Text('${k['title']}', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w900)),
            const SizedBox(height: 2),
            Text(dotted([caseType(k['caseType']), k['court']]), style: const TextStyle(color: Color(0xFF6B7C8D), fontSize: 12.5)),
            if (k['nextStepAt'] != null || due > 0) const SizedBox(height: 8),
            Row(children: [
              if (k['nextStepAt'] != null) ...[const Icon(Icons.event_rounded, size: 15, color: Color(0xFF6366F1)), const SizedBox(width: 4), Text(_when('${k['nextStepAt']}'), style: const TextStyle(color: Color(0xFF6366F1), fontWeight: FontWeight.w800, fontSize: 12.5))],
              const Spacer(),
              if (due > 0) Text('${_l('متبقي', 'Due')} ${money(due)}', style: const TextStyle(color: Color(0xFFD14343), fontWeight: FontWeight.w800, fontSize: 12.5)),
            ]),
          ]),
        ),
      ),
    );
  }
}

// ============================================================================================ one case

class ClientCaseScreen extends StatefulWidget {
  const ClientCaseScreen({super.key, required this.id});
  final String id;
  @override
  State<ClientCaseScreen> createState() => _ClientCaseScreenState();
}

class _ClientCaseScreenState extends State<ClientCaseScreen> {
  Map<String, dynamic>? _k;

  @override
  void initState() { super.initState(); _load(); }

  Future<void> _load() async {
    try { final r = await ClientAuth.api.get('lawyer/portal/cases/${widget.id}'); if (mounted) setState(() => _k = Map<String, dynamic>.from(r as Map)); }
    catch (e) { if (mounted) toast(context, errorText(e), isError: true); }
  }

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final k = _k;
    return Scaffold(
      appBar: AppBar(title: Text(k == null ? '' : _no(k['number']))),
      body: k == null ? const Center(child: CircularProgressIndicator()) : RefreshIndicator(
        onRefresh: _load,
        child: ListView(padding: const EdgeInsets.all(16), children: _body(k, (m) => s.money(m, 'EGP'))),
      ),
    );
  }

  List<Widget> _body(Map<String, dynamic> k, String Function(num) money) {
    final steps = _maps(k['steps']), payments = _maps(k['payments']);
    final now = DateTime.now();
    final coming = steps.where((x) => x['done'] != true && DateTime.parse('${x['startsAt']}').isAfter(now)).toList().reversed.toList();
    final past = steps.where((x) => !coming.contains(x)).toList();
    final billed = (k['billedMinor'] as num?) ?? 0, paid = (k['paidMinor'] as num?) ?? 0;
    Widget row(String a, Object? b) => '${b ?? ''}'.trim().isEmpty ? const SizedBox.shrink() : Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          SizedBox(width: 110, child: Text(a, style: const TextStyle(color: Color(0xFF6B7C8D)))), Expanded(child: Text('$b', style: const TextStyle(fontWeight: FontWeight.w700)))]));
    return [
      Card(child: Padding(padding: const EdgeInsets.all(16), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [legalPill(k['status']), const SizedBox(width: 6), if (k['outcome'] != 'NONE') legalPill(k['outcome'])]),
        const SizedBox(height: 10),
        Text('${k['title']}', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w900)),
        const SizedBox(height: 10),
        row(_l('النوع', 'Type'), caseType(k['caseType'])),
        row(_l('المحكمة', 'Court'), dotted([k['court'], k['circuit']])),
        row(_l('رقم القضية', 'Case no.'), k['courtCaseNo']),
        row(_l('الخصم', 'Opponent'), k['opponent']),
        row(_l('تاريخ الفتح', 'Opened'), fmtDate('${k['openedOn']}', time: false)),
      ]))),
      const SizedBox(height: 8),
      Text(_l('الجلسات والمواعيد', 'Hearings and dates'), style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w900)),
      const SizedBox(height: 6),
      if (steps.isEmpty) Padding(padding: const EdgeInsets.all(16), child: Text(_l('لم تُحدد مواعيد بعد.', 'No dates set yet.'), style: const TextStyle(color: Color(0xFF6B7C8D)))),
      for (final x in coming) _StepTile(x: x, coming: true),
      for (final x in past) _StepTile(x: x, coming: false),
      const SizedBox(height: 14),
      Text(_l('الأتعاب', 'Fees'), style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w900)),
      const SizedBox(height: 6),
      Card(child: Padding(padding: const EdgeInsets.all(16), child: Column(children: [
        Row(children: [Expanded(child: _money(_l('الإجمالي', 'Total'), money(billed), const Color(0xFF0B1D3A))), Expanded(child: _money(_l('المدفوع', 'Paid'), money(paid), const Color(0xFF1E9E5A))),
          Expanded(child: _money(_l('المتبقي', 'Due'), money(((k['balanceMinor'] as num?) ?? 0)), const Color(0xFFD14343)))]),
        if (billed > 0) ...[const SizedBox(height: 12), ClipRRect(borderRadius: BorderRadius.circular(8), child: LinearProgressIndicator(value: (paid / billed).clamp(0, 1).toDouble(), minHeight: 8, backgroundColor: const Color(0xFFE8EEF4), color: const Color(0xFF1E9E5A)))],
        for (final p in payments) ListTile(dense: true, contentPadding: EdgeInsets.zero, leading: const Icon(Icons.check_circle_rounded, color: Color(0xFF1E9E5A)),
            title: Text(money((p['amountMinor'] as num?) ?? 0), style: const TextStyle(fontWeight: FontWeight.w800)), trailing: Text(fmtDate('${p['paidOn']}', time: false))),
      ]))),
      if (_maps(k['updates']).isNotEmpty) ...[
        const SizedBox(height: 14),
        Text(_l('آخر الأخبار من المكتب', 'Updates from the office'), style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w900)),
        const SizedBox(height: 6),
        for (final u in _maps(k['updates'])) Card(child: ListTile(
          leading: const Icon(Icons.campaign_rounded, color: _gold),
          title: Text('${u['title']}', style: const TextStyle(fontWeight: FontWeight.w800)),
          subtitle: Text(dotted([fmtDate('${u['actionDate']}', time: false), u['notes']])),
        )),
      ],
      const SizedBox(height: 14),
      Row(children: [
        Expanded(child: Text(_l('المستندات', 'Documents'), style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w900))),
        FilledButton.icon(style: FilledButton.styleFrom(minimumSize: const Size(0, 44)), onPressed: _uploading ? null : _upload, icon: _uploading ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : const Icon(Icons.upload_file_rounded, size: 18), label: Text(_l('أرسل مستندًا', 'Send a document'))),
      ]),
      const SizedBox(height: 6),
      if (_maps(k['documents']).isEmpty) Padding(padding: const EdgeInsets.all(12), child: Text(_l('لا توجد مستندات بعد.', 'No documents yet.'), style: const TextStyle(color: Color(0xFF6B7C8D)))),
      for (final d in _maps(k['documents'])) Card(child: ListTile(
        leading: Icon('${d['contentType']}'.contains('pdf') ? Icons.picture_as_pdf_rounded : Icons.image_rounded, color: '${d['contentType']}'.contains('pdf') ? const Color(0xFFD14343) : const Color(0xFF0EA5E9)),
        title: Text('${d['name']}', style: const TextStyle(fontWeight: FontWeight.w800)),
        subtitle: Text('${d['mine'] == true ? _l('أرسلته أنت', 'Sent by you') : _l('من المكتب', 'From the office')} · ${fmtDate('${d['createdAt']}', time: false)}'),
        onTap: () => _open('${d['url']}', '${d['name']}'),
      )),
      Padding(padding: const EdgeInsets.only(top: 4), child: Text(_l('صور أو ملفات PDF حتى 15 ميجا. المكتب يراها فورًا.', 'Pictures or PDF files up to 15 MB. The office sees them at once.'), style: const TextStyle(fontSize: 12, color: Color(0xFF8A9AAB)))),
      const SizedBox(height: 14),
      Text(_l('اسأل المكتب عن هذه القضية', 'Ask the office about this case'), style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w900)),
      const SizedBox(height: 6),
      SizedBox(height: 380, child: Card(child: ClientThread(caseId: '${k['id']}'))),
    ];
  }

  bool _uploading = false;

  Future<void> _upload() async {
    setState(() => _uploading = true);
    try {
      final f = await pickAndUploadFile(context, ClientAuth.api, 'LEGAL_DOCUMENT');
      if (f != null) {
        await ClientAuth.api.post('lawyer/portal/cases/${widget.id}/documents', {'fileId': f.id, 'name': f.name});
        if (mounted) toast(context, _l('تم إرسال المستند للمكتب', 'The document was sent to the office'));
        await _load();
      }
    } catch (e) {
      if (mounted) toast(context, errorText(e), isError: true);
    } finally {
      if (mounted) setState(() => _uploading = false);
    }
  }

  Future<void> _open(String url, String name) async {
    try {
      final bytes = await ClientAuth.api.getBytes(url.replaceFirst(RegExp(r'^/api/(v1|bff)/'), ''));
      final dir = await getTemporaryDirectory();
      final f = File('${dir.path}/${DateTime.now().millisecondsSinceEpoch}_${name.replaceAll(RegExp(r'[\\/:*?"<>|]'), '_')}');
      await f.writeAsBytes(bytes, flush: true);
      final r = await OpenFilex.open(f.path);
      if (r.type != ResultType.done && mounted) toast(context, _l('لا يوجد تطبيق على الهاتف يفتح هذا الملف', 'No app on this phone can open this file'), isError: true);
    } catch (e) {
      if (mounted) toast(context, errorText(e), isError: true);
    }
  }

  Widget _money(String label, String v, Color c) => Column(children: [Text(label, style: const TextStyle(color: Color(0xFF6B7C8D), fontSize: 12)), const SizedBox(height: 4), FittedBox(child: Text(v, style: TextStyle(color: c, fontWeight: FontWeight.w900, fontSize: 15)))]);
}

class _StepTile extends StatelessWidget {
  const _StepTile({required this.x, required this.coming});
  final Map<String, dynamic> x;
  final bool coming;
  @override
  Widget build(BuildContext context) => Card(
        color: coming ? const Color(0xFFEEF2FF) : null,
        child: ListTile(
          leading: Icon(x['done'] == true ? Icons.check_circle_rounded : coming ? Icons.event_rounded : Icons.history_rounded, color: x['done'] == true ? const Color(0xFF1E9E5A) : coming ? const Color(0xFF6366F1) : const Color(0xFF9AA9BA)),
          title: Text('${stepKind(x['kind'])} — ${x['description']}', style: const TextStyle(fontWeight: FontWeight.w800)),
          subtitle: Text([_when('${x['startsAt']}'), if ('${x['location'] ?? ''}'.isNotEmpty) '📍 ${x['location']}', if ('${x['result'] ?? ''}'.isNotEmpty) '${_l('النتيجة', 'Result')}: ${x['result']}'].join('\n')),
          isThreeLine: '${x['result'] ?? ''}'.isNotEmpty || '${x['location'] ?? ''}'.isNotEmpty,
        ),
      );
}

// ============================================================================================ booking

class _BookTab extends StatefulWidget {
  const _BookTab({required this.office, required this.cases, required this.onBooked, this.guest = false});
  /// A visitor without an account: asks for a name and a phone, and the request is remembered on this phone (see [GuestBookings]).
  final bool guest;
  final Map<String, dynamic>? office;
  final List<Map<String, dynamic>> cases;
  final VoidCallback onBooked;
  @override
  State<_BookTab> createState() => _BookTabState();
}

class _BookTabState extends State<_BookTab> {
  String? _service, _caseId;
  String? _day, _slot;
  List<Map<String, dynamic>> _days = [];
  List<String>? _slots;
  final _topic = TextEditingController(), _name = TextEditingController(), _phone = TextEditingController();
  final _fe = FieldErrors();
  bool _busy = false;

  List<Map<String, dynamic>> get _services => _maps(widget.office?['services']);

  Future<void> _loadDays() async {
    setState(() { _days = []; _day = null; _slots = null; _slot = null; });
    try {
      final r = await ClientAuth.api.get('lawyer/public/availability', query: {'serviceId': _service, 'days': '21'});
      if (mounted) setState(() => _days = _maps(r));
    } catch (e) { if (mounted) toast(context, errorText(e), isError: true); }
  }

  Future<void> _loadSlots(String day) async {
    setState(() { _day = day; _slots = null; _slot = null; });
    try {
      final r = await ClientAuth.api.get('lawyer/public/slots', query: {'date': day, 'serviceId': _service});
      if (mounted) setState(() => _slots = ((r as List?) ?? const []).map((e) => '$e').toList());
    } catch (e) { if (mounted) toast(context, errorText(e), isError: true); }
  }

  Future<void> _book() async {
    if (_slot == null) return;
    if (widget.guest && !_fe.check({
      'name': _name.text.trim().length < 2 ? _l('اكتب اسمك', 'Write your name') : null,
      'phone': _phone.text.trim().length < 8 ? _l('اكتب رقم موبايل يمكن الاتصال به', 'Write a phone we can call') : null,
    })) { setState(() {}); return; }
    setState(() => _busy = true);
    Map<String, dynamic>? made;
    final ok = widget.guest
        ? await runForm(context, _fe, () async {
            made = Map<String, dynamic>.from(await ClientAuth.api.post('lawyer/public/bookings', {'serviceId': _service, 'startsAt': _slot, 'name': _name.text.trim(), 'phone': _phone.text.trim(), 'topic': _topic.text.trim()}) as Map);
            await GuestBookings.add('${made!['code']}', _phone.text.trim());
          })
        : await run(context, () async {
            made = Map<String, dynamic>.from(await ClientAuth.api.post('lawyer/portal/bookings', {'serviceId': _service, 'startsAt': _slot, 'topic': _topic.text.trim(), 'caseId': _caseId}) as Map);
          });
    if (!mounted) return;
    setState(() => _busy = false);
    if (!ok) return;
    await showDialog<void>(context: context, builder: (c) => AlertDialog(
      icon: const Icon(Icons.check_circle_rounded, color: Color(0xFF1E9E5A), size: 48),
      title: Text(made?['status'] == 'APPROVED' ? _l('تم تأكيد موعدك', 'Your session is confirmed') : _l('تم إرسال طلبك', 'Request sent')),
      content: Text('${_when(_slot)}\n${widget.guest ? '${_l('كود الحجز', 'Booking code')}: ${made?['code']}\n${_l('تابع حالته من «حجوزاتي» في الصفحة الرئيسية.', 'Follow it from «My bookings» on the home page.')}' : made?['status'] == 'APPROVED' ? '' : _l('سيصلك إشعار عند تأكيد المكتب.', 'You will be notified when the office confirms.')}', textAlign: TextAlign.center),
      actions: [FilledButton(onPressed: () => Navigator.pop(c), child: Text(_l('تمام', 'OK')))],
    ));
    setState(() { _slot = null; _slots = null; _day = null; _topic.clear(); });
    widget.onBooked();
  }

  @override
  void initState() { super.initState(); if (widget.office != null) WidgetsBinding.instance.addPostFrameCallback((_) => _loadDays()); }

  @override
  void didUpdateWidget(covariant _BookTab old) {
    super.didUpdateWidget(old);
    if (old.office == null && widget.office != null) _loadDays();
  }

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    if (widget.office == null) return const Center(child: CircularProgressIndicator());
    if (widget.office!['bookingEnabled'] == false) return Center(child: Padding(padding: const EdgeInsets.all(28), child: Text(_l('الحجز من التطبيق متوقف الآن. تواصل مع المكتب.', 'Booking is closed right now. Please contact the office.'), textAlign: TextAlign.center)));
    return SafeArea(
      child: ListView(padding: const EdgeInsets.all(16), children: [
        Text(_l('احجز موعدًا مع المكتب', 'Book a session'), style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w900)),
        const SizedBox(height: 14),
        Text(_l('1. نوع الموعد', '1. Kind of session'), style: const TextStyle(fontWeight: FontWeight.w900)),
        const SizedBox(height: 6),
        for (final sv in _services) Card(
          color: _service == sv['id'] ? const Color(0xFFEFF4FF) : null,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: BorderSide(color: _service == sv['id'] ? _navy : Colors.transparent, width: 1.5)),
          child: ListTile(
            onTap: () { setState(() => _service = '${sv['id']}'); _loadDays(); },
            leading: Icon(_service == sv['id'] ? Icons.radio_button_checked_rounded : Icons.radio_button_off_rounded, color: _navy),
            title: Text('${sv['name']}', style: const TextStyle(fontWeight: FontWeight.w800)),
            subtitle: Text(dotted(['${sv['durationMinutes']} ${_l('دقيقة', 'min')}', if (((sv['priceMinor'] as num?) ?? 0) > 0) s.money(sv['priceMinor'] as num, 'EGP')])),
          ),
        ),
        const SizedBox(height: 14),
        Text(_l('2. اليوم', '2. Day'), style: const TextStyle(fontWeight: FontWeight.w900)),
        const SizedBox(height: 6),
        SizedBox(
          height: 78,
          child: _days.isEmpty ? const Center(child: CircularProgressIndicator()) : ListView(scrollDirection: Axis.horizontal, children: [
            for (final d in _days)
              Builder(builder: (_) {
                final date = DateTime.parse('${d['date']}'), free = ((d['free'] as num?) ?? 0) > 0, on = _day == d['date'];
                return Padding(padding: const EdgeInsetsDirectional.only(end: 8), child: InkWell(
                  borderRadius: BorderRadius.circular(16),
                  onTap: free ? () => _loadSlots('${d['date']}') : null,
                  child: Container(width: 62, decoration: BoxDecoration(color: on ? _navy : free ? Colors.white : const Color(0xFFF1F3F6), borderRadius: BorderRadius.circular(16), border: Border.all(color: on ? _navy : const Color(0xFFE2E8F0))),
                    child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                      Text(_ar ? const ['إثن', 'ثلا', 'أرب', 'خمي', 'جمع', 'سبت', 'أحد'][date.weekday - 1] : const ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][date.weekday - 1], style: TextStyle(fontSize: 11, color: on ? Colors.white70 : const Color(0xFF6B7C8D))),
                      Text('${date.day}', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w900, color: on ? Colors.white : free ? _navy : const Color(0xFFB0BBC7))),
                      Text('${date.month}/${date.year % 100}', style: TextStyle(fontSize: 10, color: on ? Colors.white70 : const Color(0xFF9AA9BA))),
                    ])),
                ));
              }),
          ]),
        ),
        if (_day != null) ...[
          const SizedBox(height: 14),
          Text(_l('3. الوقت', '3. Time'), style: const TextStyle(fontWeight: FontWeight.w900)),
          const SizedBox(height: 6),
          if (_slots == null) const Center(child: CircularProgressIndicator())
          else if (_slots!.isEmpty) Text(_l('لا أوقات متاحة في هذا اليوم', 'No free times this day'))
          else Wrap(spacing: 8, runSpacing: 8, children: [
            for (final sl in _slots!) ChoiceChip(label: Text(_when(sl).split(' ').skip(1).join(' '), textDirection: TextDirection.ltr), selected: _slot == sl, selectedColor: _gold.withValues(alpha: .3), onSelected: (_) => setState(() => _slot = sl)),
          ]),
        ],
        if (_slot != null) ...[
          const SizedBox(height: 14),
          if (widget.guest) ListenableBuilder(listenable: _fe, builder: (context, _) => Column(children: [
            Padding(key: _fe.key('name'), padding: const EdgeInsets.only(bottom: 10), child: TextField(controller: _name, onChanged: (_) => _fe.clear('name'), decoration: InputDecoration(labelText: _l('اسمك', 'Your name'), prefixIcon: const Icon(Icons.person_outline_rounded), errorText: _fe.of('name')))),
            Padding(key: _fe.key('phone'), padding: const EdgeInsets.only(bottom: 10), child: TextField(controller: _phone, keyboardType: TextInputType.phone, textDirection: TextDirection.ltr, onChanged: (_) => _fe.clear('phone'),
                decoration: InputDecoration(labelText: _l('رقم الموبايل', 'Mobile number'), hintText: '01xxxxxxxxx', prefixIcon: const Icon(Icons.phone_iphone_rounded), errorText: _fe.of('phone')))),
          ])),
          if (!widget.guest && widget.cases.isNotEmpty) DropdownButtonFormField<String?>(
            initialValue: _caseId,
            decoration: InputDecoration(labelText: _l('عن قضية؟ (اختياري)', 'About a case? (optional)')),
            items: [DropdownMenuItem(value: null, child: Text(_l('موضوع جديد', 'A new matter'))), for (final k in widget.cases) DropdownMenuItem(value: '${k['id']}', child: Text('${k['title']}', overflow: TextOverflow.ellipsis))],
            onChanged: (v) => setState(() => _caseId = v),
          ),
          const SizedBox(height: 10),
          TextField(controller: _topic, maxLines: 3, decoration: InputDecoration(labelText: _l('ما الموضوع؟ (اختياري)', 'What is it about? (optional)'))),
          const SizedBox(height: 14),
          FilledButton.icon(style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(54), backgroundColor: _navy), onPressed: _busy ? null : _book,
              icon: _busy ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : const Icon(Icons.check_rounded),
              label: Text('${_l('تأكيد الحجز', 'Confirm')} — ${_when(_slot)}', style: const TextStyle(fontWeight: FontWeight.w900))),
        ],
      ]),
    );
  }
}

// ============================================================================================ my bookings

class ClientBookings extends StatefulWidget {
  const ClientBookings({super.key, required this.onChanged});
  final VoidCallback onChanged;
  @override
  State<ClientBookings> createState() => _ClientBookingsState();
}

class _ClientBookingsState extends State<ClientBookings> {
  List<Map<String, dynamic>>? _list;

  @override
  void initState() { super.initState(); _load(); }

  Future<void> _load() async {
    try { final r = await ClientAuth.api.get('lawyer/portal/bookings'); if (mounted) setState(() => _list = _maps(r)); }
    catch (e) { if (mounted) toast(context, errorText(e), isError: true); }
  }

  Future<void> _cancel(Map<String, dynamic> b) async {
    final yes = await showDialog<bool>(context: context, builder: (c) => AlertDialog(title: Text(_l('إلغاء الموعد؟', 'Cancel this session?')), content: Text(_when('${b['startsAt']}')),
        actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: Text(_l('رجوع', 'Back'))), FilledButton(onPressed: () => Navigator.pop(c, true), child: Text(_l('إلغاء الموعد', 'Cancel it')))]));
    if (yes != true || !mounted) return;
    if (await run(context, () async { await ClientAuth.api.post('lawyer/portal/bookings/${b['id']}/cancel', {}); })) { await _load(); widget.onChanged(); }
  }

  @override
  Widget build(BuildContext context) {
    final list = _list;
    return SafeArea(
      child: RefreshIndicator(
        onRefresh: _load,
        child: ListView(padding: const EdgeInsets.all(16), children: [
          Text(_l('مواعيدي', 'My sessions'), style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w900)),
          const SizedBox(height: 12),
          if (list == null) const Padding(padding: EdgeInsets.all(40), child: Center(child: CircularProgressIndicator()))
          else if (list.isEmpty) Padding(padding: const EdgeInsets.all(40), child: Text(_l('لا مواعيد بعد. احجز من «احجز موعد».', 'No sessions yet. Book one from «Book».'), textAlign: TextAlign.center, style: const TextStyle(color: Color(0xFF6B7A8C))))
          else for (final b in list) Builder(builder: (_) {
            final d = DateTime.parse('${b['startsAt']}').toLocal();
            final open = (b['status'] == 'PENDING' || b['status'] == 'APPROVED') && d.isAfter(DateTime.now());
            return Card(child: Padding(padding: const EdgeInsets.all(12), child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Container(width: 58, padding: const EdgeInsets.symmetric(vertical: 8), decoration: BoxDecoration(color: open ? const Color(0xFFEFF4FF) : const Color(0xFFF1F3F6), borderRadius: BorderRadius.circular(14)),
                  child: Column(children: [Text('${d.day}', style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w900, color: _navy)), Text('${d.month}/${d.year % 100}', style: const TextStyle(fontSize: 11, color: Color(0xFF6B7C8D)))])),
              const SizedBox(width: 12),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [Expanded(child: Text('${b['serviceName'] ?? _l('استشارة', 'Session')}', style: const TextStyle(fontWeight: FontWeight.w900))), legalPill(b['status'])]),
                Text(_when('${b['startsAt']}'), style: const TextStyle(color: Color(0xFF6B7C8D))),
                if ('${b['decisionNote'] ?? ''}'.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 4), child: Text('${b['decisionNote']}', style: const TextStyle(fontSize: 12.5))),
                if (open) Align(alignment: AlignmentDirectional.centerEnd, child: TextButton(onPressed: () => _cancel(b), child: Text(_l('إلغاء', 'Cancel'), style: const TextStyle(color: Color(0xFFD14343))))),
              ])),
            ])));
          }),
        ]),
      ),
    );
  }
}

// ============================================================================================ account

class _AccountTab extends StatelessWidget {
  const _AccountTab({required this.home, required this.office, required this.onSignOut});
  final Map<String, dynamic>? home, office;
  final VoidCallback onSignOut;
  @override
  Widget build(BuildContext context) {
    final phone = '${office?['phone'] ?? ''}', wa = '${office?['whatsapp'] ?? ''}';
    Widget tile(IconData i, String t, {String? sub, Widget? trailing, VoidCallback? onTap, Color? color}) =>
        Card(child: ListTile(leading: Icon(i, color: color ?? _navy), title: Text(t, style: TextStyle(fontWeight: FontWeight.w800, color: color)), subtitle: sub == null ? null : Text(sub, textDirection: TextDirection.ltr, textAlign: TextAlign.start), trailing: trailing, onTap: onTap));
    return SafeArea(
      child: ListView(padding: const EdgeInsets.all(16), children: [
        Text(_l('حسابي', 'My account'), style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w900)),
        const SizedBox(height: 12),
        tile(Icons.person_rounded, '${home?['name'] ?? ''}', sub: '${home?['phone'] ?? ''}'),
        tile(Icons.lock_reset_rounded, _l('تغيير كلمة المرور', 'Change password'), trailing: const Icon(Icons.chevron_right_rounded),
            onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const ClientPasswordScreen()))),
        tile(Icons.translate_rounded, _l('اللغة', 'Language'), trailing: const LanguageChip()),
        const SizedBox(height: 10),
        Text(_l('تواصل مع المكتب', 'Contact the office'), style: const TextStyle(fontWeight: FontWeight.w900)),
        const SizedBox(height: 6),
        if (phone.isNotEmpty) tile(Icons.call_rounded, _l('اتصال', 'Call'), sub: phone, onTap: () => launch('tel:$phone')),
        if (wa.isNotEmpty) tile(Icons.chat_rounded, 'WhatsApp', sub: wa, color: const Color(0xFF1E9E5A), onTap: () => launch('https://wa.me/${wa.replaceAll(RegExp(r'[^0-9]'), '')}')),
        tile(Icons.public_rounded, _l('موقع المكتب', 'Office website'), sub: Uri.parse(ClientAuth.base).host, onTap: () => launch(ClientAuth.base)),
        const SizedBox(height: 10),
        tile(Icons.logout_rounded, _l('تسجيل الخروج', 'Sign out'), color: const Color(0xFFD14343), onTap: onSignOut),
      ]),
    );
  }
}

// ============================================================================================ before sign-in: the office, guest booking

String officeImage(String? u) => u == null || u.isEmpty ? '' : u.startsWith('/') ? '${ClientAuth.base}${u.replaceFirst('/api/bff/', '/api/v1/')}' : u;

/// The requests a visitor made from this phone (code + phone), so they can follow and cancel them without an account.
class GuestBookings {
  static const _k = 'lawyer.guest.bookings';
  static Future<List<Map<String, String>>> all() async {
    try {
      final p = await SharedPreferences.getInstance();
      return (p.getStringList(_k) ?? const []).map((e) { final x = e.split('|'); return {'code': x[0], 'phone': x.length > 1 ? x[1] : ''}; }).toList();
    } catch (_) { return []; }
  }
  static Future<void> add(String code, String phone) async {
    try {
      final p = await SharedPreferences.getInstance();
      final l = [...(p.getStringList(_k) ?? const <String>[]).where((e) => !e.startsWith('$code|')), '$code|$phone'];
      await p.setStringList(_k, l.length > 20 ? l.sublist(l.length - 20) : l);
    } catch (_) {}
  }
  static Future<void> remove(String code) async {
    try { final p = await SharedPreferences.getInstance(); await p.setStringList(_k, (p.getStringList(_k) ?? const <String>[]).where((e) => !e.startsWith('$code|')).toList()); } catch (_) {}
  }
}

/// What everyone sees after the splash: the lawyer, his practice, services and contact; guests book a session; clients and the team sign in.
class OfficeLanding extends StatefulWidget {
  const OfficeLanding({super.key, required this.onClient, required this.onStaff});
  final VoidCallback onClient, onStaff;
  @override
  State<OfficeLanding> createState() => _OfficeLandingState();
}

class _OfficeLandingState extends State<OfficeLanding> {
  Map<String, dynamic>? _p;
  Object? _error;
  List<Map<String, dynamic>> _mine = [];

  @override
  void initState() { super.initState(); _load(); }

  Future<void> _load() async {
    try {
      final r = Map<String, dynamic>.from(await ClientAuth.api.get('lawyer/public/profile') as Map);
      if (mounted) setState(() { _p = r; _error = null; });
    } catch (e) { if (mounted) setState(() => _error = e); }
    await _loadMine();
  }

  Future<void> _loadMine() async {
    final out = <Map<String, dynamic>>[];
    for (final g in (await GuestBookings.all()).reversed) {
      try {
        final b = Map<String, dynamic>.from(await ClientAuth.api.post('lawyer/public/bookings/track', {'code': g['code'], 'phone': g['phone']}) as Map);
        b['phone'] = g['phone'];
        if (DateTime.parse('${b['startsAt']}').isAfter(DateTime.now().subtract(const Duration(days: 1)))) out.add(b);
      } on ApiException catch (e) {
        if (e.status == 404) await GuestBookings.remove('${g['code']}');
      } catch (_) {}
    }
    if (mounted) setState(() => _mine = out);
  }

  void _signIn() => showModalBottomSheet<void>(context: context, showDragHandle: true, builder: (c) => SafeArea(child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(_l('تسجيل الدخول', 'Sign in'), style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w900)),
          const SizedBox(height: 12),
          _choice(c, Icons.person_rounded, _l('أنا موكل', "I'm a client"), _l('تابع قضاياك وجلساتك ومواعيدك', 'Follow your cases, hearings and sessions'), widget.onClient),
          const SizedBox(height: 10),
          _choice(c, Icons.admin_panel_settings_rounded, _l('فريق المكتب', 'Office team'), _l('دخول المحامي ومساعديه للوحة التحكم', 'The lawyer and staff dashboard'), widget.onStaff),
        ]),
      )));

  Widget _choice(BuildContext c, IconData i, String t, String sub, VoidCallback go) => Material(
        color: const Color(0xFFF4F6F9),
        borderRadius: BorderRadius.circular(16),
        child: ListTile(
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
          contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
          leading: CircleAvatar(backgroundColor: _navy, child: Icon(i, color: _gold)),
          title: Text(t, style: const TextStyle(fontWeight: FontWeight.w900)),
          subtitle: Text(sub),
          trailing: const Icon(Icons.chevron_right_rounded),
          onTap: () { Navigator.pop(c); go(); },
        ),
      );

  void _book() => Navigator.of(context).push(MaterialPageRoute(builder: (_) => Scaffold(
        appBar: AppBar(title: Text(_l('احجز استشارة', 'Book a session'))),
        body: _BookTab(office: _p, cases: const [], guest: true, onBooked: () { Navigator.of(context).pop(); _loadMine(); }),
      )));

  Future<void> _cancel(Map<String, dynamic> b) async {
    final yes = await showDialog<bool>(context: context, builder: (c) => AlertDialog(title: Text(_l('إلغاء الحجز؟', 'Cancel this booking?')), content: Text(_when('${b['startsAt']}')),
        actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: Text(_l('رجوع', 'Back'))), FilledButton(onPressed: () => Navigator.pop(c, true), child: Text(_l('إلغاء الحجز', 'Cancel it')))]));
    if (yes != true || !mounted) return;
    if (await run(context, () async { await ClientAuth.api.post('lawyer/public/bookings/cancel', {'code': b['code'], 'phone': b['phone']}); })) await _loadMine();
  }

  @override
  Widget build(BuildContext context) {
    final p = _p;
    if (p == null) {
      return Scaffold(body: Center(child: _error == null ? const CircularProgressIndicator() : Column(mainAxisSize: MainAxisSize.min, children: [
        const Icon(Icons.cloud_off_rounded, size: 48, color: Color(0xFF9AA9BA)), const SizedBox(height: 10), Text(errorText(_error!), textAlign: TextAlign.center),
        TextButton(onPressed: _load, child: Text(_l('إعادة المحاولة', 'Retry'))), TextButton(onPressed: _signIn, child: Text(_l('تسجيل الدخول', 'Sign in'))),
      ])));
    }
    final s = S.of(context);
    final name = '${p['title'] ?? ''} ${p['displayName'] ?? ''}'.trim();
    final cover = officeImage(p['coverUrl'] as String?), photo = officeImage(p['photoUrl'] as String?);
    final areas = _maps(p['practiceAreas']), stats = _maps(p['achievements']), services = _maps(p['services']), reviews = _maps(p['testimonials']), faq = _maps(p['faq']);
    final phone = '${p['phone'] ?? ''}', wa = '${p['whatsapp'] ?? ''}';
    Widget title(String t) => Padding(padding: const EdgeInsets.fromLTRB(16, 22, 16, 10), child: Row(children: [Container(width: 4, height: 20, color: _gold), const SizedBox(width: 8), Text(t, style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w900))]));
    return Scaffold(
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(padding: EdgeInsets.zero, children: [
          // ---- hero: the content sets the height; the cover and the shade fill behind it
          Stack(children: [
            Positioned.fill(child: Container(decoration: BoxDecoration(color: _navy, image: cover.isEmpty ? null : DecorationImage(image: NetworkImage(cover), fit: BoxFit.cover, opacity: .35)))),
            Positioned.fill(child: Container(decoration: const BoxDecoration(gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [Color(0x660B1D3A), _navy])))),
            SafeArea(bottom: false, child: Padding(
              padding: const EdgeInsets.fromLTRB(12, 6, 12, 18),
              child: Column(children: [
                Row(children: [
                  const LanguageChip(onDark: true),
                  const Spacer(),
                  FilledButton.icon(onPressed: _signIn, style: FilledButton.styleFrom(backgroundColor: Colors.white.withValues(alpha: .16), foregroundColor: Colors.white, minimumSize: const Size(0, 40), padding: const EdgeInsets.symmetric(horizontal: 14)),
                      icon: const Icon(Icons.login_rounded, size: 18), label: Text(_l('دخول', 'Sign in'), style: const TextStyle(fontWeight: FontWeight.w800))),
                ]),
                const SizedBox(height: 10),
                Container(
                  padding: const EdgeInsets.all(4),
                  decoration: const BoxDecoration(color: _gold, shape: BoxShape.circle),
                  child: CircleAvatar(radius: 58, backgroundColor: Colors.white, backgroundImage: photo.isEmpty ? null : NetworkImage(photo), child: photo.isEmpty ? const BrandLogo(size: 110) : null),
                ),
                const SizedBox(height: 12),
                Text(name, textAlign: TextAlign.center, style: const TextStyle(color: Colors.white, fontSize: 26, fontWeight: FontWeight.w900)),
                if ('${p['barLevel'] ?? ''}'.isNotEmpty) Container(margin: const EdgeInsets.only(top: 6), padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4), decoration: BoxDecoration(color: _gold.withValues(alpha: .2), borderRadius: BorderRadius.circular(20)),
                    child: Text('${p['barLevel']}', textAlign: TextAlign.center, style: const TextStyle(color: _gold, fontWeight: FontWeight.w800, fontSize: 12.5))),
                if ('${p['headline'] ?? ''}'.isNotEmpty) Padding(padding: const EdgeInsets.fromLTRB(16, 10, 16, 0), child: Text('${p['headline']}', textAlign: TextAlign.center, style: TextStyle(color: Colors.white.withValues(alpha: .85), height: 1.4))),
              ]),
            )),
          ]),
          // ---- actions
          Container(
            color: _navy,
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 20),
            child: Column(children: [
              if (p['bookingEnabled'] != false) FilledButton.icon(onPressed: _book, style: FilledButton.styleFrom(backgroundColor: _gold, foregroundColor: _navy, minimumSize: const Size.fromHeight(54)),
                  icon: const Icon(Icons.event_available_rounded), label: Text(_l('احجز استشارة الآن', 'Book a session now'), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16))),
              const SizedBox(height: 10),
              Row(children: [
                if (phone.isNotEmpty) Expanded(child: OutlinedButton.icon(onPressed: () => launch('tel:$phone'), style: OutlinedButton.styleFrom(foregroundColor: Colors.white, side: const BorderSide(color: Colors.white38), minimumSize: const Size.fromHeight(46)), icon: const Icon(Icons.call_rounded), label: Text(_l('اتصال', 'Call')))),
                if (phone.isNotEmpty && wa.isNotEmpty) const SizedBox(width: 10),
                if (wa.isNotEmpty) Expanded(child: OutlinedButton.icon(onPressed: () => launch('https://wa.me/${wa.replaceAll(RegExp(r'[^0-9]'), '')}'), style: OutlinedButton.styleFrom(foregroundColor: Colors.white, side: const BorderSide(color: Colors.white38), minimumSize: const Size.fromHeight(46)), icon: const Icon(Icons.chat_rounded), label: const Text('WhatsApp'))),
              ]),
            ]),
          ),
          // ---- numbers
          if (stats.isNotEmpty) Padding(padding: const EdgeInsets.fromLTRB(16, 16, 16, 0), child: Row(children: [
            for (final a in stats.take(3)) Expanded(child: Card(child: Padding(padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 6), child: Column(children: [
              Text('${a['value']}', style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w900, color: _navy)),
              const SizedBox(height: 2),
              Text('${a['label']}', textAlign: TextAlign.center, maxLines: 2, style: const TextStyle(fontSize: 11.5, color: Color(0xFF6B7C8D))),
            ])))),
          ])),
          // ---- my requests (guests)
          if (_mine.isNotEmpty) ...[
            title(_l('حجوزاتي', 'My bookings')),
            for (final b in _mine) Padding(padding: const EdgeInsets.symmetric(horizontal: 16), child: Card(child: ListTile(
              leading: const Icon(Icons.event_note_rounded, color: _navy),
              title: Text('${b['serviceName'] ?? _l('استشارة', 'Session')} — ${_when('${b['startsAt']}')}', style: const TextStyle(fontWeight: FontWeight.w800)),
              subtitle: Text(['${_l('الكود', 'Code')}: ${b['code']}', if ('${b['decisionNote'] ?? ''}'.isNotEmpty) '${b['decisionNote']}'].join('\n')),
              trailing: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.end, children: [
                legalPill(b['status']),
                if (b['status'] == 'PENDING' || b['status'] == 'APPROVED') InkWell(onTap: () => _cancel(b), child: Padding(padding: const EdgeInsets.only(top: 4), child: Text(_l('إلغاء', 'Cancel'), style: const TextStyle(color: Color(0xFFD14343), fontSize: 12, fontWeight: FontWeight.w700)))),
              ]),
            ))),
          ],
          // ---- about
          if ('${p['bio'] ?? ''}'.isNotEmpty) ...[
            title(_l('من نحن', 'About')),
            Padding(padding: const EdgeInsets.symmetric(horizontal: 16), child: Card(child: Padding(padding: const EdgeInsets.all(16), child: Text('${p['bio']}', style: const TextStyle(height: 1.7))))),
          ],
          // ---- practice areas
          if (areas.isNotEmpty) ...[
            title(_l('مجالات العمل', 'Practice areas')),
            Padding(padding: const EdgeInsets.symmetric(horizontal: 12), child: Wrap(children: [
              for (final a in areas) FractionallySizedBox(widthFactor: .5, child: Padding(padding: const EdgeInsets.all(4), child: Card(margin: EdgeInsets.zero, child: Padding(padding: const EdgeInsets.all(12), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('${a['icon'] ?? '⚖️'}', style: const TextStyle(fontSize: 26)),
                const SizedBox(height: 6),
                Text('${a['title']}', style: const TextStyle(fontWeight: FontWeight.w900)),
                if ('${a['description'] ?? ''}'.isNotEmpty) Text('${a['description']}', maxLines: 3, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: Color(0xFF6B7C8D))),
              ]))))),
            ])),
          ],
          // ---- services
          if (services.isNotEmpty && p['bookingEnabled'] != false) ...[
            title(_l('الخدمات والأتعاب', 'Services and fees')),
            for (final sv in services) Padding(padding: const EdgeInsets.symmetric(horizontal: 16), child: Card(child: ListTile(
              title: Text('${sv['name']}', style: const TextStyle(fontWeight: FontWeight.w800)),
              subtitle: Text(dotted(['${sv['durationMinutes']} ${_l('دقيقة', 'min')}', if (((sv['priceMinor'] as num?) ?? 0) > 0) s.money(sv['priceMinor'] as num, 'EGP')])),
              trailing: FilledButton(onPressed: _book, style: FilledButton.styleFrom(backgroundColor: _navy, minimumSize: const Size(0, 40), padding: const EdgeInsets.symmetric(horizontal: 16)), child: Text(_l('احجز', 'Book'))),
            ))),
          ],
          // ---- testimonials
          if (reviews.isNotEmpty) ...[
            title(_l('آراء الموكلين', 'What clients say')),
            SizedBox(height: 170, child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 12), children: [
              for (final r in reviews) SizedBox(width: 280, child: Card(child: Padding(padding: const EdgeInsets.all(14), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('★' * (((r['rating'] as num?) ?? 5).toInt()), style: const TextStyle(color: _gold)),
                const SizedBox(height: 6),
                Expanded(child: Text('«${r['text']}»', maxLines: 4, overflow: TextOverflow.ellipsis, style: const TextStyle(height: 1.5))),
                Text('— ${r['name']}', style: const TextStyle(fontWeight: FontWeight.w800)),
              ])))),
            ])),
          ],
          // ---- faq
          if (faq.isNotEmpty) ...[
            title(_l('أسئلة شائعة', 'FAQ')),
            Padding(padding: const EdgeInsets.symmetric(horizontal: 16), child: Card(child: Column(children: [
              for (final q in faq) ExpansionTile(title: Text('${q['q']}', style: const TextStyle(fontWeight: FontWeight.w800)), childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 14), children: [Text('${q['a']}', style: const TextStyle(height: 1.6))]),
            ]))),
          ],
          // ---- contact
          title(_l('التواصل والمكتب', 'Contact & office')),
          Padding(padding: const EdgeInsets.symmetric(horizontal: 16), child: Card(child: Column(children: [
            if ('${p['officeAddress'] ?? ''}${p['officeCity'] ?? ''}'.isNotEmpty) ListTile(leading: const Icon(Icons.place_rounded, color: _navy), title: Text(dotted([p['officeAddress'], p['officeCity']])),
                trailing: '${p['mapUrl'] ?? ''}'.isEmpty ? null : const Icon(Icons.map_rounded), onTap: '${p['mapUrl'] ?? ''}'.isEmpty ? null : () => launch('${p['mapUrl']}')),
            if (phone.isNotEmpty) ListTile(leading: const Icon(Icons.call_rounded, color: _navy), title: Text(phone, textDirection: TextDirection.ltr, textAlign: TextAlign.start), onTap: () => launch('tel:$phone')),
            if ('${p['email'] ?? ''}'.isNotEmpty) ListTile(leading: const Icon(Icons.mail_rounded, color: _navy), title: Text('${p['email']}'), onTap: () => launch('mailto:${p['email']}')),
            ListTile(leading: const Icon(Icons.public_rounded, color: _navy), title: Text(Uri.parse(ClientAuth.base).host), onTap: () => launch(ClientAuth.base)),
          ]))),
          Padding(padding: const EdgeInsets.fromLTRB(16, 18, 16, 28), child: OutlinedButton.icon(onPressed: _signIn, style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(50)),
              icon: const Icon(Icons.login_rounded), label: Text(_l('دخول الموكلين وفريق المكتب', 'Sign in: clients and office team')))),
        ]),
      ),
    );
  }
}


/// The chat between the client and the office: everything, or about one case. Refreshes every 20 seconds.
class ClientThread extends StatefulWidget {
  const ClientThread({super.key, this.caseId});
  final String? caseId;
  @override
  State<ClientThread> createState() => _ClientThreadState();
}

class _ClientThreadState extends State<ClientThread> {
  List<Map<String, dynamic>>? _items;
  final _text = TextEditingController();
  final _scroll = ScrollController();
  bool _sending = false;
  Timer? _timer;

  @override
  void initState() { super.initState(); _load(); _timer = Timer.periodic(const Duration(seconds: 20), (_) => _load()); }

  @override
  void dispose() { _timer?.cancel(); _text.dispose(); _scroll.dispose(); super.dispose(); }

  Future<void> _load() async {
    try {
      final all = _maps(await ClientAuth.api.get('lawyer/portal/messages'));
      final list = all.where((m) => widget.caseId == null || '${m['caseId']}' == widget.caseId).toList();
      final grew = list.length != (_items?.length ?? -1);
      if (mounted) setState(() => _items = list);
      if (grew) WidgetsBinding.instance.addPostFrameCallback((_) { if (_scroll.hasClients) _scroll.jumpTo(_scroll.position.maxScrollExtent); });
    } catch (_) { if (mounted && _items == null) setState(() => _items = const []); }
  }

  Future<void> _send() async {
    final b = _text.text.trim();
    if (b.isEmpty) return;
    setState(() => _sending = true);
    try {
      await ClientAuth.api.post('lawyer/portal/messages', {'caseId': widget.caseId, 'body': b});
      _text.clear();
      await _load();
    } catch (e) {
      if (mounted) toast(context, errorText(e), isError: true);
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final items = _items;
    return Column(children: [
      Expanded(child: items == null ? const Center(child: CircularProgressIndicator()) : items.isEmpty ? Center(child: Padding(padding: const EdgeInsets.all(20), child: Text(_l('لا توجد رسائل بعد. اكتب سؤالك للمكتب هنا.', 'No messages yet. Write your question to the office here.'), textAlign: TextAlign.center, style: const TextStyle(color: Color(0xFF6B7C8D))))) : ListView(controller: _scroll, padding: const EdgeInsets.all(12), children: [
        for (final m in items) Align(
          alignment: m['sender'] == 'CLIENT' ? AlignmentDirectional.centerEnd : AlignmentDirectional.centerStart,
          child: Container(
            margin: const EdgeInsets.only(bottom: 8),
            constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * .78),
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            decoration: BoxDecoration(color: m['sender'] == 'CLIENT' ? Colors.white : _navy, borderRadius: BorderRadius.circular(16), border: Border.all(color: const Color(0xFFE2E8F0))),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              if (widget.caseId == null && m['caseTitle'] != null) Text('${m['caseTitle']}', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: m['sender'] == 'CLIENT' ? const Color(0xFF8A6A3A) : _gold)),
              Text('${m['body']}', style: TextStyle(color: m['sender'] == 'CLIENT' ? _navy : Colors.white)),
              Text('${m['sender'] == 'OFFICE' ? '${_l('المكتب', 'Office')} · ' : ''}${fmtDate('${m['createdAt']}')}', style: TextStyle(fontSize: 10.5, color: m['sender'] == 'CLIENT' ? const Color(0xFF8A9AAB) : Colors.white60)),
            ]),
          ),
        ),
      ])),
      SafeArea(top: false, child: Padding(padding: const EdgeInsets.fromLTRB(10, 4, 10, 8), child: Row(children: [
        Expanded(child: TextField(controller: _text, minLines: 1, maxLines: 4, maxLength: 2000, decoration: InputDecoration(hintText: _l('اكتب رسالتك للمكتب…', 'Write to the office…'), counterText: ''))),
        const SizedBox(width: 6),
        IconButton.filled(onPressed: _sending ? null : _send, icon: _sending ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.send_rounded)),
      ]))),
    ]);
  }
}
