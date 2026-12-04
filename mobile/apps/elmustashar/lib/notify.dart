import 'package:flutter/material.dart';
import 'package:platform_core/platform_core.dart';

import 'common.dart';

bool get _ar => AppLocale.isAr;

/// True when the office's own WhatsApp is linked (the server refuses client messages otherwise). Unknown (no access to settings) counts as linked.
Future<bool> officeLinked(Ctx ctx) async {
  try {
    final r = await ctx.api.get('lawyer/whatsapp') as Map;
    return r['status'] == 'CONNECTED';
  } catch (_) {
    return true;
  }
}

/// «أبلغ العميل على واتساب»: on by default and highlighted, greyed out when the office WhatsApp is not linked.
class NotifyClientBox extends StatelessWidget {
  const NotifyClientBox({super.key, required this.value, required this.onChanged, this.linked = true, this.label, this.hint, this.amber = false});
  final bool value, linked, amber;
  final ValueChanged<bool> onChanged;
  final String? label, hint;
  @override
  Widget build(BuildContext context) {
    final on = value && linked;
    final tone = amber ? const Color(0xFFD98200) : const Color(0xFF1E9E5A);
    return Container(
      margin: const EdgeInsets.symmetric(vertical: 6),
      decoration: BoxDecoration(color: on ? tone.withValues(alpha: .1) : const Color(0x0A000000), borderRadius: BorderRadius.circular(14), border: Border.all(color: on ? tone : const Color(0x22000000), width: on ? 1.6 : 1)),
      child: CheckboxListTile(
        value: on,
        onChanged: linked ? (v) => onChanged(v ?? false) : null,
        controlAffinity: ListTileControlAffinity.leading,
        activeColor: tone,
        title: Text(label ?? (_ar ? 'أبلغ العميل على واتساب' : 'Tell the client on WhatsApp'), style: TextStyle(fontWeight: FontWeight.w800, color: on ? tone : null)),
        subtitle: !linked ? Text(_ar ? 'اربط واتساب المكتب أولًا من إعدادات وربط الواتساب.' : 'Link the office WhatsApp first (WhatsApp settings).') : hint == null ? null : Text(hint!),
        secondary: Icon(Icons.chat_rounded, color: on ? tone : Colors.grey),
      ),
    );
  }
}

/// Sends one line to the clients of a case from the office number. Never throws: a failed message must not undo the saved change. Returns true when it went out.
Future<bool> tellCaseClients(Ctx ctx, String caseId, String message) async {
  try {
    await ctx.api.post('lawyer/cases/$caseId/notify-client', {'message': message});
    return true;
  } catch (_) {
    return false;
  }
}

String whenText(DateTime d) {
  const days = ['الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت', 'الأحد'];
  const en = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  final hm = '${d.hour.toString().padLeft(2, '0')}:${d.minute.toString().padLeft(2, '0')}';
  return '${_ar ? days[d.weekday - 1] : en[d.weekday - 1]} ${d.day}/${d.month} $hm';
}
