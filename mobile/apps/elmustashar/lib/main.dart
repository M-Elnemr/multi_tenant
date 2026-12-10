import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:platform_core/platform_core.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'auth_screens.dart';
import 'billing_ui.dart';
import 'common.dart';
import 'home.dart';
import 'office_app.dart';
import 'push.dart';
import 'theme/templates.dart';

/// The lawyers' address: sign-in and sign-up happen here, and each office then opens on its own address (`me/businesses`).
const kRootDomain = String.fromEnvironment('ROOT_DOMAIN', defaultValue: 'elmustashar.net');

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await AppLocale.load();
  runApp(const ElmustasharApp());
}

class ElmustasharApp extends StatelessWidget {
  const ElmustasharApp({super.key});
  @override
  Widget build(BuildContext context) => ValueListenableBuilder<Locale>(
        valueListenable: AppLocale.notifier,
        builder: (context, locale, _) => MaterialApp(
          title: 'المستشار',
          debugShowCheckedModeBanner: false,
          navigatorKey: navigatorKey,
          theme: themeOfTemplate(templateFor('LAWYER')),
          locale: locale,
          localizationsDelegates: const [GlobalMaterialLocalizations.delegate, GlobalWidgetsLocalizations.delegate, GlobalCupertinoLocalizations.delegate],
          supportedLocales: const [Locale('ar'), Locale('en')],
          builder: (context, child) => BillingBarHost(child: child),
          home: const Root(),
        ),
      );
}

/// Signed out → sign-in / sign-up. Signed in → the law office of this account (a lawyer with several offices picks one). A shop or clinic account is refused: this app is for lawyers.
class Root extends StatefulWidget {
  const Root({super.key});
  @override
  State<Root> createState() => _RootState();
}

class _RootState extends State<Root> {
  static final _base = platformBase(rootDomain: kRootDomain);
  final _session = Session('business', refreshBase: _base);
  late final _api = ApiClient(baseUrl: _base, session: _session);
  bool _checked = false;
  List<Map<String, dynamic>>? _offices;
  bool _notLawyer = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    List<Map<String, dynamic>>? list;
    String? error;
    var notLawyer = false;
    if (await _session.loggedIn) {
      final cached = await ListCache.read<List<dynamic>>('lawyer.offices');
      if (cached != null && mounted) setState(() { _offices = cached.cast<Map<String, dynamic>>(); _checked = true; });
      try {
        final all = ((await _api.get('me/businesses')) as List).cast<Map<String, dynamic>>();
        list = all.where((b) => b['type'] == 'LAWYER' && (!OfficeApp.on || b['slug'] == OfficeApp.slug)).toList();
        notLawyer = list.isEmpty && all.isNotEmpty;
        await ListCache.write('lawyer.offices', list);
      } on ApiException catch (e) {
        if (e.status == 401) { list = null; await ListCache.clear(); } else if (cached != null) { list = cached.cast<Map<String, dynamic>>(); } else { error = errorText(e); }
      } catch (e) {
        if (cached != null) { list = cached.cast<Map<String, dynamic>>(); } else { error = errorText(e); }
      }
    }
    if (mounted) setState(() { _offices = list; _notLawyer = notLawyer; _error = error; _checked = true; });
  }

  Future<void> _signOut() async {
    final pushToken = await PushService.token();
    if (pushToken != null) { try { await _api.delete('me/devices', {'token': pushToken}); } catch (_) {} }
    await AuthRepository(_api).logout();
    BillingHub.clear();
    try { final p = await SharedPreferences.getInstance(); await p.remove('office.last'); await p.remove('setup.opened'); } catch (_) {}
    if (mounted) setState(() { _offices = null; _notLawyer = false; });
  }

  @override
  Widget build(BuildContext context) {
    final ar = AppLocale.isAr;
    Widget body;
    if (!_checked) {
      body = const Scaffold(key: ValueKey('boot'), backgroundColor: Color(0xFF14213D), body: SizedBox.shrink());
    } else if (_offices == null && _error == null) {
      body = LawyerLogin(key: const ValueKey('login'), api: _api, onSignedIn: () { setState(() => _checked = false); _load(); });
    } else if (_error != null) {
      body = Scaffold(key: const ValueKey('err'), body: Center(child: Padding(padding: const EdgeInsets.all(24), child: Column(mainAxisSize: MainAxisSize.min, children: [
        const Icon(Icons.cloud_off_rounded, size: 52, color: Color(0xFF9AA9BA)),
        const SizedBox(height: 12),
        Text(_error!, textAlign: TextAlign.center),
        const SizedBox(height: 12),
        FilledButton(onPressed: () { setState(() { _checked = false; _error = null; }); _load(); }, child: Text(ar ? 'إعادة المحاولة' : 'Retry')),
        TextButton(onPressed: _signOut, child: Text(ar ? 'تسجيل الخروج' : 'Sign out')),
      ]))));
    } else if (_offices!.isEmpty) {
      body = Scaffold(key: const ValueKey('none'), body: Center(child: Padding(padding: const EdgeInsets.all(28), child: Column(mainAxisSize: MainAxisSize.min, children: [
        const Icon(Icons.gavel_rounded, size: 56, color: Color(0xFFB08D57)),
        const SizedBox(height: 14),
        Text(_notLawyer ? (ar ? 'هذا التطبيق للمحامين فقط' : 'This app is for lawyers only') : (ar ? 'لا يوجد مكتب على هذا الحساب' : 'No law office on this account'), textAlign: TextAlign.center, style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w900)),
        const SizedBox(height: 8),
        Text(_notLawyer ? (ar ? 'هذا الحساب لمتجر أو عيادة. سجّل الدخول بحساب مكتب محاماة، أو أنشئ مكتبًا جديدًا.' : 'This account belongs to a shop or a clinic. Sign in with a law-office account or create a new office.') : (ar ? 'أنشئ مكتبك من شاشة الدخول.' : 'Create your office from the sign-in screen.'), textAlign: TextAlign.center),
        const SizedBox(height: 18),
        FilledButton(onPressed: _signOut, child: Text(ar ? 'تسجيل الخروج' : 'Sign out')),
      ]))));
    } else {
      body = OfficePicker(key: const ValueKey('office'), session: _session, offices: _offices!, onSignOut: _signOut, onReload: _load);
    }
    return AnimatedSwitcher(duration: const Duration(milliseconds: 320), switchInCurve: Curves.easeOutCubic, child: body);
  }
}
