import 'package:flutter/material.dart';

import 'app_template.dart';

/// A month-by-month bar chart in the template's colours: a card with a baseline, rounded bars (zero months stay as faint stubs so the row still reads as 12 months),
/// the amount above every non-zero bar, the month name under it, and the latest non-zero month in the accent colour. [values] are money in minor units.
class MonthlyBars extends StatelessWidget {
  const MonthlyBars({super.key, required this.months, required this.values, required this.ar, this.title});
  final List<String> months;   // 'YYYY-MM'
  final List<num> values;
  final bool ar;
  final String? title;

  static const _ar = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  static const _en = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  static String short(num minor) {
    final v = minor / 100;
    if (v >= 1000000) return '${(v / 1000000).toStringAsFixed(v >= 10000000 ? 0 : 1)}M';
    if (v >= 1000) return '${(v / 1000).toStringAsFixed(v >= 10000 ? 0 : 1)}k';
    return v.toStringAsFixed(0);
  }

  String _name(String ym) {
    final i = (int.tryParse(ym.length >= 7 ? ym.substring(5, 7) : '') ?? 1) - 1;
    final full = (ar ? _ar : _en)[i.clamp(0, 11)];
    return ar ? full.substring(0, full.length > 4 ? 3 : full.length) : full;
  }

  @override
  Widget build(BuildContext context) {
    final t = AppTemplate.of(context);
    final maxV = values.fold<num>(0, (m, v) => v > m ? v : m);
    var last = -1;
    for (var i = 0; i < values.length; i++) { if (values[i] > 0) last = i; }
    const barArea = 118.0;
    return Container(
      padding: const EdgeInsets.fromLTRB(14, 14, 14, 10),
      decoration: t.cardDecoration(),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        if (title != null) Padding(padding: const EdgeInsets.only(bottom: 10), child: Text(title!, style: t.heading(15))),
        if (maxV == 0)
          SizedBox(height: barArea + 24, child: Center(child: Text(ar ? 'لا مدفوعات في هذه الفترة' : 'No payments in this period', style: TextStyle(color: t.muted))))
        else
          SizedBox(height: barArea + 38, child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
            for (var i = 0; i < values.length; i++) Expanded(child: Semantics(
              label: '${_name(months[i])}: ${short(values[i])}',
              child: Column(mainAxisAlignment: MainAxisAlignment.end, children: [
                SizedBox(height: 16, child: values[i] > 0 ? FittedBox(fit: BoxFit.scaleDown, child: Text(short(values[i]), style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: i == last ? t.ink : t.muted))) : null),
                const SizedBox(height: 3),
                Container(
                  height: values[i] > 0 ? (barArea - 20) * (values[i] / maxV).toDouble().clamp(0.04, 1.0) + 4 : 4,
                  margin: const EdgeInsets.symmetric(horizontal: 3),
                  decoration: BoxDecoration(
                    borderRadius: const BorderRadius.vertical(top: Radius.circular(6), bottom: Radius.circular(2)),
                    color: values[i] <= 0 ? t.line : i == last ? null : t.ink.withValues(alpha: 0.22),
                    gradient: values[i] > 0 && i == last ? LinearGradient(begin: Alignment.bottomCenter, end: Alignment.topCenter, colors: [t.ink, t.accent]) : null,
                  ),
                ),
                Container(height: 1.5, color: t.line),
                const SizedBox(height: 5),
                Text(_name(months[i]), maxLines: 1, overflow: TextOverflow.clip, style: TextStyle(fontSize: 10.5, fontWeight: i == last ? FontWeight.w800 : FontWeight.w600, color: i == last ? t.ink : t.muted)),
              ]),
            )),
          ])),
      ]),
    );
  }
}
