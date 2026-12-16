import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:platform_core/platform_core.dart';

import 'common.dart';
import 'forms.dart';

/// What the "free plan ends / renew" bar shows. `state` is TRIAL_ENDING or WAIT_RENEW (the backend sends OK / DISABLED too).
class BillingBanner {
  const BillingBanner(this.state, this.days);
  final String state;
  final int days;
}

/// The bar is drawn above the whole navigator (see [BillingBarHost]), so it shows on every screen after login; the business that is open feeds it.
class BillingHub {
  static final banner = ValueNotifier<BillingBanner?>(null);
  static final hide = ValueNotifier<int>(0);   // >0 while the pay screen itself is open
  static ApiClient? api;

  static void clear() { banner.value = null; api = null; }

  /// Reads the subscription state and updates the bar. Returns the state string (OK / TRIAL_ENDING / WAIT_RENEW / DISABLED), or null when unreachable.
  static Future<String?> refresh(ApiClient client, {required bool canPay}) async {
    try {
      final r = await client.get('billing/status') as Map;
      final state = '${r['state']}';
      api = client;
      banner.value = canPay && (state == 'TRIAL_ENDING' || state == 'WAIT_RENEW') ? BillingBanner(state, (r['daysLeft'] as num?)?.toInt() ?? 0) : null;
      return state;
    } catch (_) {
      return null;
    }
  }
}

String billingBarText(BillingBanner b) {
  final ar = AppLocale.isAr;
  if (b.state == 'WAIT_RENEW') {
    return b.days > 0
        ? (ar ? 'انتهى اشتراكك. جدّد خلال ${b.days} يوم وإلا سيتم إيقاف نشاطك' : 'Your subscription ended. Renew within ${b.days} days or your business will be disabled')
        : (ar ? 'انتهى اشتراكك. جدّد اليوم وإلا سيتم إيقاف نشاطك' : 'Your subscription ended. Renew today or your business will be disabled');
  }
  return b.days > 0
      ? (ar ? 'تنتهي خطتك المجانية خلال ${b.days} يوم. رقّ اشتراكك الآن' : 'Your free plan ends in ${b.days} days. Upgrade now')
      : (ar ? 'تنتهي خطتك المجانية اليوم. رقّ اشتراكك الآن' : 'Your free plan ends today. Upgrade now');
}

/// Wraps the navigator (MaterialApp.builder): the bar sits on top of every page, also the ones pushed later; tapping it opens the pay screen.
class BillingBarHost extends StatelessWidget {
  const BillingBarHost({super.key, required this.child});
  final Widget? child;
  @override
  Widget build(BuildContext context) {
    final page = child ?? const SizedBox.shrink();
    return ValueListenableBuilder<int>(
      valueListenable: BillingHub.hide,
      builder: (context, hidden, _) => ValueListenableBuilder<BillingBanner?>(
        valueListenable: BillingHub.banner,
        builder: (context, b, _) {
          final api = BillingHub.api;
          if (b == null || hidden > 0 || api == null) return page;
          final renew = b.state == 'WAIT_RENEW';
          return Column(children: [
            Material(
              color: renew ? const Color(0xFFC62828) : const Color(0xFFB45F06),
              child: InkWell(
                onTap: () => navigatorKey.currentState?.push(MaterialPageRoute(builder: (_) => PayPage(api: api))),
                child: Padding(
                  padding: EdgeInsets.fromLTRB(14, MediaQuery.of(context).padding.top + 8, 14, 8),
                  child: Row(children: [
                    const Icon(Icons.notifications_active_rounded, color: Colors.white, size: 18),
                    const SizedBox(width: 8),
                    Expanded(child: Text(billingBarText(b), style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 12.5, decoration: TextDecoration.none))),
                    const SizedBox(width: 8),
                    Container(padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4), decoration: BoxDecoration(color: Colors.white24, borderRadius: BorderRadius.circular(12)), child: Text(AppLocale.isAr ? 'التفاصيل' : 'Details', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 12, decoration: TextDecoration.none))),
                  ]),
                ),
              ),
            ),
            Expanded(child: MediaQuery.removePadding(context: context, removeTop: true, child: page)),
          ]);
        },
      ),
    );
  }
}

