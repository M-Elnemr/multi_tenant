import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:platform_core/platform_core.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'office_app.dart';
import 'register.dart';

const _navy = Color(0xFF14213D);
const _brass = Color(0xFFB08D57);
const _ivory = Color(0xFFF5EFE0);

/// Sign-in for law offices: the phone number and password, a code on WhatsApp for a forgotten password, a one-time PIN for a colleague invited by the office,
/// and sign-up for a new office. Only lawyers use this app.
class LawyerLogin extends StatefulWidget {
  const LawyerLogin({super.key, required this.api, required this.onSignedIn});
  final ApiClient api;
  final VoidCallback onSignedIn;
  @override
  State<LawyerLogin> createState() => _LawyerLoginState();
}

enum _Step { login, activate, forgot, forgotCode }

class _LawyerLoginState extends State<LawyerLogin> {
  final _id = TextEditingController(), _pw = TextEditingController(), _code = TextEditingController(), _totp = TextEditingController();
  _Step _step = _Step.login;
  bool _mfa = false, _busy = false;
  String? _error, _notice;

  @override
  void initState() {
    super.initState();
    // an error disappears as soon as the person starts fixing the field
    for (final c in [_id, _pw, _code, _totp]) { c.addListener(() { if (_error != null && mounted) setState(() => _error = null); }); }
    () async {
      try {
        final v = (await SharedPreferences.getInstance()).getString('login.last.lawyer');
        if (v != null && v.isNotEmpty && _id.text.isEmpty && mounted) setState(() => _id.text = v);
      } catch (_) {}
    }();
  }

  @override
  void dispose() { _id.dispose(); _pw.dispose(); _code.dispose(); _totp.dispose(); super.dispose(); }

  void _go(_Step s) => setState(() { _step = s; _error = null; _notice = null; _mfa = false; _pw.clear(); _code.clear(); _totp.clear(); });

  Future<void> _run(Future<void> Function() fn) async {
    setState(() { _busy = true; _error = null; });
    try { await fn(); } on ApiException catch (e) {
      if (e.code == 'ACTIVATION_REQUIRED' && _step == _Step.login) { _go(_Step.activate); }
      else if (e.code == 'MFA_REQUIRED' && _step == _Step.login && !_mfa) { setState(() => _mfa = true); }
      else { setState(() => _error = errorText(e)); }
    } catch (e) { setState(() => _error = errorText(e)); }
    if (mounted) setState(() => _busy = false);
  }

  Future<void> _submit() async {
    final ar = AppLocale.isAr;
    final id = _id.text.trim();
    if (id.isEmpty) { setState(() => _error = ar ? 'اكتب رقم الهاتف' : 'Write your phone number'); return; }
    final auth = AuthRepository(widget.api);
    switch (_step) {
      case _Step.login:
        if (_pw.text.isEmpty) { setState(() => _error = ar ? 'اكتب كلمة المرور' : 'Write your password'); return; }
        await _run(() async {
          await auth.login(id, _pw.text, app: 'business', totpCode: _mfa ? _totp.text.trim() : null);
          try { await (await SharedPreferences.getInstance()).setString('login.last.lawyer', id); } catch (_) {}
          widget.onSignedIn();
        });
      case _Step.activate:
        await _run(() async { await auth.activate(id, _code.text.trim(), _pw.text); widget.onSignedIn(); });
      case _Step.forgot:
        await _run(() async {
          await widget.api.post('auth/forgot-password', {'identifier': id});
          _go(_Step.forgotCode);
          setState(() => _notice = ar ? 'بعتنا كود على واتساب رقمك. اكتبه واختر كلمة مرور جديدة.' : 'We sent a code to your WhatsApp. Enter it and choose a new password.');
        });
      case _Step.forgotCode:
        await _run(() async {
          await widget.api.post('auth/forgot-password/reset', {'identifier': id, 'code': _code.text.trim(), 'newPassword': _pw.text});
          _go(_Step.login);
          setState(() => _notice = ar ? 'اتغيّرت كلمة المرور. سجّل دخول بالجديدة.' : 'Your password was changed. Sign in with the new one.');
        });
    }
  }

