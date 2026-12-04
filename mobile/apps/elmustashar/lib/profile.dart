import 'package:flutter/material.dart';
import 'package:platform_core/platform_core.dart';

import 'common.dart';

bool get _ar => AppLocale.isAr;
String _l(String ar, String en) => _ar ? ar : en;

/// «ملفي الشخصي»: the account (name and login number), change password (current password), a forgotten password reset with a code on WhatsApp, language, switch office, sign out and account deletion.
class LawyerProfilePage extends StatefulWidget {
  const LawyerProfilePage({super.key, required this.ctx, required this.officeName, required this.canSwitch, required this.onSwitch, required this.onSignOut, this.embedded = false});
  final Ctx ctx;
  final String officeName;
  final bool canSwitch;
  final VoidCallback onSwitch, onSignOut;
  /// Shown inside the menu's own page (which already has the app bar).
  final bool embedded;
  @override
  State<LawyerProfilePage> createState() => _LawyerProfilePageState();
}

class _LawyerProfilePageState extends State<LawyerProfilePage> {
  Map<String, dynamic>? _me;

  @override
  void initState() {
    super.initState();
    AuthRepository(widget.ctx.api).me().then((m) { if (mounted) setState(() => _me = m); }, onError: (_) {});
  }

  String get _name {
    final m = _me;
    if (m == null) return widget.officeName;
    return '${m['firstName'] ?? ''} ${m['lastName'] ?? ''}'.trim();
  }

  @override
  Widget build(BuildContext context) {
    final m = _me;
    Widget tile(IconData i, String t, {String? sub, Widget? trailing, VoidCallback? onTap, Color? color}) => Card(child: ListTile(leading: Icon(i, color: color), title: Text(t, style: const TextStyle(fontWeight: FontWeight.w800)), subtitle: sub == null ? null : Text(sub, textDirection: TextDirection.ltr, textAlign: TextAlign.start), trailing: trailing, onTap: onTap));
    final list = ListView(padding: const EdgeInsets.all(16), children: [
        tile(Icons.person_rounded, _name, sub: widget.officeName),
        tile(Icons.phone_rounded, _l('رقم الدخول (واتساب)', 'Login number (WhatsApp)'), sub: localPhone(m?['phone'] ?? '')),
        if ('${m?['email'] ?? ''}'.isNotEmpty) tile(Icons.email_rounded, _l('البريد الإلكتروني', 'Email'), sub: '${m!['email']}'),
        tile(Icons.lock_reset_rounded, _l('تغيير كلمة المرور', 'Change password'), trailing: const Icon(Icons.chevron_right_rounded), onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => _ChangePassword(api: widget.ctx.api)))),
        tile(Icons.chat_rounded, _l('نسيت كلمة المرور؟ كود على واتساب', 'Forgot it? A code on WhatsApp'), color: const Color(0xFF1E9E5A), trailing: const Icon(Icons.chevron_right_rounded), onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => _WhatsAppReset(api: widget.ctx.api, identifier: '${m?['phone'] ?? ''}')))),
        tile(Icons.translate_rounded, _l('اللغة', 'Language'), trailing: const LanguageChip()),
        if (widget.canSwitch) tile(Icons.swap_horiz_rounded, _l('تبديل المكتب', 'Switch office'), onTap: widget.onSwitch),
        tile(Icons.privacy_tip_rounded, _l('سياسة الخصوصية', 'Privacy policy'), trailing: const Icon(Icons.open_in_new_rounded), onTap: () => launch('https://elmustashar.net/privacy')),
        tile(Icons.delete_forever_rounded, _l('طلب حذف الحساب', 'Request account deletion'), color: const Color(0xFFB42318), trailing: const Icon(Icons.open_in_new_rounded), onTap: () => launch('https://elmustashar.net/delete-account')),
        tile(Icons.logout_rounded, _l('تسجيل الخروج', 'Sign out'), color: const Color(0xFFB42318), onTap: widget.onSignOut),
      ]);
    return widget.embedded ? list : Scaffold(appBar: AppBar(title: Text(_l('ملفي الشخصي', 'My profile'))), body: list);
  }
}

class _ChangePassword extends StatefulWidget {
  const _ChangePassword({required this.api});
  final ApiClient api;
  @override
  State<_ChangePassword> createState() => _ChangePasswordState();
}

class _ChangePasswordState extends State<_ChangePassword> {
  final _cur = TextEditingController(), _next = TextEditingController(), _again = TextEditingController();
  bool _busy = false;
  String? _error;

