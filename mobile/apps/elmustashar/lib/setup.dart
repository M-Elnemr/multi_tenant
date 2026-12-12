import 'dart:async';

import 'package:flutter/material.dart';
import 'package:platform_core/platform_core.dart';

import 'common.dart';
import 'extra.dart';
import 'lawyer_panel.dart';

bool get _ar => AppLocale.isAr;
String _l(String ar, String en) => _ar ? ar : en;

/// What is left of «أهم إعدادات الموقع» (same steps, in the same order, as the website).
class SetupProgress {
  const SetupProgress(this.done, this.total);
  final int done, total;
  int get left => total - done;
  bool get complete => left == 0;
}

class SetupStep {
  const SetupStep(this.key, this.ar, this.en, this.icon, this.build);
  final String key, ar, en;
  final IconData icon;
  final Widget Function(Ctx) build;
}

final List<SetupStep> kSetupSteps = [
  SetupStep('identity', 'المكتب', 'Your office', Icons.gavel_rounded, (c) => _IdentityStep(ctx: c)),
  SetupStep('media', 'الصورة والغلاف', 'Photo and cover', Icons.photo_camera_rounded, (c) => LawyerWebsite(ctx: c, only: 'media')),
  SetupStep('areas', 'التخصصات', 'Practice areas', Icons.category_rounded, (c) => LawyerWebsite(ctx: c, only: 'areas')),
  SetupStep('credentials', 'المؤهلات والخبرة', 'Credentials and experience', Icons.school_rounded, (c) => LawyerWebsite(ctx: c, only: 'credentials')),
  SetupStep('services', 'الخدمات', 'Services', Icons.checklist_rounded, (c) => LawyerServices(ctx: c)),
  SetupStep('hours', 'مواعيد الحجز', 'Booking hours', Icons.schedule_rounded, (c) => LawyerHours(ctx: c)),
  SetupStep('whatsapp', 'واتساب والتقارير', 'WhatsApp and reports', Icons.chat_rounded, (c) => WhatsAppSettings(ctx: c)),
  SetupStep('booking', 'الحجز أونلاين', 'Online booking', Icons.event_available_rounded, (c) => BookingSettings(ctx: c)),
  SetupStep('contact', 'التواصل', 'Contact', Icons.phone_rounded, (c) => LawyerWebsite(ctx: c, only: 'contact')),
  SetupStep('proof', 'آراء الموكلين والأسئلة', 'Testimonials and FAQ', Icons.star_rounded, (c) => LawyerWebsite(ctx: c, only: 'proof')),
  SetupStep('google', 'الظهور في جوجل والدليل', 'Google and the directory', Icons.public_rounded, (c) => LawyerWebsite(ctx: c, only: 'google')),
  SetupStep('design', 'القالب والألوان', 'Design and colours', Icons.palette_rounded, (c) => LawyerWebsite(ctx: c, only: 'design')),
  SetupStep('connect', 'الربط والرد الآلي', 'Connect and auto-reply', Icons.hub_rounded, (c) => LawyerChannels(ctx: c)),
];

SetupProgress progressOf(Map<String, dynamic>? onboarding) {
  final steps = (onboarding?['steps'] as Map?) ?? const {};
  final done = kSetupSteps.where((s) => (steps[s.key] as Map?)?['state'] == 'done').length;
  return SetupProgress(done, kSetupSteps.length);
}

Future<Map<String, dynamic>?> loadOnboarding(Ctx ctx) async {
  try { return Map<String, dynamic>.from(await ctx.api.get('tenant/onboarding') as Map); } catch (_) { return null; }
}

/// «أهم إعدادات الموقع»: the steps with a progress bar; «حفظ والتالي» saves, marks the step done and goes on.
class SetupScreen extends StatefulWidget {
  const SetupScreen({super.key, required this.ctx, this.onChanged});
  final Ctx ctx;
  final VoidCallback? onChanged;
  @override
  State<SetupScreen> createState() => _SetupScreenState();
}

class _SetupScreenState extends State<SetupScreen> {
  Map<String, dynamic>? _ob;
  Object? _error;

  @override
  void initState() { super.initState(); _load(); }

