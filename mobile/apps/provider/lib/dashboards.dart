import 'package:flutter/material.dart';
import 'package:platform_core/platform_core.dart';
import 'common.dart';
import 'theme/templates.dart';

/// Dashboard pieces come from the business template (lib/theme): the hero card, figure tiles and headings change look per shop / clinic / lawyer.
Widget _hero(BuildContext context, {required String title, required num value, String Function(num)? format, required List<(String, num)> chips}) =>
    TemplateHero(overline: title, value: value, format: format, figures: [for (final c in chips) HeroFigure(c.$1, c.$2)]);

Widget _title(BuildContext context, String t) => TemplateSectionTitle(t);

Widget _empty(BuildContext context, String t) => templateEmpty(context, t);

/// The top of the shop home: today's sales in big type and four figures that decide the day, on one card in the shop's own colours.
class _ShopDesk extends StatelessWidget {
  const _ShopDesk({required this.overline, required this.headline, required this.stats});
  final String overline, headline;
  final List<(String, String, bool, String?)> stats;   // label, value, needs attention, hint

  Widget _cell(AppTemplate t, (String, String, bool, String?) k) => Padding(
        padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(k.$1, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: t.onInk.withValues(alpha: 0.68))),
          const SizedBox(height: 4),
          FittedBox(fit: BoxFit.scaleDown, alignment: AlignmentDirectional.centerStart, child: Text(k.$2, style: TextStyle(fontSize: 21, fontWeight: FontWeight.w900, color: k.$3 ? t.accent2 : t.onInk))),
          if (k.$4 != null) Text(k.$4!, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12, color: t.onInk.withValues(alpha: 0.55))),
        ]),
      );

  @override
  Widget build(BuildContext context) {
    final t = AppTemplate.of(context);
    final line = Colors.white.withValues(alpha: 0.10);
    return Container(
      decoration: BoxDecoration(borderRadius: BorderRadius.circular(26), gradient: LinearGradient(begin: AlignmentDirectional.topStart, end: AlignmentDirectional.bottomEnd, colors: t.heroGradient), boxShadow: [BoxShadow(color: t.ink.withValues(alpha: 0.28), blurRadius: 26, offset: const Offset(0, 12))]),
      padding: const EdgeInsets.fromLTRB(18, 18, 18, 16),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(overline, style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800, color: t.accent2)),
        const SizedBox(height: 6),
        FittedBox(fit: BoxFit.scaleDown, alignment: AlignmentDirectional.centerStart, child: Text(headline, style: TextStyle(fontSize: 34, fontWeight: FontWeight.w900, color: t.onInk, height: 1.15))),
        const SizedBox(height: 16),
        Container(
          decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.06), borderRadius: BorderRadius.circular(18), border: Border.all(color: line)),
          child: Column(children: [
            Row(children: [Expanded(child: _cell(t, stats[0])), Container(width: 1, height: 64, color: line), Expanded(child: _cell(t, stats[1]))]),
            Container(height: 1, color: line),
            Row(children: [Expanded(child: _cell(t, stats[2])), Container(width: 1, height: 64, color: line), Expanded(child: _cell(t, stats[3]))]),
          ]),
        ),
      ]),
    );
  }
}

class StoreDashboard extends StatelessWidget {
  const StoreDashboard({super.key, required this.api, required this.currency, required this.perms});
  final ApiClient api;
  final String currency;
  final List<String> perms;

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final tpl = AppTemplate.of(context);
    return Async<Map<String, dynamic>>(
      load: () async => <String, dynamic>{
        if (perms.contains('report.read')) 'summary': await api.get('store/reports/summary'),
        if (perms.contains('order.read')) 'orders': await api.get('store/orders', query: {'pageSize': '20'}),
      },
      builder: (context, d, reload) {
        final sum = d['summary'] as Map<String, dynamic>?;
        final orders = ((d['orders'] as Map?)?['data'] as List?)?.cast<Map<String, dynamic>>() ?? [];
        final blue = tpl.isShop ? tpl.accent : tpl.ink;
        return RefreshIndicator(
          onRefresh: reload,
          child: ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 24), children: [
            if (sum != null) ...[
              FadeSlideIn(child: _ShopDesk(
                overline: s.ar ? 'مبيعات اليوم' : 'Sales today',
                headline: s.money(sum['salesTodayMinor'] as num, currency),
                stats: [
                  (s.ar ? 'طلبات اليوم' : 'Orders today', '${sum['ordersToday'] ?? 0}', false, null),
                  (s.ar ? 'تنتظر التأكيد' : 'To confirm', '${sum['unconfirmedCount'] ?? 0}', ((sum['unconfirmedCount'] as num?) ?? 0) > 0, null),
                  (s.ar ? 'مبيعات الشهر' : 'Sales this month', s.money(sum['salesThisMonthMinor'] as num, currency), false, '${sum['ordersThisMonth'] ?? 0} ${s.ar ? 'طلب' : 'orders'}'),
                  (s.ar ? 'مخزون منخفض' : 'Low stock', '${sum['lowStockCount'] ?? 0}', ((sum['lowStockCount'] as num?) ?? 0) > 0, null),
                ],
              )),
            ],
            _title(context, s.orders),
            for (var i = 0; i < orders.length; i++)
              FadeSlideIn(index: i, child: Card(child: ListTile(
                leading: CircleAvatar(backgroundColor: blue.withValues(alpha: 0.1), child: Icon(Icons.receipt_long_rounded, color: blue, size: 20)),
                title: Text(orders[i]['orderNumber'] as String, style: const TextStyle(fontWeight: FontWeight.w800)),
                subtitle: Text('${orders[i]['customerNameSnapshot']} · ${statusLabel('${orders[i]['status']}')}'),
                trailing: Text(s.money(orders[i]['totalMinor'] as num, currency), style: const TextStyle(fontWeight: FontWeight.w800)),
              ))),
            if (orders.isEmpty) _empty(context, s.empty),
          ]),
        );
      },
    );
  }
}

