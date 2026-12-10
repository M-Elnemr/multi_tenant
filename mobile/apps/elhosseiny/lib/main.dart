import 'package:elmanassa_business/legal_client.dart' as client;
import 'package:elmanassa_business/single_business.dart';
import 'package:elmustashar_app/billing_ui.dart' show BillingBarHost;
import 'package:elmustashar_app/common.dart' as team show navigatorKey;
import 'package:elmustashar_app/main.dart' as team show Root;
import 'package:elmustashar_app/office_app.dart';
import 'package:elmustashar_app/theme/templates.dart' as team show templateFor, themeOfTemplate;
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:platform_core/platform_core.dart';

/// The office app of المستشار أحمد الحسيني (com.elhusseiny.lawyer) on elmustashar.net:
///  • guests see the office page and book a consultation;
///  • clients sign in to follow their cases, documents, messages and sessions;
///  • the office team signs in to the same control panel as the Elmustashar app (every website feature), locked to this office.
const _slug = String.fromEnvironment('OFFICE_SLUG', defaultValue: 'elhosseiny');   // a test build can open another office
const _nameAr = 'المستشار أحمد الحسيني', _nameEn = 'Counsellor Ahmed Elhosseiny';
const _taglineAr = 'مكتبك وقضاياك وموكلوك في مكان واحد', _taglineEn = 'Your office, cases and clients in one place';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  SingleBusiness.slug = _slug;
  SingleBusiness.rootDomain = const String.fromEnvironment('ROOT_DOMAIN', defaultValue: 'elmustashar.net');
  SingleBusiness.appTitle = _nameAr;
  SingleBusiness.nameAr = _nameAr;
  SingleBusiness.nameEn = _nameEn;
  SingleBusiness.taglineAr = _taglineAr;
  SingleBusiness.taglineEn = _taglineEn;
  SingleBusiness.version = '1.1.0';
  AppBrand.logo = const AssetImage('assets/lawyer.jpg');
  AppBrand.primary = const Color(0xFF0B1D3A);   // navy
  AppBrand.accent = const Color(0xFF2E5C93);    // lighter navy for the gradients (gold stays in the icon and the website)
  OfficeApp.slug = _slug;
  OfficeApp.nameAr = _nameAr;
  OfficeApp.nameEn = _nameEn;
  OfficeApp.taglineAr = _taglineAr;
  OfficeApp.taglineEn = _taglineEn;
  await AppLocale.load();
  runApp(const OfficeAppRoot());
}

class OfficeAppRoot extends StatelessWidget {
  const OfficeAppRoot({super.key});
  @override
  Widget build(BuildContext context) => ValueListenableBuilder<Locale>(
        valueListenable: AppLocale.notifier,
        builder: (context, locale, _) => MaterialApp(
          title: _nameAr,
          debugShowCheckedModeBanner: false,
          navigatorKey: team.navigatorKey,
          theme: team.themeOfTemplate(team.templateFor('LAWYER')),
          locale: locale,
          localizationsDelegates: const [GlobalMaterialLocalizations.delegate, GlobalWidgetsLocalizations.delegate, GlobalCupertinoLocalizations.delegate],
          supportedLocales: const [Locale('ar'), Locale('en')],
          builder: (context, child) => BillingBarHost(child: child),
          home: const _Gate(),
        ),
      );
}

/// Which side of the app is showing: the office page, a client, or the team panel.
class _Gate extends StatefulWidget {
  const _Gate();
  @override
  State<_Gate> createState() => _GateState();
}

class _GateState extends State<_Gate> {
  String? _side;   // null while checking; office | clientLogin | client | team

  @override
  void initState() {
    super.initState();
    OfficeApp.loginFooter = (context) {
      final ar = AppLocale.isAr;
      const ivory = Color(0xFFF7F1E3), brass = Color(0xFFB08D57);
      return [
        OutlinedButton.icon(
          style: OutlinedButton.styleFrom(foregroundColor: ivory, side: const BorderSide(color: brass, width: 1.4), minimumSize: const Size.fromHeight(50)),
          onPressed: () => setState(() => _side = 'clientLogin'),
          icon: const Icon(Icons.person_outline_rounded),
          label: Text(ar ? 'أنا موكل: دخول الموكلين' : "I'm a client: client sign-in"),
        ),
        TextButton.icon(onPressed: () => setState(() => _side = 'office'), icon: const Icon(Icons.home_rounded, color: brass), label: Text(ar ? 'صفحة المكتب' : 'Office page', style: const TextStyle(color: ivory))),
      ];
    };
    () async {
      final teamIn = await Session('business', refreshBase: platformBase(rootDomain: SingleBusiness.rootDomain)).loggedIn;
      final clientIn = await client.ClientAuth.session.loggedIn;
      if (mounted) setState(() => _side = clientIn ? 'client' : teamIn ? 'team' : 'office');
    }();
  }

  /// The client screens keep the look they always had in this app (the office's navy), the team panel the Elmustashar look.
  Widget _clientLook(Widget child) => Theme(data: themeFor(null, seed: AppBrand.primary), child: child);

  @override
  Widget build(BuildContext context) {
    final Widget body = switch (_side) {
      null => const Scaffold(key: ValueKey('boot'), backgroundColor: Color(0xFF0B1D3A), body: SizedBox.shrink()),
      'client' => _clientLook(client.ClientHome(key: const ValueKey('client'), onSignedOut: () => setState(() => _side = 'office'))),
      'clientLogin' => _clientLook(client.ClientLoginScreen(key: const ValueKey('clientLogin'), onSignedIn: () => setState(() => _side = 'client'), onStaff: () => setState(() => _side = 'team'), onBack: () => setState(() => _side = 'office'))),
      'team' => const team.Root(key: ValueKey('team')),
      _ => _clientLook(client.OfficeLanding(key: const ValueKey('office'), onClient: () => setState(() => _side = 'clientLogin'), onStaff: () => setState(() => _side = 'team'))),
    };
    return AnimatedSwitcher(duration: const Duration(milliseconds: 320), switchInCurve: Curves.easeOutCubic, child: body);
  }
}