String planLabel(String? code) {
  final ar = AppLocale.isAr;
  final yearly = (code ?? '').endsWith('_YEARLY');
  final kind = (code ?? '').replaceAll('_YEARLY', '').split('_').last;
  final base = switch (kind) {
    'FREE' => ar ? 'مجانية (14 يومًا)' : 'Free (14 days)',
    'STANDARD' => ar ? 'قياسية' : 'Standard',
    'PRO' => ar ? 'احترافية' : 'Professional',
    _ => code ?? '-',
  };
  return yearly ? '$base (${ar ? 'سنوي' : 'yearly'})' : base;
}

/// The real benefits of a plan in plain words; the last line says whether a custom domain is included.
List<(String, bool)> planBenefits({bool store = false, required bool domain}) {
  final ar = AppLocale.isAr;
  final list = ar
      ? ['موقع احترافي بملفك وخدماتك والحجز', 'العملاء يحجزون جلسات 30 دقيقة وأنت توافق أو ترفض', 'القضايا بالحالة والنتيجة والمحكمة والخصم', 'الإجراءات بالأتعاب والمدفوعات لكل قضية', 'تقويم واحد للاستشارات والجلسات والملاحظات', 'تنبيه قبل كل جلسة بساعة', 'ملخص مسائي لأجندة الغد', 'بحث شامل في العملاء والقضايا والملاحظات', 'كشوف أتعاب وتقارير الدخل', 'فريقك بصلاحيات مختلفة']
      : ['A premium website with your profile, services and booking', 'Clients book 30-minute sessions; you approve or deny', 'Cases with status, result, court and opponent', 'Actions with fees and payments per case', 'One calendar for sessions, hearings and notes', 'Push reminder one hour before every hearing', "Evening digest of tomorrow's agenda", 'Deep search across clients, cases and notes', 'Fee statements and income reports', 'Your team with different permissions'];
  return [for (final b in list) (b, true), (domain ? (ar ? 'نطاق خاص باسم علامتك التجارية (مثل www.yourbrand.com)' : 'Your own domain name (like www.yourbrand.com)') : (ar ? 'بدون نطاق خاص' : 'No custom domain'), domain)];
}

/// A pushed page around [PayBody] (opened from the bar and from the billing screen).
class PayPage extends StatelessWidget {
  const PayPage({super.key, required this.api, this.plan});
  final ApiClient api;
  final String? plan;
  @override
  Widget build(BuildContext context) => Scaffold(appBar: AppBar(title: Text(AppLocale.isAr ? 'الاشتراك' : 'Subscription')), body: PayBody(api: api, plan: plan));
}

/// Manual payment for now: the owner presses "Proceed to pay" and customer service calls them (online payment is not live yet).
class PayBody extends StatefulWidget {
  const PayBody({super.key, required this.api, this.plan, this.disabled = false});
  final ApiClient api;
  final String? plan;
  final bool disabled;
  @override
  State<PayBody> createState() => _PayBodyState();
}

class _PayBodyState extends State<PayBody> {
  final _phone = TextEditingController();
  String? _picked;
  String? _cycle;   // 'month' | 'year'
  Map<String, dynamic>? _saved;
  bool _editing = false, _busy = false, _phoneSet = false;
  int _n = 0;

  @override
  void initState() {
    super.initState();
    BillingHub.hide.value++;
  }

  @override
  void dispose() {
    BillingHub.hide.value--;
    _phone.dispose();
    super.dispose();
  }

  Future<List<dynamic>> _load() => Future.wait([
        widget.api.get('billing/status'),
        widget.api.get('billing/plans'),
        widget.api.get('billing/pay-requests').catchError((_) => <dynamic>[]),
        AuthRepository(widget.api).me().catchError((_) => <String, dynamic>{}),
      ]);

  String _timing = 'NOW';