class ClinicDashboard extends StatelessWidget {
  const ClinicDashboard({super.key, required this.api, required this.perms});
  final ApiClient api;
  final List<String> perms;

  Future<void> _act(BuildContext context, String id, String action, Future<void> Function() reload) async {
    try {
      await api.post('clinic/appointments/$id/$action', {});
      await reload();
    } catch (e) {
      if (context.mounted) toast(context, errorText(e), isError: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    if (!perms.contains('appointment.manage') && !perms.contains('appointment.read')) return _empty(context, s.empty);
    final tpl = AppTemplate.of(context);
    final blue = tpl.ink;
    return Async<Map<String, dynamic>>(
      load: () async => {...(await api.get('clinic/dashboard') as Map<String, dynamic>), 'queue': await api.get('clinic/queue')},
      builder: (context, d, reload) {
        final today = (d['today'] as List).cast<Map<String, dynamic>>();
        final queue = d['queue'] as Map<String, dynamic>;
        final waiting = (queue['waiting'] as List).cast<Map<String, dynamic>>();
        final inProgress = (queue['inProgress'] as List).cast<Map<String, dynamic>>();
        return RefreshIndicator(
          onRefresh: reload,
          child: ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 24), children: [
            FadeSlideIn(child: _hero(context, title: s.ar ? 'مواعيد اليوم' : "Today's appointments", value: today.length, chips: [(s.ar ? 'في الانتظار' : 'Waiting', (d['checkedIn'] as num?) ?? 0), (s.ar ? 'بانتظار الموافقة' : 'Awaiting approval', (d['pendingRequests'] as num?) ?? 0)])),
            _title(context, s.waitingRoom),
            for (final e in inProgress)
              FadeSlideIn(child: Card(color: tpl.accent.withValues(alpha: 0.4), child: ListTile(leading: Icon(Icons.medical_services_rounded, color: blue), title: Text('${e['patientName']}', style: const TextStyle(fontWeight: FontWeight.w800)), subtitle: Text('#${e['queueNumber']} · ${e['serviceName']}')))),
            for (var i = 0; i < waiting.length; i++)
              FadeSlideIn(index: i, child: Card(
                child: ListTile(
                  leading: CircleAvatar(backgroundColor: tpl.accent.withValues(alpha: 0.55), foregroundColor: blue, child: Text('${waiting[i]['queueNumber']}', style: const TextStyle(fontWeight: FontWeight.w900))),
                  title: Text('${waiting[i]['patientName']}', style: const TextStyle(fontWeight: FontWeight.w800)),
                  subtitle: Text('${waiting[i]['serviceName']} · ${waiting[i]['waitedMinutes']} min'),
                  trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                    TextButton(onPressed: () => _act(context, waiting[i]['id'] as String, 'call', reload), child: Text(s.call)),
                    if (perms.contains('medical_note.create')) TextButton(onPressed: () => _act(context, waiting[i]['id'] as String, 'start', reload), child: Text(s.startVisit)),
                  ]),
                ),
              )),
            if (waiting.isEmpty && inProgress.isEmpty) _empty(context, s.empty),
            _title(context, s.appointments),
            for (var i = 0; i < today.length; i++)
              FadeSlideIn(index: i, child: Card(
                child: ListTile(
                  title: Text('${today[i]['patientName']}', style: const TextStyle(fontWeight: FontWeight.w800)),
                  subtitle: Text('${today[i]['serviceName']} · ${statusLabel('${today[i]['status']}')}'),
                  trailing: switch (today[i]['status']) {
                    'PENDING_CONFIRMATION' => FilledButton.tonal(style: FilledButton.styleFrom(minimumSize: const Size(0, 38)), onPressed: () => _act(context, today[i]['id'] as String, 'confirm', reload), child: Text(s.ar ? 'تأكيد' : 'Confirm')),
                    'CONFIRMED' => FilledButton.tonal(style: FilledButton.styleFrom(minimumSize: const Size(0, 38)), onPressed: () => _act(context, today[i]['id'] as String, 'check-in', reload), child: Text(s.ar ? 'حضر' : 'Check in')),
                    _ => null,
                  },
                ),
              )),
            if (today.isEmpty) _empty(context, s.empty),
          ]),
        );
      },
    );
  }
}