  @override
  Widget build(BuildContext context) {
    final ar = AppLocale.isAr;
    final title = switch (_step) {
      _Step.login => ar ? 'تسجيل الدخول' : 'Sign in',
      _Step.activate => ar ? 'تفعيل حسابك' : 'Activate your account',
      _Step.forgot => ar ? 'نسيت كلمة المرور' : 'Forgot password',
      _Step.forgotCode => ar ? 'كلمة مرور جديدة' : 'New password',
    };
    final needPw = _step == _Step.login || _step == _Step.activate || _step == _Step.forgotCode;
    final needCode = _step == _Step.activate || _step == _Step.forgotCode;
    return Scaffold(
      backgroundColor: _navy,
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(22, 18, 22, 28),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 440),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Align(alignment: AlignmentDirectional.centerEnd, child: TextButton(onPressed: AppLocale.toggle, child: Text(ar ? 'English' : 'العربية', style: const TextStyle(color: _brass, fontWeight: FontWeight.w700)))),
                Center(child: ClipRRect(borderRadius: BorderRadius.circular(OfficeApp.on ? 60 : 26), child: AppBrand.logo != null ? Image(image: AppBrand.logo!, width: 104, height: 104, fit: BoxFit.cover) : Image.asset('assets/icon.png', width: 104, height: 104))),
                const SizedBox(height: 14),
                Text(ar ? OfficeApp.nameAr : OfficeApp.nameEn, textAlign: TextAlign.center, style: const TextStyle(color: _ivory, fontSize: 30, fontWeight: FontWeight.w900, fontFamilyFallback: ['serif'])),
                Text(ar ? OfficeApp.taglineAr : OfficeApp.taglineEn, textAlign: TextAlign.center, style: const TextStyle(color: _brass, fontSize: 13.5)),
                const SizedBox(height: 22),
                Container(
                  padding: const EdgeInsets.all(20),
                  decoration: BoxDecoration(color: _ivory, borderRadius: BorderRadius.circular(22), border: Border.all(color: _brass, width: 1.2)),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    Text(title, style: const TextStyle(color: _navy, fontSize: 20, fontWeight: FontWeight.w900)),
                    const SizedBox(height: 14),
                    if (_notice != null) Container(margin: const EdgeInsets.only(bottom: 12), padding: const EdgeInsets.all(10), decoration: BoxDecoration(color: const Color(0xFFE8F8EF), borderRadius: BorderRadius.circular(12)), child: Text(_notice!, style: const TextStyle(color: Color(0xFF0B5D34), fontWeight: FontWeight.w700))),
                    if (_step == _Step.forgot) Padding(padding: const EdgeInsets.only(bottom: 12), child: Text(ar ? 'هنبعتلك كود كرسالة واتساب على رقم حسابك.' : 'We will send a code as a WhatsApp message to your account number.', style: const TextStyle(color: Color(0xFF3B4A5E)))),
                    TextField(controller: _id, enabled: _step == _Step.login || _step == _Step.forgot, keyboardType: TextInputType.phone, textDirection: TextDirection.ltr, textInputAction: TextInputAction.next,
                        inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[0-9+٠-٩]'))],
                        decoration: InputDecoration(labelText: ar ? 'رقم الهاتف' : 'Phone number', prefixIcon: const Icon(Icons.phone_rounded))),
                    if (needCode) ...[
                      const SizedBox(height: 12),
                      TextField(controller: _code, keyboardType: TextInputType.number, textDirection: TextDirection.ltr, autofillHints: const [AutofillHints.oneTimeCode], maxLength: 8,
                          decoration: InputDecoration(labelText: _step == _Step.activate ? (ar ? 'الكود (PIN) من المكتب' : 'One-time PIN from the office') : (ar ? 'الكود الذي وصلك على واتساب' : 'The code from WhatsApp'), counterText: '', prefixIcon: const Icon(Icons.sms_rounded))),
                    ],
                    if (needPw) ...[
                      const SizedBox(height: 12),
                      PasswordField(controller: _pw, label: _step == _Step.login ? (ar ? 'كلمة المرور' : 'Password') : (ar ? 'كلمة مرور جديدة (8 أحرف على الأقل)' : 'New password (8+ characters)'), textInputAction: TextInputAction.done),
                    ],
                    if (_mfa) ...[
                      const SizedBox(height: 12),
                      TextField(controller: _totp, keyboardType: TextInputType.number, textDirection: TextDirection.ltr, decoration: InputDecoration(labelText: ar ? 'كود المصادقة' : 'Authenticator code', prefixIcon: const Icon(Icons.shield_rounded))),
                    ],
                    if (_error != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(_error!, style: const TextStyle(color: Color(0xFFB42318), fontWeight: FontWeight.w700))),
                    const SizedBox(height: 16),
                    FilledButton(
                      style: FilledButton.styleFrom(backgroundColor: _navy, foregroundColor: _ivory, minimumSize: const Size.fromHeight(52)),
                      onPressed: _busy ? null : _submit,
                      child: _busy ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : Text(switch (_step) { _Step.login => ar ? 'دخول' : 'Sign in', _Step.forgot => ar ? 'ابعت الكود' : 'Send the code', _ => ar ? 'حفظ ودخول' : 'Save' }, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
                    ),
                    if (_step == _Step.login) TextButton(onPressed: () => _go(_Step.forgot), child: Text(ar ? 'نسيت كلمة المرور؟' : 'Forgot your password?', style: const TextStyle(color: _navy, fontWeight: FontWeight.w700))),
                    if (_step != _Step.login) TextButton(onPressed: () => _go(_Step.login), child: Text(ar ? 'رجوع' : 'Back', style: const TextStyle(color: _navy))),
                  ]),
                ),
                if (_step == _Step.login && OfficeApp.loginFooter != null) ...[const SizedBox(height: 14), ...OfficeApp.loginFooter!(context)],
                if (_step == _Step.login && !OfficeApp.on) ...[
                  const SizedBox(height: 18),
                  Row(children: [const Expanded(child: Divider(color: _brass)), Padding(padding: const EdgeInsets.symmetric(horizontal: 12), child: Text(ar ? 'محامٍ جديد؟' : 'New lawyer?', style: const TextStyle(color: _brass))), const Expanded(child: Divider(color: _brass))]),
                  const SizedBox(height: 12),
                  OutlinedButton.icon(
                    style: OutlinedButton.styleFrom(foregroundColor: _ivory, side: const BorderSide(color: _brass, width: 1.4), minimumSize: const Size.fromHeight(52)),
                    onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => RegisterScreen(api: widget.api, onRegistered: () async => widget.onSignedIn()))),
                    icon: const Icon(Icons.gavel_rounded),
                    label: Text(ar ? 'أنشئ مكتبك مجانًا' : 'Create your office free', style: const TextStyle(fontWeight: FontWeight.w800)),
                  ),
                ],
              ]),
            ),
          ),
        ),
      ),
    );
  }
}