  Future<void> _send(String planCode) async {
    setState(() => _busy = true);
    try {
      final r = await widget.api.post('billing/pay-requests', {'planCode': planCode, 'phone': _phone.text.trim(), 'timing': _timing}) as Map;
      if (!mounted) return;
      setState(() { _saved = Map<String, dynamic>.from(r); _editing = false; _n++; });
    } catch (e) {
      if (mounted) toast(context, errorText(e), isError: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final ar = AppLocale.isAr;
    return Async<List<dynamic>>(
      key: ValueKey(_n),
      load: _load,
      builder: (context, data, reload) {
        final status = Map<String, dynamic>.from(data[0] as Map);
        final paid = (data[1] as List).cast<Map>().map((e) => Map<String, dynamic>.from(e)).where((p) => ((p['priceMinor'] as num?) ?? 0) > 0).toList();
        final cycle = _cycle ?? ('${_picked ?? widget.plan ?? status['planCode'] ?? ''}'.endsWith('_YEARLY') ? 'year' : 'month');
        final plans = paid.where((p) => (p['interval'] == 'YEAR') == (cycle == 'year')).toList();
        String? sameLevel(String? c) { final base = (c ?? '').replaceAll('_YEARLY', ''); for (final p in plans) { if ('${p['code']}'.replaceAll('_YEARLY', '') == base) return '${p['code']}'; } return null; }
        final reqs = (data[2] as List).cast<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
        final me = Map<String, dynamic>.from(data[3] as Map);
        if (!_phoneSet) { _phone.text = localPhone(me['phone']); _phoneSet = true; }
        final open = _saved ?? reqs.cast<Map<String, dynamic>?>().firstWhere((r) => r!['kind'] != 'SEAT' && (r['status'] == 'NEW' || r['status'] == 'CONTACTED'), orElse: () => null);
        final seatReqs = reqs.where((r) => r['kind'] == 'SEAT' && (r['status'] == 'NEW' || r['status'] == 'CONTACTED')).toList();
        final choice = sameLevel(_picked ?? widget.plan) ?? sameLevel('${status['planCode']}') ?? (plans.isEmpty ? '' : '${plans.first['code']}');
        final disabled = widget.disabled || status['state'] == 'DISABLED';
        return RefreshIndicator(
          onRefresh: reload,
          child: ListView(padding: const EdgeInsets.all(16), children: [
            if (disabled) Container(
              margin: const EdgeInsets.only(bottom: 12),
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(color: const Color(0xFFFDECEC), borderRadius: BorderRadius.circular(16), border: Border.all(color: const Color(0xFFE9A3A3))),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(ar ? 'نشاطك متوقف' : 'Your business is disabled', style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16, color: Color(0xFFB71C1C))),
                const SizedBox(height: 4),
                Text(ar ? 'لا يستطيع موقعك ولا موكلوك الوصول إلى نشاطك حتى تجدّد الاشتراك. اختر الباقة واطلب اتصالًا من خدمة العملاء.' : 'Your website and clients cannot reach your business until you renew. Choose a plan and request a call from customer service.'),
              ]),
            ),
            if (!disabled && status['planCode'] != null) Card(child: Padding(padding: const EdgeInsets.all(14), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(ar ? 'باقتك الحالية' : 'Current plan', style: const TextStyle(color: Color(0xFF55677A))),
              Text(planLabel('${status['planCode']}'), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 18)),
              if (status['periodEnd'] != null) Text((ar ? 'ينتهي في ' : 'Ends on ') + fmtDate('${status['periodEnd']}', time: false)),
            ]))),
            Container(
              margin: const EdgeInsets.symmetric(vertical: 8),
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(color: const Color(0xFFE8F3FA), borderRadius: BorderRadius.circular(14)),
              child: Text(ar ? 'للاشتراك أو التجديد اضغط «طلب اتصال» وسيتواصل معك فريق خدمة العملاء قريبًا جدًا.' : 'To subscribe or renew, press “Request a call” and our customer service will contact you very soon.', style: const TextStyle(color: Color(0xFF14516F), fontWeight: FontWeight.w600)),
            ),
            if (seatReqs.isNotEmpty) Card(color: const Color(0xFFFFFBEB), child: Padding(padding: const EdgeInsets.all(12), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(ar ? 'مستحق عن محامين تمت إضافتهم' : 'Waiting to be collected for added lawyers', style: const TextStyle(fontWeight: FontWeight.w900)),
              for (final r in seatReqs) Text(ar ? 'عن ${r['prorateDays']} يوم متبقٍ: ${fmtMoney(r['amountMinor'] as num?)} ${r['currency'] ?? 'EGP'} (يشمل ضريبة ${fmtMoney(r['vatMinor'] as num?)})' : '${r['prorateDays']} day(s) left: ${fmtMoney(r['amountMinor'] as num?)} ${r['currency'] ?? 'EGP'} (includes ${fmtMoney(r['vatMinor'] as num?)} VAT)', style: const TextStyle(fontSize: 13)),
            ]))),
            if (open != null && !_editing)
              Card(child: Padding(padding: const EdgeInsets.all(18), child: Column(children: [
                const Icon(Icons.check_circle_rounded, color: Color(0xFF1E9E5A), size: 46),
                const SizedBox(height: 6),
                Text(ar ? 'تم استلام طلبك' : 'We received your request', style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 17)),
                const SizedBox(height: 4),
                Text(ar ? 'سيتواصل معك فريق خدمة العملاء على ${localPhone(open['phone'])} قريبًا جدًا لإتمام اشتراكك.' : 'Customer service will contact you on ${localPhone(open['phone'])} very soon to complete your subscription.', textAlign: TextAlign.center),
                const SizedBox(height: 6),
                Text('${planLabel('${open['planCode']}')} · ${fmtMoney(open['amountMinor'] as num?)} ${open['currency'] ?? 'EGP'}', style: const TextStyle(fontWeight: FontWeight.w700)),
                if (open['timing'] == 'NEXT_PERIOD') Text(ar ? 'الترقية تبدأ من الشهر القادم' : 'The upgrade starts next month', style: const TextStyle(color: Color(0xFF55677A)))
                else if (((open['creditMinor'] as num?) ?? 0) > 0) Text(ar ? 'بعد خصم ${fmtMoney(open['creditMinor'] as num?)} قيمة الأيام المتبقية' : 'After a ${fmtMoney(open['creditMinor'] as num?)} credit for the remaining days', style: const TextStyle(color: Color(0xFF55677A))),
                TextButton(onPressed: () => setState(() { _picked = '${open['planCode']}'; _phone.text = localPhone(open['phone']); _editing = true; }), child: Text(ar ? 'تعديل طلبي' : 'Change my request')),
              ])))
            else ...[
              sectionTitle(ar ? 'اختر باقتك' : 'Choose your plan'),
              Wrap(spacing: 8, children: [
                ChoiceChip(label: Text(ar ? 'شهري' : 'Monthly', style: const TextStyle(fontWeight: FontWeight.w700)), selected: cycle == 'month', showCheckmark: false, onSelected: (_) => setState(() { _cycle = 'month'; _picked = null; })),
                ChoiceChip(label: Text(ar ? 'سنوي · شهران مجانًا' : 'Yearly · 2 months free', style: const TextStyle(fontWeight: FontWeight.w700)), selected: cycle == 'year', showCheckmark: false, onSelected: (_) => setState(() { _cycle = 'year'; _picked = null; })),
              ]),
              const SizedBox(height: 8),
              for (final p in plans) _PlanTile(plan: p, selected: p['code'] == choice, onTap: () => setState(() => _picked = '${p['code']}')),
              _UpgradeOptions(key: ValueKey('uq-$choice'), api: widget.api, planCode: choice, timing: _timing, onTiming: (v) => setState(() => _timing = v)),
              const SizedBox(height: 8),
              TextField(
                controller: _phone,
                keyboardType: TextInputType.phone,
                textDirection: TextDirection.ltr,
                inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[0-9+]'))],
                onChanged: (_) => setState(() {}),
                decoration: InputDecoration(labelText: ar ? 'رقم الموبايل للتواصل' : 'Mobile number we should call', helperText: ar ? 'سيتصل بك فريق خدمة العملاء على هذا الرقم.' : 'Customer service will contact you on this number.', prefixIcon: const Icon(Icons.phone_rounded)),
              ),
              const SizedBox(height: 14),
              FilledButton(
                onPressed: _busy || choice.isEmpty || _phone.text.trim().length < 8 ? null : () => _send(choice),
                child: _busy ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2)) : Text(ar ? 'طلب اتصال من خدمة العملاء' : 'Request a call from customer service'),
              ),
            ],
          ]),
        );
      },
    );
  }
}