  Future<void> _load() async {
    final r = await loadOnboarding(widget.ctx);
    if (!mounted) return;
    setState(() { _ob = r; _error = r == null ? 'x' : null; });
    widget.onChanged?.call();
  }

  bool _isDone(String key) => (((_ob?['steps'] as Map?) ?? const {})[key] as Map?)?['state'] == 'done';

  Future<void> _open(int i) async {
    await Navigator.of(context).push(MaterialPageRoute(builder: (_) => _StepPage(ctx: widget.ctx, index: i, isDone: _isDone)));
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    if (_error != null && _ob == null) return errorState(_l('تعذّر التحميل', 'Could not load'), _load);
    if (_ob == null) return const Center(child: CircularProgressIndicator());
    final p = progressOf(_ob);
    final firstOpen = kSetupSteps.indexWhere((s) => !_isDone(s.key));
    return RefreshIndicator(onRefresh: _load, child: ListView(padding: const EdgeInsets.all(16), children: [
      Container(
        padding: const EdgeInsets.all(18),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(24),
          gradient: LinearGradient(begin: AlignmentDirectional.topStart, end: AlignmentDirectional.bottomEnd, colors: p.complete ? const [Color(0xFF0E7C57), Color(0xFF16A06F)] : const [Color(0xFF14213D), Color(0xFF2C4170)]),
          boxShadow: [BoxShadow(color: const Color(0xFF14213D).withValues(alpha: 0.22), blurRadius: 22, offset: const Offset(0, 10))],
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            Expanded(child: Text(_l('اكتمل ${p.done} من ${p.total} خطوة', '${p.done} of ${p.total} steps done'), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 17, color: Colors.white))),
            if (!p.complete) Container(padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4), decoration: BoxDecoration(color: const Color(0xFFB08D57), borderRadius: BorderRadius.circular(20)), child: Text(_l('باقي ${p.left}', '${p.left} left'), style: const TextStyle(color: Color(0xFF14213D), fontWeight: FontWeight.w900, fontSize: 12.5))),
          ]),
          const SizedBox(height: 12),
          LinearProgressIndicator(value: p.done / p.total, minHeight: 8, borderRadius: BorderRadius.circular(8), color: const Color(0xFFD9B97F), backgroundColor: Colors.white.withValues(alpha: 0.18)),
          if (!p.complete && firstOpen >= 0) ...[
            const SizedBox(height: 14),
            FilledButton.icon(
              style: FilledButton.styleFrom(backgroundColor: const Color(0xFFB08D57), foregroundColor: const Color(0xFF14213D)),
              onPressed: () => _open(firstOpen), icon: const Icon(Icons.play_arrow_rounded), label: Text(_l('كمّل من «${_ar ? kSetupSteps[firstOpen].ar : kSetupSteps[firstOpen].en}»', 'Continue with «${kSetupSteps[firstOpen].en}»'))),
          ],
        ]),
      ),
      const SizedBox(height: 14),
      for (var i = 0; i < kSetupSteps.length; i++) Builder(builder: (context) {
        final done = _isDone(kSetupSteps[i].key), next = i == firstOpen;
        return Card(
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20), side: BorderSide(color: next ? const Color(0xFFB08D57) : const Color(0xFFDCE6F3), width: next ? 1.6 : 1)),
          child: ListTile(
            minVerticalPadding: 14,
            leading: CircleAvatar(radius: 21, backgroundColor: done ? const Color(0xFF10B981) : next ? const Color(0xFFB08D57) : const Color(0xFFEEF1F6), foregroundColor: done ? Colors.white : const Color(0xFF14213D), child: Icon(done ? Icons.check_rounded : kSetupSteps[i].icon, size: 22)),
            title: Text('${i + 1}. ${_ar ? kSetupSteps[i].ar : kSetupSteps[i].en}', style: TextStyle(fontWeight: FontWeight.w800, color: done ? const Color(0xFF5E6B80) : const Color(0xFF14213D))),
            subtitle: done ? Text(_l('تم', 'Done'), style: const TextStyle(color: Color(0xFF166B43), fontWeight: FontWeight.w700)) : next ? Text(_l('الخطوة التالية', 'Next step'), style: const TextStyle(color: Color(0xFF8A7440), fontWeight: FontWeight.w800)) : null,
            trailing: Icon(_ar ? Icons.chevron_left_rounded : Icons.chevron_right_rounded),
            onTap: () => _open(i),
          ),
        );
      }),
    ]));
  }
}

