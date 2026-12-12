// ignore_for_file: use_build_context_synchronously
import 'package:flutter/material.dart';
import 'package:platform_core/platform_core.dart';

import 'common.dart';
import 'retail.dart' show CodeScanPage;

/// The counter's loyalty card scanner: scan the QR on the customer's card (Apple / Google Wallet or the web card) or type their phone,
/// then add stamps, give the reward, add points for a purchase or spend points. Same rules as the website's «Scan» screen.
class LoyaltyScanScreen extends StatefulWidget {
  const LoyaltyScanScreen({super.key, required this.ctx});
  final Ctx ctx;
  @override
  State<LoyaltyScanScreen> createState() => _LoyaltyScanScreenState();
}

class _LoyaltyScanScreenState extends State<LoyaltyScanScreen> {
  final _code = TextEditingController(), _amount = TextEditingController(), _spend = TextEditingController();
  Map<String, dynamic>? _card;
  bool _busy = false;

  @override
  void dispose() { _code.dispose(); _amount.dispose(); _spend.dispose(); super.dispose(); }

  static String? _serial(String raw) => RegExp(r'[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}').firstMatch(raw)?.group(0);

  Future<void> _find(String code) async {
    setState(() => _busy = true);
    await run(context, () async {
      final r = await widget.ctx.api.get('store/loyalty/lookup?code=${Uri.encodeQueryComponent(code)}');
      setState(() { _card = Map<String, dynamic>.from(r as Map); _amount.clear(); _spend.clear(); });
    });
    if (mounted) setState(() => _busy = false);
  }

  Future<void> _act(Map<String, dynamic> body, String done) async {
    final c = _card;
    if (c == null) return;
    setState(() => _busy = true);
    if (await run(context, () async {
      final r = await widget.ctx.api.post('store/loyalty/scan', {'code': c['serial'], ...body});
      setState(() { _card = Map<String, dynamic>.from(r as Map); _amount.clear(); _spend.clear(); });
    }) && mounted) { toast(context, done); }
    if (mounted) setState(() => _busy = false);
  }

  Future<void> _scan() async {
    final ar = S.of(context).ar;
    final raw = await Navigator.of(context).push<String>(MaterialPageRoute(builder: (_) => const CodeScanPage(titleAr: 'امسح كارت العميل', titleEn: "Scan the customer's card")));
    if (raw == null || !mounted) return;
    final s = _serial(raw);
    if (s == null) { toast(context, ar ? 'ده مش كارت ولاء' : 'This is not a loyalty card', isError: true); return; }
    _code.text = s;
    await _find(s);
  }

