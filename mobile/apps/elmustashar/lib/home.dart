import 'dart:async';

import 'package:flutter/foundation.dart' show defaultTargetPlatform, TargetPlatform;
import 'package:flutter/material.dart';
import 'package:platform_core/platform_core.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'billing_ui.dart';
import 'office_app.dart';
import 'common.dart';
import 'lawyer_panel.dart';
import 'notifications.dart';
import 'profile.dart';
import 'push.dart';
import 'setup.dart';
import 'shell.dart';
import 'theme/templates.dart';

/// Opens the office straight away when the account has one (or the one used last); a lawyer with several offices picks one.
class OfficePicker extends StatefulWidget {
  const OfficePicker({super.key, required this.session, required this.offices, required this.onSignOut, required this.onReload});
  final Session session;
  final List<Map<String, dynamic>> offices;
  final VoidCallback onSignOut;
  final Future<void> Function() onReload;
  @override
  State<OfficePicker> createState() => _OfficePickerState();
}

class _OfficePickerState extends State<OfficePicker> {
  Map<String, dynamic>? _open;
  bool _auto = true;

  @override
  void initState() {
    super.initState();
    () async {
      final list = widget.offices;
      Map<String, dynamic>? pick = list.length == 1 ? list.first : null;
      if (pick == null && list.length > 1) {
        try {
          final last = (await SharedPreferences.getInstance()).getString('office.last');
          pick = list.cast<Map<String, dynamic>?>().firstWhere((b) => b!['id'] == last, orElse: () => null);
        } catch (_) {}
      }
      if (mounted) setState(() { _open = pick; _auto = false; });
    }();
  }

  @override
  Widget build(BuildContext context) {
    if (_auto) return const Scaffold(backgroundColor: Color(0xFF14213D));
    if (_open != null) {
      final b = _open!;
      return OfficeHome(key: ValueKey(b['id']), office: b, session: widget.session, canSwitch: widget.offices.length > 1, onSwitch: () => setState(() => _open = null), onSignOut: widget.onSignOut);
    }
    final ar = AppLocale.isAr;
    return Scaffold(
      appBar: AppBar(title: Text(ar ? 'اختر المكتب' : 'Choose the office'), actions: [IconButton(tooltip: AppLocale.isAr ? 'تسجيل الخروج' : 'Sign out', onPressed: widget.onSignOut, icon: const Icon(Icons.logout_rounded))]),
      body: RefreshIndicator(onRefresh: widget.onReload, child: ListView(padding: const EdgeInsets.all(16), children: [
        for (final b in widget.offices) Card(child: ListTile(
          leading: const Icon(Icons.gavel_rounded, color: Color(0xFFB08D57)),
          title: Text('${b['name']}', style: const TextStyle(fontWeight: FontWeight.w800)),
          subtitle: Text('${b['host']}', textDirection: TextDirection.ltr, textAlign: TextAlign.start),
          onTap: () async { try { await (await SharedPreferences.getInstance()).setString('office.last', b['id'] as String); } catch (_) {} setState(() => _open = b); },
        )),
      ])),
    );
  }
}

/// One law office open on its own address with the account's session.
class OfficeHome extends StatefulWidget {
  const OfficeHome({super.key, required this.office, required this.session, required this.canSwitch, required this.onSwitch, required this.onSignOut});
  final Map<String, dynamic> office;
  final Session session;
  final bool canSwitch;
  final VoidCallback onSwitch, onSignOut;
  @override
  State<OfficeHome> createState() => _OfficeHomeState();
}

/// The office lands on «أهم إعدادات الموقع» once per app launch until every step is done.
bool _setupShown = false;