/// One step: its screen, with «السابق» and «حفظ والتالي» (marks the step done, then the next one; the last one returns to the list).
class _StepPage extends StatefulWidget {
  const _StepPage({required this.ctx, required this.index, required this.isDone});
  final Ctx ctx;
  final int index;
  final bool Function(String) isDone;
  @override
  State<_StepPage> createState() => _StepPageState();
}

class _StepPageState extends State<_StepPage> {
  bool _busy = false;
  SetupStep get _step => kSetupSteps[widget.index];

  Future<void> _saveNext() async {
    setState(() => _busy = true);
    // anything typed on the step is sent as the page closes (autosave); the step is then marked done
    final ok = await run(context, () async { await widget.ctx.api.patch('tenant/onboarding', {'steps': {_step.key: {'state': 'done'}}}); });
    if (!mounted) return;
    setState(() => _busy = false);
    if (!ok) return;
    final next = widget.index + 1;
    if (next >= kSetupSteps.length) {
      try { await widget.ctx.api.patch('tenant/onboarding', {'completed': true, 'dismissed': false}); } catch (_) {}
      if (mounted) { toast(context, _l('اكتملت أهم إعدادات موقعك ✓', 'Your key site settings are complete ✓')); Navigator.of(context).pop(); }
      return;
    }
    Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => _StepPage(ctx: widget.ctx, index: next, isDone: widget.isDone)));
  }

  @override
  Widget build(BuildContext context) {
    final last = widget.index == kSetupSteps.length - 1;
    return Scaffold(
      appBar: AppBar(
        title: Text('${widget.index + 1}/${kSetupSteps.length} · ${_ar ? _step.ar : _step.en}'),
        bottom: PreferredSize(preferredSize: const Size.fromHeight(4), child: LinearProgressIndicator(value: (widget.index + 1) / kSetupSteps.length, minHeight: 4, color: const Color(0xFFB08D57), backgroundColor: const Color(0xFFDCE6F3))),
      ),
      body: _step.build(widget.ctx),
      bottomNavigationBar: SafeArea(child: Padding(padding: const EdgeInsets.fromLTRB(12, 6, 12, 10), child: Row(children: [
        if (widget.index > 0) OutlinedButton(
          onPressed: _busy ? null : () => Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => _StepPage(ctx: widget.ctx, index: widget.index - 1, isDone: widget.isDone))),
          style: OutlinedButton.styleFrom(minimumSize: const Size(0, 50)), child: Text(_l('السابق', 'Previous')),
        ),
        const SizedBox(width: 10),
        Expanded(child: FilledButton(onPressed: _busy ? null : _saveNext, style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(50)), child: _busy ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : Text(last ? _l('حفظ والذهاب للرئيسية', 'Save and go home') : _l('حفظ والتالي', 'Save and next'), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)))),
      ]))),
    );
  }
}

/// «أهم إعدادات الموقع» identity step: office name, title, headline and bio; saved as you type.
class _IdentityStep extends StatelessWidget {
  const _IdentityStep({required this.ctx});
  final Ctx ctx;
  @override
  Widget build(BuildContext context) => ProfileAutosave(ctx: ctx, builder: (c, s) => ListView(padding: const EdgeInsets.all(16), children: [
        SavedChip(s),
        for (final f in const [('displayName', 'اسمك أو اسم المكتب', 'Your name or the office name', 1), ('title', 'اللقب (مثال: المحامي)', 'Title (e.g. Attorney)', 1), ('headline', 'جملة تعريفية', 'Headline', 1), ('bio', 'نبذة عنك', 'About you', 5)])
          Padding(padding: const EdgeInsets.only(bottom: 12), child: TextFormField(
            initialValue: '${s.values[f.$1] ?? ''}',
            minLines: f.$4,
            maxLines: f.$4 == 1 ? 1 : 8,
            onChanged: (v) => s.set(f.$1, v),
            decoration: InputDecoration(labelText: _ar ? f.$2 : f.$3),
          )),
      ]));
}
