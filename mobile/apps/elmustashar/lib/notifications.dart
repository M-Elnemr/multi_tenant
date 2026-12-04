import 'package:flutter/material.dart';
import 'package:platform_core/platform_core.dart';

import 'common.dart';
import 'lawyer_panel.dart' show openLegalPush;

/// The notification list of the office (booking requests, session reminders...): tap one to open what it is about.
class NotificationsScreen extends StatelessWidget {
  const NotificationsScreen({super.key, required this.ctx});
  final Ctx ctx;
  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    return Async<Map<String, dynamic>>(
      load: () async => await ctx.api.get('notifications', query: {'pageSize': '50'}) as Map<String, dynamic>,
      builder: (context, d, reload) {
        final items = (d['data'] as List).cast<Map<String, dynamic>>();
        return RefreshIndicator(
          onRefresh: reload,
          child: ListView(padding: const EdgeInsets.all(16), children: [
            if (items.any((n) => n['readAt'] == null)) Align(alignment: AlignmentDirectional.centerEnd, child: TextButton.icon(onPressed: () async { if (await run(context, () => ctx.api.post('notifications/read-all', {}))) await reload(); }, icon: const Icon(Icons.done_all_rounded), label: Text(s.ar ? 'تحديد الكل كمقروء' : 'Mark all read'))),
            for (var i = 0; i < items.length; i++)
              FadeSlideIn(index: i, child: Card(
                color: items[i]['readAt'] == null ? Theme.of(context).colorScheme.primary.withValues(alpha: 0.07) : null,
                child: ListTile(
                  leading: Icon(items[i]['readAt'] == null ? Icons.notifications_active_rounded : Icons.notifications_none_rounded, color: Theme.of(context).colorScheme.primary),
                  title: Text('${items[i]['title']}', style: const TextStyle(fontWeight: FontWeight.w800)),
                  subtitle: Text('${items[i]['body']}\n${fmtDate(items[i]['createdAt'] as String?)}'),
                  isThreeLine: true,
                  trailing: (items[i]['payload'] is Map && ((items[i]['payload'] as Map)['patientId'] != null || (items[i]['payload'] as Map)['orderId'] != null || (items[i]['payload'] as Map)['tenantId'] != null)) || '${items[i]['notificationType']}'.startsWith('LEGAL_') ? const Icon(Icons.chevron_right_rounded) : null,
                  onTap: () async {
                    final n = items[i];
                    if (n['readAt'] == null) await run(context, () => ctx.api.post('notifications/${n['id']}/read', {}));
                    final payload = n['payload'];
                    if (context.mounted && '${n['notificationType']}'.startsWith('LEGAL_') && openLegalPush(context, ctx, {...(payload is Map ? Map<String, dynamic>.from(payload) : <String, dynamic>{}), 'type': (payload is Map && payload['type'] != null) ? payload['type'] : ('${n['notificationType']}'.startsWith('LEGAL_BOOKING') ? 'LEGAL_BOOKING' : 'LEGAL_SCHEDULE')})) {
                      // a lawyer notification opened the booking / case / schedule it is about
                    }
                    await reload();
                  },
                ),
              )),
            if (items.isEmpty) emptyState(s.ar ? 'لا توجد إشعارات' : 'No notifications', icon: Icons.notifications_off_outlined),
          ]),
        );
      },
    );
  }
}