class _OfficeHomeState extends State<OfficeHome> with WidgetsBindingObserver {
  Map<String, dynamic>? _setup;
  // a local test build (INSECURE_HTTP) talks plain http to the office; real builds always use the https address the server gives
  late final ApiClient _api = ApiClient(baseUrl: const bool.fromEnvironment('INSECURE_HTTP') ? (widget.office['baseUrl'] as String).replaceFirst('https://', 'http://') : widget.office['baseUrl'] as String, session: widget.session, maxAttempts: 5);
  late Future<Map<String, dynamic>> _me = _loadMe();
  Timer? _unreadTimer, _billingTimer;
  Ctx? _ctx;
  final ValueNotifier<int> _unread = ValueNotifier(0);
  late bool _disabled = !OfficeApp.free && widget.office['status'] == 'SUSPENDED';   // unpaid subscription: only the pay screen is available
  late final AppTemplate _tpl = templateFor('LAWYER');

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    WidgetsBinding.instance.addPostFrameCallback((_) { activeTemplate.value = _tpl; });
    _unreadTimer = Timer.periodic(const Duration(seconds: 15), (_) { _pollUnread(); });
    _pollUnread();
    ApiClient.tenantDisabled.addListener(_onDisabled);
    if (!OfficeApp.free) {
      _billingTimer = Timer.periodic(const Duration(minutes: 5), (_) { _pollBilling(); });
      _pollBilling();
    }
    PushService.ensure((token) async { await _api.post('me/devices', {'token': token, 'platform': defaultTargetPlatform == TargetPlatform.iOS ? 'ios' : 'android'}); });
    pushOpened.addListener(_openFromPush);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    WidgetsBinding.instance.addPostFrameCallback((_) { activeTemplate.value = null; });
    _unreadTimer?.cancel();
    _billingTimer?.cancel();
    ApiClient.tenantDisabled.removeListener(_onDisabled);
    BillingHub.clear();
    pushOpened.removeListener(_openFromPush);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) { if (state == AppLifecycleState.resumed) { _pollUnread(); _pollBilling(); } }

  void _onDisabled() { if (mounted && !_disabled && !OfficeApp.free) setState(() => _disabled = true); }

  Future<void> _pollBilling() async {
    if (OfficeApp.free) return;
    final state = await BillingHub.refresh(_api, canPay: _ctx?.can('billing.manage') ?? true);
    if (state == null || !mounted) return;
    final off = state == 'DISABLED';
    if (off != _disabled) setState(() => _disabled = off);
  }

  /// A tapped push opens the booking, case or schedule it is about.
  void _openFromPush() {
    final d = pushOpened.value, c = _ctx;
    if (d == null || c == null) return;
    pushOpened.value = null;
    openLegalPush(context, c, d);
  }

  /// Steps of «أهم إعدادات الموقع» left (owner only). Yellow bar with the number while steps remain, green once everything is done.
  Future<void> _loadSetup() async {
    final c = _ctx;
    if (c == null || !c.can('settings.manage')) return;
    final r = await loadOnboarding(c);
    if (!mounted || r == null) return;
    setState(() => _setup = r);
    if (!_setupShown && !progressOf(r).complete) {
      _setupShown = true;
      await WidgetsBinding.instance.endOfFrame;
      if (mounted) _openSetup();
    }
  }

  Future<void> _openSetup() async {
    final c = _ctx;
    if (c == null) return;
    await Navigator.of(context).push(MaterialPageRoute(builder: (_) => Scaffold(appBar: AppBar(title: Text(AppLocale.isAr ? 'أهم إعدادات الموقع' : 'Key site settings')), body: SetupScreen(ctx: c, onChanged: _loadSetup))));
    unawaited(_loadSetup());
  }

  Future<void> _pollUnread() async {
    try {
      final r = await _api.get('notifications/unread-count') as Map;
      if (mounted) _unread.value = (r['count'] as num?)?.toInt() ?? 0;
    } catch (_) {}
  }

  /// The permissions come from the phone's copy at once (the fresh answer replaces it for the next open), so the app opens even without internet.
  Future<Map<String, dynamic>> _loadMe() async {
    final key = 'me.${widget.office['id']}';
    final cached = await ListCache.read<Map<String, dynamic>>(key);
    Future<Map<String, dynamic>> fresh() async {
      final r = await AuthRepository(_api).me();
      await ListCache.write(key, r);
      return r;
    }
    if (cached != null && cached.containsKey('screens')) {
      unawaited(fresh().then((_) {}, onError: (_) {}));
      return cached;
    }
    return fresh();
  }

  @override
  Widget build(BuildContext context) {
    final ar = AppLocale.isAr;
    final b = widget.office;
    return Theme(
      data: themeOfTemplate(_tpl),
      child: Scaffold(
        appBar: AppBar(
          centerTitle: false,
          titleSpacing: 16,
          title: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
            Text(ar ? 'مكتبك' : 'Your office', style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800, color: Color(0xFF7A5E31))),
            Text('${b['name']}', overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 20, height: 1.15)),
          ]),
          actions: [
            ValueListenableBuilder<int>(
              valueListenable: _unread,
              builder: (context, n, _) => IconButton(
                style: IconButton.styleFrom(backgroundColor: Colors.white, foregroundColor: const Color(0xFF14213D), shape: const CircleBorder(side: BorderSide(color: Color(0xFFDCE6F3))), fixedSize: const Size(44, 44)), tooltip: ar ? 'الإشعارات' : 'Notifications',
                icon: Badge(isLabelVisible: n > 0, label: Text(n > 99 ? '99+' : '$n'), child: const Icon(Icons.notifications_none_rounded)),
                onPressed: () async {
                  final c = _ctx;
                  if (c == null) return;
                  await Navigator.of(context).push(MaterialPageRoute(builder: (_) => Scaffold(appBar: AppBar(title: Text(ar ? 'الإشعارات' : 'Notifications')), body: NotificationsScreen(ctx: c))));
                  unawaited(_pollUnread());
                },
              ),
            ),
            Padding(padding: const EdgeInsetsDirectional.only(start: 6, end: 12), child: IconButton(
              style: IconButton.styleFrom(backgroundColor: Colors.white, foregroundColor: const Color(0xFF14213D), shape: const CircleBorder(side: BorderSide(color: Color(0xFFDCE6F3))), fixedSize: const Size(44, 44)), tooltip: ar ? 'الحساب' : 'Account',
              icon: const Icon(Icons.person_rounded),
              onPressed: () {
                final c = _ctx;
                if (c == null) return;
                Navigator.of(context).push(MaterialPageRoute(builder: (_) => LawyerProfilePage(ctx: c, officeName: '${b['name']}', canSwitch: widget.canSwitch, onSwitch: () { Navigator.of(context).pop(); widget.onSwitch(); }, onSignOut: () { Navigator.of(context).pop(); widget.onSignOut(); })));
              },
            )),
          ],
        ),
        body: FutureBuilder<Map<String, dynamic>>(
          future: _me,
          builder: (context, snap) {
            if (snap.connectionState != ConnectionState.done) return const Padding(padding: EdgeInsets.all(16), child: Column(children: [Skeleton(height: 130), SizedBox(height: 12), Skeleton(), SizedBox(height: 12), Skeleton()]));
            if (snap.hasError) {
              return Center(child: Padding(padding: const EdgeInsets.all(24), child: Column(mainAxisSize: MainAxisSize.min, children: [
                const Icon(Icons.cloud_off_rounded, size: 46, color: Color(0xFF9AA9BA)),
                const SizedBox(height: 10),
                Text(errorText(snap.error!), textAlign: TextAlign.center),
                TextButton.icon(onPressed: () => setState(() => _me = _loadMe()), icon: const Icon(Icons.refresh_rounded), label: Text(ar ? 'إعادة المحاولة' : 'Retry')),
              ])));
            }
            final perms = (snap.data!['permissions'] as List).cast<String>();
            final screens = ((snap.data!['screens'] as Map?) ?? const {}).map((k, v) => MapEntry('$k', '$v'));
            final ctx = _ctx ??= Ctx(api: _api, currency: (b['currency'] as String?) ?? 'EGP', perms: perms, host: b['host'] as String, type: 'LAWYER', screens: screens);
            if (_disabled) {
              return ctx.can('billing.manage')
                  ? PayBody(api: _api, disabled: true)
                  : Center(child: Padding(padding: const EdgeInsets.all(28), child: Text(ar ? 'هذا المكتب متوقف. برجاء مطالبة صاحب المكتب بتجديد الاشتراك.' : 'This office is disabled. Please ask the owner to renew the subscription.', textAlign: TextAlign.center)));
            }
            if (_setup == null) WidgetsBinding.instance.addPostFrameCallback((_) { _loadSetup(); });
            final p = _setup == null ? null : progressOf(_setup);
            final hot = p != null && ctx.can('settings.manage');
            return Column(children: [
              if (hot) FadeSlideIn(dy: -10, child: Padding(
                padding: const EdgeInsets.fromLTRB(14, 10, 14, 2),
                child: Material(
                  color: Colors.transparent,
                  child: Ink(
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(18),
                      gradient: LinearGradient(colors: p.complete ? const [Color(0xFF0E9F6E), Color(0xFF34D399)] : const [Color(0xFF14213D), Color(0xFF2C4170)]),
                      boxShadow: [BoxShadow(color: (p.complete ? const Color(0xFF10B981) : const Color(0xFF14213D)).withValues(alpha: 0.28), blurRadius: 16, offset: const Offset(0, 6))],
                    ),
                    child: InkWell(borderRadius: BorderRadius.circular(18), onTap: _openSetup, child: Padding(padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6), child: Row(children: [
                      Container(width: 30, height: 30, decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.16), shape: BoxShape.circle), child: Icon(p.complete ? Icons.check_rounded : Icons.auto_awesome_rounded, size: 19, color: p.complete ? Colors.white : const Color(0xFFFBF8F1))),
                      const SizedBox(width: 10),
                      Expanded(child: Text(ar ? 'أهم إعدادات الموقع' : 'Key site settings', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 15, color: p.complete ? Colors.white : const Color(0xFFFBF8F1)))),
                      if (!p.complete) Container(padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 4), decoration: BoxDecoration(color: const Color(0xFFB08D57), borderRadius: BorderRadius.circular(20)), child: Text(ar ? 'باقي ${p.left}' : '${p.left} left', style: const TextStyle(color: Color(0xFF14213D), fontWeight: FontWeight.w900, fontSize: 12))),
                      const SizedBox(width: 4),
                      Icon(ar ? Icons.chevron_left_rounded : Icons.chevron_right_rounded, color: p.complete ? Colors.white : const Color(0xFFFBF8F1)),
                    ]))),
                  ),
                ),
              )),
              Expanded(child: PanelShell(ctx: ctx, setupLeft: p?.left ?? 0, setupDone: p?.complete ?? false, onSetupChanged: _loadSetup,
                profile: () => LawyerProfilePage(ctx: ctx, officeName: '${b['name']}', canSwitch: widget.canSwitch, onSwitch: () { Navigator.of(context).pop(); widget.onSwitch(); }, onSignOut: () { Navigator.of(context).pop(); widget.onSignOut(); }, embedded: true))),
            ]);
          },
        ),
      ),
    );
  }
}