class _PlanTile extends StatelessWidget {
  const _PlanTile({required this.plan, required this.selected, required this.onTap});
  final Map<String, dynamic> plan;
  final bool selected;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    final ar = AppLocale.isAr;
    final features = (plan['features'] as Map?) ?? const {};
    final domain = features['custom_domain'] != false && features.containsKey('custom_domain');
    final scheme = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: InkWell(
        borderRadius: BorderRadius.circular(18),
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(18), border: Border.all(color: selected ? scheme.primary : const Color(0xFFD5DEE8), width: selected ? 2.2 : 1)),
          child: Row(children: [
            Icon(selected ? Icons.radio_button_checked_rounded : Icons.radio_button_off_rounded, color: selected ? scheme.primary : const Color(0xFF9AA9BA)),
            const SizedBox(width: 12),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(planLabel('${plan['code']}'), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16)),
              Text('${domain ? '✓' : '✕'} ${domain ? (ar ? 'يشمل نطاقًا خاصًا' : 'Includes a custom domain') : (ar ? 'بدون نطاق خاص' : 'No custom domain')}', style: TextStyle(color: domain ? const Color(0xFF1E7A4A) : const Color(0xFF55677A), fontSize: 13)),
              if (((plan['seatPriceMinor'] as num?) ?? 0) > 0) Text(ar ? '+ ${fmtMoney(plan['seatPriceMinor'] as num?)} عن كل محامٍ تضيفه' : '+ ${fmtMoney(plan['seatPriceMinor'] as num?)} for every added lawyer', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 12.5)),
            ])),
            Text('${fmtMoney(plan['priceMinor'] as num?)} ${plan['currency']}\n${plan['interval'] == 'YEAR' ? (ar ? '/ سنة' : '/ year') : (ar ? '/ شهر' : '/ month')}', textAlign: TextAlign.end, style: const TextStyle(fontWeight: FontWeight.w900)),
          ]),
        ),
      ),
    );
  }
}