  @override
  Widget build(BuildContext context) {
    final ar = S.of(context).ar;
    final c = _card;
    final stamps = c?['type'] == 'STAMPS';
    final reasons = {'EARN': ar ? 'شراء' : 'Purchase', 'SCAN': ar ? 'شراء' : 'Purchase', 'REDEEM': ar ? 'صرف' : 'Spent', 'REVERSE': ar ? 'مرتجع' : 'Returned', 'STAMP': ar ? 'ختم' : 'Stamp', 'REWARD': ar ? 'هدية' : 'Reward', 'WELCOME': ar ? 'هدية ترحيب' : 'Welcome gift'};
    return Scaffold(
      appBar: AppBar(title: Text(ar ? 'مسح كارت الولاء' : 'Scan a loyalty card')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        FilledButton.icon(onPressed: _busy ? null : _scan, icon: const Icon(Icons.qr_code_scanner_rounded), label: Text(ar ? 'افتح الكاميرا وامسح' : 'Open the camera and scan')),
        const SizedBox(height: 10),
        Row(children: [
          Expanded(child: TextField(controller: _code, textDirection: TextDirection.ltr, decoration: InputDecoration(isDense: true, labelText: ar ? 'كود الكارت أو رقم الموبايل' : 'Card code or phone number'), onSubmitted: (v) { if (v.trim().isNotEmpty) _find(v.trim()); })),
          IconButton(tooltip: AppLocale.isAr ? 'بحث' : 'Search', onPressed: _busy ? null : () { if (_code.text.trim().isNotEmpty) _find(_code.text.trim()); }, icon: const Icon(Icons.search_rounded)),
        ]),
        const SizedBox(height: 16),
        if (c == null) Text(ar ? 'امسح كارت علشان تضيف أختام أو نقاط.' : 'Scan a card to add stamps or points.', textAlign: TextAlign.center, style: const TextStyle(color: Color(0xFF55677A)))
        else Card(child: Padding(padding: const EdgeInsets.all(16), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            const CircleAvatar(child: Icon(Icons.person_rounded)),
            const SizedBox(width: 12),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('${(c['name'] as String?)?.isNotEmpty == true ? c['name'] : '—'}', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
              Text('${c['phone']}', textDirection: TextDirection.ltr, style: const TextStyle(color: Color(0xFF55677A))),
            ])),
            Text(stamps ? '${c['stamps']} / ${c['stampsNeeded']}' : '${c['points']} ${c['type'] == 'CASHBACK' ? c['currency'] : (ar ? 'نقطة' : 'pts')}', style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 18)),
          ]),
          const SizedBox(height: 14),
          if (stamps) ...[
            if (c['rewardReady'] == true) Container(padding: const EdgeInsets.all(10), decoration: BoxDecoration(color: const Color(0xFFE7F7EF), borderRadius: BorderRadius.circular(10)),
                child: Text(ar ? 'الكارت اكتمل: ادي العميل الهدية (${c['rewardText']}).' : 'The card is full: give the reward (${c['rewardText']}).', style: const TextStyle(color: Color(0xFF047857), fontWeight: FontWeight.w700))),
            const SizedBox(height: 10),
            Row(children: [
              Expanded(child: FilledButton.icon(style: FilledButton.styleFrom(minimumSize: const Size(0, 46)), onPressed: _busy ? null : () => _act({'action': 'STAMP', 'count': 1}, ar ? 'اتضاف الختم' : 'Stamp added'), icon: const Icon(Icons.add_rounded), label: Text(ar ? 'ختم' : 'Stamp'))),
              const SizedBox(width: 8),
              OutlinedButton(style: OutlinedButton.styleFrom(minimumSize: const Size(0, 46)), onPressed: _busy ? null : () => _act({'action': 'STAMP', 'count': 2}, ar ? 'اتضاف الختم' : 'Stamp added'), child: const Text('+2')),
            ]),
            const SizedBox(height: 8),
            OutlinedButton.icon(onPressed: _busy || c['rewardReady'] != true ? null : () => _act({'action': 'REWARD'}, ar ? 'اتسلمت الهدية' : 'Reward given'), icon: const Icon(Icons.card_giftcard_rounded), label: Text(ar ? 'تسليم الهدية' : 'Give the reward')),
          ] else ...[
            Row(children: [
              Expanded(child: TextField(controller: _amount, keyboardType: const TextInputType.numberWithOptions(decimal: true), textDirection: TextDirection.ltr, decoration: InputDecoration(isDense: true, labelText: ar ? 'قيمة الشراء (${c['currency']})' : 'Purchase amount (${c['currency']})'))),
              const SizedBox(width: 8),
              FilledButton(style: FilledButton.styleFrom(minimumSize: const Size(0, 44)), onPressed: _busy ? null : () { final a = double.tryParse(_amount.text.trim()); if (a != null && a > 0) _act({'action': 'EARN', 'amount': a}, ar ? 'اتضاف للكارت' : 'Added to the card'); }, child: Text(ar ? 'إضافة' : 'Add')),
            ]),
            const SizedBox(height: 8),
            Row(children: [
              Expanded(child: TextField(controller: _spend, keyboardType: TextInputType.number, textDirection: TextDirection.ltr, decoration: InputDecoration(isDense: true, labelText: c['type'] == 'CASHBACK' ? (ar ? 'صرف رصيد' : 'Spend balance') : (ar ? 'صرف نقاط' : 'Spend points')))),
              const SizedBox(width: 8),
              OutlinedButton(style: OutlinedButton.styleFrom(minimumSize: const Size(0, 44)), onPressed: _busy ? null : () { final p = int.tryParse(_spend.text.trim()); if (p != null && p > 0) _act({'action': 'REDEEM', 'points': p}, ar ? 'اتخصم من الكارت' : 'Taken from the card'); }, child: Text(ar ? 'صرف' : 'Spend')),
            ]),
          ],
          const SizedBox(height: 12),
          for (final h in ((c['history'] as List?) ?? const []).map((e) => Map<String, dynamic>.from(e as Map)))
            ListTile(dense: true, contentPadding: EdgeInsets.zero, title: Text(reasons[h['reason']] ?? '${h['reason']}'),
                trailing: Text('${(h['delta'] as num) > 0 ? '+' : ''}${h['delta']}', textDirection: TextDirection.ltr, style: TextStyle(fontWeight: FontWeight.w800, color: (h['delta'] as num) < 0 ? const Color(0xFFDC2626) : const Color(0xFF059669)))),
        ]))),
      ]),
    );
  }
}