  Future<void> _save() async {
    if (_next.text.length < 8) { setState(() => _error = _l('8 أحرف أو أرقام على الأقل', 'At least 8 characters')); return; }
    if (_next.text != _again.text) { setState(() => _error = _l('كلمتا المرور غير متطابقتين', 'The passwords do not match')); return; }
    setState(() { _busy = true; _error = null; });
    try {
      await AuthRepository(widget.api).changePassword(_cur.text, _next.text);
      if (!mounted) return;
      toast(context, _l('تم تغيير كلمة المرور ✓', 'Password changed ✓'));
      Navigator.of(context).pop();
    } catch (e) {
      if (mounted) setState(() { _busy = false; _error = errorText(e); });
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(_l('تغيير كلمة المرور', 'Change password'))),
        body: ListView(padding: const EdgeInsets.all(20), children: [
          PasswordField(controller: _cur, label: _l('كلمة المرور الحالية', 'Current password'), textInputAction: TextInputAction.next),
          const SizedBox(height: 12),
          PasswordField(controller: _next, label: _l('كلمة المرور الجديدة', 'New password'), textInputAction: TextInputAction.next),
          const SizedBox(height: 12),
          PasswordField(controller: _again, label: _l('أعد كتابتها', 'Type it again'), textInputAction: TextInputAction.done),
          if (_error != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(_error!, style: const TextStyle(color: Color(0xFFB42318), fontWeight: FontWeight.w700))),
          const SizedBox(height: 16),
          FilledButton(onPressed: _busy ? null : _save, style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)), child: _busy ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : Text(_l('حفظ', 'Save'))),
        ]),
      );
}

/// A forgotten password is reset with a code sent on WhatsApp to the account's number.
class _WhatsAppReset extends StatefulWidget {
  const _WhatsAppReset({required this.api, required this.identifier});
  final ApiClient api;
  final String identifier;
  @override
  State<_WhatsAppReset> createState() => _WhatsAppResetState();
}

class _WhatsAppResetState extends State<_WhatsAppReset> {
  final _code = TextEditingController(), _pw = TextEditingController();
  bool _sent = false, _busy = false;
  String? _error;

  Future<void> _go() async {
    setState(() { _busy = true; _error = null; });
    try {
      if (!_sent) {
        await widget.api.post('auth/forgot-password', {'identifier': widget.identifier});
        if (mounted) setState(() => _sent = true);
      } else {
        await widget.api.post('auth/forgot-password/reset', {'identifier': widget.identifier, 'code': _code.text.trim(), 'newPassword': _pw.text});
        if (!mounted) return;
        toast(context, _l('اتغيّرت كلمة المرور. سجّل دخول بالجديدة.', 'Your password was changed. Sign in with the new one.'));
        Navigator.of(context).pop();
      }
    } catch (e) {
      if (mounted) setState(() => _error = errorText(e));
    }
    if (mounted) setState(() => _busy = false);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(_l('كلمة مرور جديدة بكود واتساب', 'New password with a WhatsApp code'))),
        body: ListView(padding: const EdgeInsets.all(20), children: [
          Container(padding: const EdgeInsets.all(12), decoration: BoxDecoration(color: const Color(0xFFE8F8EF), borderRadius: BorderRadius.circular(14)), child: Text(_sent ? _l('اتبعت الكود على واتساب رقمك. اكتبه وكلمة المرور الجديدة.', 'The code was sent to your WhatsApp. Enter it with the new password.') : _l('هنبعتلك كود كرسالة واتساب على رقمك، تكتبه وتختار كلمة مرور جديدة.', 'We send a code as a WhatsApp message to your number; enter it and choose a new password.'), style: const TextStyle(color: Color(0xFF0B5D34), fontWeight: FontWeight.w700))),
          if (_sent) ...[
            const SizedBox(height: 14),
            TextField(controller: _code, keyboardType: TextInputType.number, textDirection: TextDirection.ltr, maxLength: 8, decoration: InputDecoration(labelText: _l('الكود', 'Code'), counterText: '')),
            const SizedBox(height: 8),
            PasswordField(controller: _pw, label: _l('كلمة مرور جديدة (8 أحرف على الأقل)', 'New password (8+ characters)'), textInputAction: TextInputAction.done),
          ],
          if (_error != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(_error!, style: const TextStyle(color: Color(0xFFB42318), fontWeight: FontWeight.w700))),
          const SizedBox(height: 16),
          FilledButton(onPressed: _busy ? null : _go, style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)), child: _busy ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : Text(_sent ? _l('غيّر كلمة المرور', 'Change password') : _l('ابعت الكود', 'Send the code'))),
        ]),
      );
}