/// Already paying and moving to another plan: two options, upgrade next month (nothing changes now) or right now (the unused days are credited).
class _UpgradeOptions extends StatefulWidget {
  const _UpgradeOptions({super.key, required this.api, required this.planCode, required this.timing, required this.onTiming});
  final ApiClient api;
  final String planCode, timing;
  final ValueChanged<String> onTiming;
  @override
  State<_UpgradeOptions> createState() => _UpgradeOptionsState();
}

class _UpgradeOptionsState extends State<_UpgradeOptions> {
  late final Future<Map<String, dynamic>> _quote = widget.planCode.isEmpty ? Future.value(<String, dynamic>{}) : widget.api.get('billing/upgrade-quote?planCode=${widget.planCode}').then((r) => Map<String, dynamic>.from(r as Map)).catchError((_) => <String, dynamic>{});

  @override
  Widget build(BuildContext context) {
    final ar = AppLocale.isAr;
    return FutureBuilder<Map<String, dynamic>>(
      future: _quote,
      builder: (context, snap) {
        final q = snap.data;
        if (q == null || q.isEmpty) return const SizedBox.shrink();
        final upgrade = q['upgrade'] == true;
        final scheme = Theme.of(context).colorScheme;
        final cur = '${q['currency'] ?? 'EGP'}';
        Widget option(String value, String title, String body) {
          final on = widget.timing == value;
          return Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: InkWell(
              borderRadius: BorderRadius.circular(16),
              onTap: () => widget.onTiming(value),
              child: Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16), border: Border.all(color: on ? scheme.primary : const Color(0xFFD5DEE8), width: on ? 2.2 : 1)),
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Icon(on ? Icons.radio_button_checked_rounded : Icons.radio_button_off_rounded, color: on ? scheme.primary : const Color(0xFF9AA9BA)),
                  const SizedBox(width: 10),
                  Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(title, style: const TextStyle(fontWeight: FontWeight.w900)),
                    const SizedBox(height: 2),
                    Text(body, style: const TextStyle(color: Color(0xFF4B5B6B), fontSize: 13.5)),
                  ])),
                ]),
              ),
            ),
          );
        }
        // the price before tax, the 14% VAT and the total the owner will be asked to pay
        Widget breakdown() {
          final pct = (q['vatPercent'] as num?) ?? 0;
          if (pct <= 0) return const SizedBox.shrink();
          final now = upgrade && widget.timing == 'NOW';
          final net = ((now ? q['dueNowMinor'] : q['fullMinor']) as num?) ?? 0;
          final vat = ((now ? q['dueNowVatMinor'] : q['fullVatMinor']) as num?) ?? 0;
          final extra = ((q['extraLawyers'] as num?) ?? 0).toInt();
          final seat = (q['seatPriceMinor'] as num?) ?? 0;
          Widget row(String k, String v, {bool bold = false}) => Padding(padding: const EdgeInsets.symmetric(vertical: 2), child: Row(children: [
            Expanded(child: Text(k, style: TextStyle(color: bold ? const Color(0xFF0E1015) : const Color(0xFF55677A), fontWeight: bold ? FontWeight.w900 : FontWeight.w500))),
            Text('$v $cur', style: TextStyle(fontWeight: bold ? FontWeight.w900 : FontWeight.w700)),
          ]));
          return Container(
            margin: const EdgeInsets.only(top: 6, bottom: 4),
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(14), border: Border.all(color: const Color(0xFFD5DEE8))),
            child: Column(children: [
              if (!now && extra > 0) ...[
                row(ar ? 'المحامي الأول' : 'First lawyer', fmtMoney(q['basePriceMinor'] as num?)),
                row(ar ? 'المحامون المضافون: $extra × ${fmtMoney(seat)}' : 'Added lawyers: $extra × ${fmtMoney(seat)}', fmtMoney(seat * extra)),
              ],
              row(ar ? 'السعر قبل الضريبة' : 'Price before tax', fmtMoney(net)),
              row(ar ? 'ضريبة القيمة المضافة ${pct.toInt()}٪' : 'VAT ${pct.toInt()}%', fmtMoney(vat)),
              const Divider(height: 10),
              row(ar ? 'الإجمالي المطلوب' : 'Total to pay', fmtMoney(net + vat), bold: true),
              if (seat > 0) Padding(padding: const EdgeInsets.only(top: 4), child: Text(ar ? 'كل محامٍ تضيفه لاحقًا: ${fmtMoney(seat)} $cur في ${q['interval'] == 'YEAR' ? 'السنة' : 'الشهر'}، وإن انضم في منتصف الفترة يدفع الأيام المتبقية فقط.' : 'Each lawyer you add later: ${fmtMoney(seat)} $cur per ${q['interval'] == 'YEAR' ? 'year' : 'month'}; one who joins mid-period pays only the days left.', style: const TextStyle(fontSize: 12, color: Color(0xFF55677A)))),
            ]),
          );
        }
        return Padding(
          padding: const EdgeInsets.only(top: 6),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            if (upgrade) ...[
            sectionTitle(ar ? 'متى تبدأ الترقية؟' : 'When should the upgrade start?'),
            option('NOW', ar ? 'الترقية الآن' : 'Upgrade now',
                ar ? 'نخصم قيمة الأيام المتبقية في باقتك (${q['remainingDays']} يوم = ${fmtMoney(q['creditMinor'] as num?)} $cur) من سعر الباقة الجديدة. تدفع ${fmtMoney(q['dueNowMinor'] as num?)} $cur وتبدأ 30 يومًا جديدة بالباقة الجديدة.'
                   : 'The unused days of your plan (${q['remainingDays']} days = ${fmtMoney(q['creditMinor'] as num?)} $cur) are taken off the new price. You pay ${fmtMoney(q['dueNowMinor'] as num?)} $cur and a new 30 days start on the new plan.'),
            option('NEXT_PERIOD', ar ? 'الترقية من الشهر القادم' : 'Upgrade next month',
                ar ? 'باقتك الحالية تستمر كما هي حتى ${fmtDate('${q['periodEnd']}', time: false)}، وتبدأ الباقة الجديدة عند تجديد الشهر القادم (${fmtMoney(q['fullMinor'] as num?)} $cur).'
                   : 'Your current plan stays exactly as it is until ${fmtDate('${q['periodEnd']}', time: false)}; the new plan starts when you renew next month (${fmtMoney(q['fullMinor'] as num?)} $cur).'),
            ],
            breakdown(),
          ]),
        );
      },
    );
  }
}
