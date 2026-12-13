import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:platform_core/platform_core.dart';

import 'office_app.dart';
import 'common.dart';
import 'forms.dart' show confirm;
import 'lawyer_panel.dart';
import 'notify.dart';

bool get _ar => AppLocale.isAr;
String _l(String ar, String en) => _ar ? ar : en;

// ============================================================================================ autosave

enum SaveState { idle, saving, saved, error }

/// Settings that save themselves: a switch or dropdown is sent at once, typing a moment after the last key, and anything waiting is sent when the screen closes.
class AutoSaver extends ChangeNotifier {
  AutoSaver(this.api, this.path, [Map<String, dynamic>? initial, this.put = false]) : values = Map<String, dynamic>.from(initial ?? {});
  final bool put;
  final ApiClient api;
  final String path;
  final Map<String, dynamic> values;
  final Map<String, dynamic> _pending = {};
  SaveState state = SaveState.idle;
  Object? error;
  Timer? _timer;
  bool _busy = false, _disposed = false;

  void set(String key, dynamic v, {bool now = false}) {
    values[key] = v;
    _pending[key] = v;
    state = SaveState.idle;
    notifyListeners();
    _timer?.cancel();
    _timer = Timer(now ? Duration.zero : const Duration(milliseconds: 700), flush);
  }

  Future<void> flush() async {
    _timer?.cancel();
    if (_busy || _pending.isEmpty) return;
    _busy = true;
    final body = Map<String, dynamic>.from(_pending);
    _pending.clear();
    state = SaveState.saving;
    if (!_disposed) notifyListeners();
    try {
      if (put) { await api.put(path, {...values}); } else { await api.patch(path, body); }
      state = SaveState.saved;
      error = null;
    } catch (e) {
      _pending.addAll({...body, ..._pending});
      state = SaveState.error;
      error = e;
    }
    _busy = false;
    if (!_disposed) notifyListeners();
    if (state == SaveState.saved && _pending.isNotEmpty) _timer = Timer(const Duration(milliseconds: 300), flush);
  }

  @override
  void dispose() {
    _disposed = true;
    _timer?.cancel();
    if (_pending.isNotEmpty) { unawaited(api.patch(path, Map<String, dynamic>.from(_pending)).then((_) {}, onError: (_) {})); }
    super.dispose();
  }
}

class SavedChip extends StatelessWidget {
  const SavedChip(this.saver, {super.key});
  final AutoSaver saver;
  @override
  Widget build(BuildContext context) {
    final st = saver.state;
    if (st == SaveState.idle) return const SizedBox(height: 26);
    final err = st == SaveState.error;
    final c = err ? const Color(0xFFB42318) : st == SaveState.saved ? const Color(0xFF1E9E5A) : const Color(0xFF55677A);
    return Align(alignment: AlignmentDirectional.centerEnd, child: Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(color: c.withValues(alpha: .12), borderRadius: BorderRadius.circular(20)),
      child: Text(err ? _l('لم يُحفظ. تأكد من الاتصال', 'Not saved. Check the connection') : st == SaveState.saving ? _l('جارٍ الحفظ…', 'Saving…') : '✓ ${_l('تم الحفظ', 'Saved')}', style: TextStyle(color: c, fontWeight: FontWeight.w800, fontSize: 12)),
    ));
  }
}

/// Loads `lawyer/profile` once and gives its fields to [builder] together with an [AutoSaver] for them.
class ProfileAutosave extends StatefulWidget {
  const ProfileAutosave({super.key, required this.ctx, required this.builder});
  final Ctx ctx;
  final Widget Function(BuildContext, AutoSaver) builder;
  @override
  State<ProfileAutosave> createState() => _ProfileAutosaveState();
}

class _ProfileAutosaveState extends State<ProfileAutosave> {
  AutoSaver? _s;
  Object? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final p = Map<String, dynamic>.from(await widget.ctx.api.get('lawyer/profile') as Map);
      if (mounted) setState(() { _s = AutoSaver(widget.ctx.api, 'lawyer/profile', p); _error = null; });
    } catch (e) { if (mounted) setState(() => _error = e); }
  }

  @override
  void dispose() { _s?.dispose(); super.dispose(); }

  @override
  Widget build(BuildContext context) {
    if (_error != null) return errorState(_error!, _load);
    final s = _s;
    if (s == null) return const Center(child: CircularProgressIndicator());
    return ListenableBuilder(listenable: s, builder: (c, _) => widget.builder(c, s));
  }
}

Widget _switch(AutoSaver s, String key, String title, String hint, {bool enabled = true}) => Container(
      margin: const EdgeInsets.only(bottom: 10),
      decoration: BoxDecoration(color: const Color(0x0A000000), borderRadius: BorderRadius.circular(14)),
      child: Material(type: MaterialType.transparency, child: SwitchListTile(value: s.values[key] == true, onChanged: enabled ? (v) => s.set(key, v, now: true) : null, title: Text(title, style: const TextStyle(fontWeight: FontWeight.w800)), subtitle: Text(hint, style: const TextStyle(fontSize: 12.5)))),
    );

Widget _num(AutoSaver s, String key, String label, {String? hint, bool enabled = true}) => Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: TextFormField(
        initialValue: s.values[key] == null ? '' : '${s.values[key]}',
        enabled: enabled,
        keyboardType: TextInputType.number,
        textDirection: TextDirection.ltr,
        inputFormatters: [FilteringTextInputFormatter.digitsOnly],
        onChanged: (v) => s.set(key, v.isEmpty ? null : int.tryParse(v)),
        decoration: InputDecoration(labelText: label, helperText: hint),
      ),
    );

// ============================================================================================ booking settings

/// «إعدادات الحجز»: online booking, auto-confirm, who may book (identity check by WhatsApp code) and the booking rules. Everything saves by itself.
class BookingSettings extends StatelessWidget {
  const BookingSettings({super.key, required this.ctx});
  final Ctx ctx;
  @override
  Widget build(BuildContext context) {
    final write = ctx.canWrite('settings');
    return ProfileAutosave(ctx: ctx, builder: (c, s) => FutureBuilder<bool>(
      future: officeLinked(ctx),
      builder: (c, snap) {
        final linked = snap.data ?? true;
        final otp = s.values['requireBookingOtp'] == true && linked;
        return ListView(padding: const EdgeInsets.all(16), children: [
          SavedChip(s),
          _switch(s, 'bookingEnabled', _l('العملاء يمكنهم الحجز من موقعي', 'Clients can book on my website'), _l('عند الإيقاف: يظهر رقمك بدلًا من الحجز.', 'Off: your phone is shown instead.'), enabled: write),
          _switch(s, 'autoApprove', _l('تأكيد الحجوزات تلقائيًا', 'Confirm bookings automatically'), _l('عند الإيقاف: كل طلب ينتظر موافقتك.', 'Off: every request waits for your approval.'), enabled: write),
          Container(
            margin: const EdgeInsets.only(bottom: 10),
            decoration: BoxDecoration(color: otp ? const Color(0x1A1E9E5A) : const Color(0x0A000000), borderRadius: BorderRadius.circular(14), border: otp ? Border.all(color: const Color(0xFF1E9E5A)) : null),
            child: Column(children: [
              Material(type: MaterialType.transparency, child: SwitchListTile(
                value: otp,
                onChanged: write && linked ? (v) => s.set('requireBookingOtp', v, now: true) : null,
                secondary: const Icon(Icons.verified_user_rounded, color: Color(0xFF1E9E5A)),
                title: Text(_l('التأكد من هوية صاحب الحجز', 'Confirm who is booking'), style: const TextStyle(fontWeight: FontWeight.w800)),
                subtitle: Text(_l('هيوصل العميل كود على واتساب من رقمك، ومش هيقدر يحجز إلا بعد ما يكتبه.', "A code goes to the client's WhatsApp from your number. They can book only after typing it."), style: const TextStyle(fontSize: 12.5)),
              )),
              if (!linked) Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 12), child: Text(_l('اربط واتساب مكتبك الأول (إعدادات وربط الواتساب) علشان الكود يتبعت من رقمك.', 'Link your office WhatsApp first (WhatsApp settings) so the code goes out from your number.'), style: const TextStyle(color: Color(0xFFB45309), fontWeight: FontWeight.w700))),
              if (otp) Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 12), child: Text(_l('العميل هيشوف: «هنبعتلك كود على الرقم ده».', 'Clients see: «We will send a code to this number.»'), style: const TextStyle(color: Color(0xFF0B5D34)))),
            ]),
          ),
          const SizedBox(height: 6),
          _num(s, 'bufferMinutes', _l('استراحة بين الجلسات (دقيقة)', 'Break between sessions (min)'), enabled: write),
          _num(s, 'minNoticeHours', _l('الحجز قبلها بـ (ساعات)', 'Book at least (hours ahead)'), enabled: write),
          _num(s, 'maxDaysAhead', _l('حتى (أيام مقدمًا)', 'Up to (days ahead)'), enabled: write),
          _num(s, 'maxPerDay', _l('أقصى جلسات في اليوم (اختياري)', 'Max sessions a day (optional)'), enabled: write),
        ]);
      },
    ));
  }
}

// ============================================================================================ WhatsApp settings

/// «إعدادات وربط الواتساب»: link the office number, the daily report, the messages to clients and the reminders: one place.
class WhatsAppSettings extends StatelessWidget {
  const WhatsAppSettings({super.key, required this.ctx});
  final Ctx ctx;
  @override
  Widget build(BuildContext context) {
    final write = ctx.canWrite('whatsapp');
    return ProfileAutosave(ctx: ctx, builder: (c, s) => ListView(padding: const EdgeInsets.all(16), children: [
      Container(
        padding: const EdgeInsets.all(14),
        margin: const EdgeInsets.only(bottom: 12),
        decoration: BoxDecoration(gradient: const LinearGradient(colors: [Color(0xFF10B981), Color(0xFF047857)]), borderRadius: BorderRadius.circular(18)),
        child: Text(_l('اربط واتساب الخاص بك: يفكّرك بمواعيدك، ويبعت لموكليك أي تحديثات تلقائيًا من رقمك، ومجانًا ١٠٠٪.', 'Link your WhatsApp: it reminds you of your appointments and sends your clients updates from your own number, 100% free.'), style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, height: 1.5)),
      ),
      if (write) LawyerWhatsAppCard(ctx: ctx),
      const SizedBox(height: 8),
      SavedChip(s),
      Text(_l('رسائل للموكلين', 'Messages to clients'), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16)),
      const SizedBox(height: 4),
      Text(_l('جميع هذه الإشعارات مجانية ١٠٠٪، وتخرج من رقم مكتبك.', 'All these notifications are 100% free and go out from your office number.'), style: const TextStyle(color: Color(0xFF55677A), fontSize: 12.5)),
      const SizedBox(height: 8),
      _switch(s, 'waBookingMessages', _l('رسائل الحجز', 'Booking messages'), _l('استلام الطلب، التأكيد، تغيير الموعد، الرفض، وتذكير قبل الموعد.', 'Received, confirmed, moved, refused, and a reminder before the session.'), enabled: write),
      _switch(s, 'waHearingReminders', _l('تذكير الجلسات', 'Hearing reminders'), _l('يذكّر الموكل قبل جلسته.', 'Reminds the client before the hearing.'), enabled: write),
      _switch(s, 'waReviewRequests', _l('طلب تقييم جوجل', 'Google review request'), _l('عند كسب القضية يصل الموكل رابط تقييمك.', 'When a case is won the client gets your review link.'), enabled: write),
      const SizedBox(height: 8),
      Text(_l('التذكيرات', 'Reminders'), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16)),
      const SizedBox(height: 8),
      Container(padding: const EdgeInsets.all(12), margin: const EdgeInsets.only(bottom: 10), decoration: BoxDecoration(color: const Color(0x0A000000), borderRadius: BorderRadius.circular(12)), child: Text(_l('يصلك دائمًا إشعار قبل كل جلسة وموعد وملاحظة بساعة.', 'You always get a push one hour before every session, hearing and timed note.'))),
      _num(s, 'reminderDaysBefore', _l('ذكّرني قبل الجلسات (أيام، 0 = إيقاف)', 'Remind me before hearings (days, 0 = off)'), enabled: write),
      _switch(s, 'dailyDigest', _l('ملخص مسائي لأجندة الغد', 'Evening digest of tomorrow'), _l('الساعة 8 مساءً: جلسات ومواعيد الغد في رسالة واحدة.', "At 8 pm: tomorrow's hearings and sessions in one message."), enabled: write),
    ]));
  }
}

// ============================================================================================ client messages

/// «رسائل الموكلين»: conversations with the clients who use the office app; open one to read and answer.
class LawyerMessages extends StatelessWidget {
  const LawyerMessages({super.key, required this.ctx});
  final Ctx ctx;
  @override
  Widget build(BuildContext context) => Async<List<dynamic>>(
        load: () async => ((await ctx.api.get('lawyer/messages')) as Map)['items'] as List<dynamic>,
        builder: (c, list, reload) {
          final items = list.map((e) => Map<String, dynamic>.from(e as Map)).toList();
          if (items.isEmpty) return emptyState(_l('لا توجد رسائل من الموكلين بعد', 'No client messages yet'), icon: Icons.forum_outlined);
          return RefreshIndicator(onRefresh: reload, child: ListView(padding: const EdgeInsets.all(16), children: [
            for (final m in items) Card(child: ListTile(
              leading: const CircleAvatar(child: Icon(Icons.person_rounded)),
              title: Text('${m['name'] ?? ''}', style: TextStyle(fontWeight: (m['unread'] as num? ?? 0) == 0 ? FontWeight.w700 : FontWeight.w900)),
              subtitle: Text('${m['lastSender'] == 'OFFICE' ? '${_l('أنت', 'You')}: ' : ''}${m['lastBody'] ?? ''}', maxLines: 2, overflow: TextOverflow.ellipsis),
              trailing: (m['unread'] as num? ?? 0) > 0 ? Badge(label: Text('${m['unread']}')) : Text(fmtDate('${m['lastAt'] ?? ''}'), style: const TextStyle(fontSize: 12, color: Color(0xFF55677A))),
              onTap: () async {
                final id = m['clientId'];
                if (id == null) return;
                await Navigator.of(c).push(MaterialPageRoute(builder: (_) => ClientThread(ctx: ctx, clientId: '$id', name: '${m['name'] ?? ''}')));
                await reload();
              },
            )),
          ]));
        },
      );
}

class ClientThread extends StatefulWidget {
  const ClientThread({super.key, required this.ctx, required this.clientId, required this.name});
  final Ctx ctx;
  final String clientId, name;
  @override
  State<ClientThread> createState() => _ClientThreadState();
}

class _ClientThreadState extends State<ClientThread> {
  List<Map<String, dynamic>> _items = const [];
  Object? _error;
  final _text = TextEditingController();
  bool _sending = false;

  @override
  void initState() { super.initState(); _load(); }

  @override
  void dispose() { _text.dispose(); super.dispose(); }

  Future<void> _load() async {
    try {
      final r = await widget.ctx.api.get('lawyer/clients/${widget.clientId}/messages');
      final list = (r is Map ? r['data'] : r) as List? ?? const [];
      if (mounted) setState(() { _items = list.map((e) => Map<String, dynamic>.from(e as Map)).toList(); _error = null; });
    } catch (e) { if (mounted) setState(() => _error = e); }
  }

  Future<void> _send() async {
    final body = _text.text.trim();
    if (body.isEmpty || _sending) return;
    setState(() => _sending = true);
    final ok = await run(context, () => widget.ctx.api.post('lawyer/clients/${widget.clientId}/messages', {'body': body}));
    if (!mounted) return;
    setState(() => _sending = false);
    if (ok) { _text.clear(); await _load(); }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(widget.name)),
        body: Column(children: [
          Expanded(child: _error != null ? errorState(_error!, _load) : ListView(reverse: true, padding: const EdgeInsets.all(14), children: [
            for (final m in _items.reversed) Align(
              alignment: m['sender'] == 'CLIENT' ? AlignmentDirectional.centerStart : AlignmentDirectional.centerEnd,
              child: Container(
                margin: const EdgeInsets.symmetric(vertical: 4),
                padding: const EdgeInsets.all(10),
                constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * .78),
                decoration: BoxDecoration(color: m['sender'] == 'CLIENT' ? const Color(0x14000000) : const Color(0x2214213D), borderRadius: BorderRadius.circular(14)),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text('${m['body'] ?? ''}'), const SizedBox(height: 3), Text(fmtDate('${m['createdAt'] ?? ''}'), style: const TextStyle(fontSize: 12, color: Color(0xFF55677A)))]),
              ),
            ),
          ])),
          SafeArea(child: Padding(padding: const EdgeInsets.fromLTRB(10, 4, 10, 8), child: Row(children: [
            Expanded(child: TextField(controller: _text, minLines: 1, maxLines: 4, decoration: InputDecoration(hintText: _l('اكتب ردك…', 'Write your reply…')))),
            IconButton.filled(onPressed: _sending ? null : _send, icon: const Icon(Icons.send_rounded)),
          ]))),
        ]),
      );
}

// ============================================================================================ social + assistant

/// «السوشيال والمساعد»: Facebook / Instagram pages, the free menu assistant (WhatsApp, Messenger, Instagram), fixed replies to comments, the post library, and chats waiting for the lawyer.
/// Linking a page needs a Meta login in the browser, so that one button opens the office's website screen; everything else is here.
class LawyerChannels extends StatelessWidget {
  const LawyerChannels({super.key, required this.ctx});
  final Ctx ctx;
  @override
  Widget build(BuildContext context) {
    final write = ctx.canWrite('channels');
    final posts = !OfficeApp.free;   // the office apps do not post ready-made posts and reels
    return DefaultTabController(length: posts ? 4 : 3, child: Column(children: [
      TabBar(isScrollable: true, tabs: [Tab(text: _l('الصفحات', 'Pages')), Tab(text: _l('المساعد', 'Assistant')), Tab(text: _l('التعليقات', 'Comments')), if (posts) Tab(text: _l('منشورات جاهزة', 'Ready posts'))]),
      Expanded(child: TabBarView(children: [_Pages(ctx: ctx, write: write), _Assistant(ctx: ctx, write: write), _Comments(ctx: ctx, write: write), if (posts) _Library(ctx: ctx, write: write)])),
    ]));
  }
}

class _Pages extends StatelessWidget {
  const _Pages({required this.ctx, required this.write});
  final Ctx ctx;
  final bool write;
  @override
  Widget build(BuildContext context) => Async<Map<String, dynamic>>(
        load: () async => Map<String, dynamic>.from(await ctx.api.get('lawyer/social/channels') as Map),
        builder: (c, d, reload) {
          final list = ((d['channels'] as List?) ?? const []).map((e) => Map<String, dynamic>.from(e as Map)).where((x) => x['platform'] == 'FACEBOOK' || x['platform'] == 'INSTAGRAM').toList();
          return RefreshIndicator(onRefresh: reload, child: ListView(padding: const EdgeInsets.all(16), children: [
            Container(padding: const EdgeInsets.all(14), margin: const EdgeInsets.only(bottom: 12), decoration: BoxDecoration(gradient: const LinearGradient(colors: [Color(0xFF6366F1), Color(0xFF6D28D9)]), borderRadius: BorderRadius.circular(18)),
                child: Text(_l('اربط صفحاتك: رد تلقائي على الكومنتات ورسائل واتساب وفيسبوك وإنستجرام، وبوستات يومية — مجانًا ١٠٠٪.', 'Link your pages: automatic replies to comments and messages, and daily posts — 100% free.'), style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, height: 1.5))),
            if (write) FilledButton.icon(
              onPressed: d['loginAvailable'] == false ? null : () async {
                String? url;
                if (await run(c, () async { url = '${((await ctx.api.post('lawyer/social/meta/start', {})) as Map)['url'] ?? ''}'; }) && (url ?? '').isNotEmpty) await launch(url!);
              },
              icon: const Icon(Icons.link_rounded),
              label: Text(_l('اربط فيسبوك / إنستجرام (يفتح في المتصفح)', 'Link Facebook / Instagram (opens in the browser)')),
              style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)),
            ),
            const SizedBox(height: 4),
            Text(_l('سجّل دخولك في المتصفح مرة واحدة، اختر صفحتك، وارجع للتطبيق واسحب للتحديث.', 'Sign in once in the browser, pick your page, then come back and pull to refresh.'), style: const TextStyle(color: Color(0xFF55677A), fontSize: 12.5)),
            const SizedBox(height: 10),
            if (list.isEmpty) emptyState(_l('لا توجد صفحات مربوطة', 'No pages linked'), icon: Icons.hub_outlined),
            for (final ch in list) Card(child: ListTile(
              leading: Icon(ch['platform'] == 'FACEBOOK' ? Icons.facebook_rounded : Icons.camera_alt_rounded, color: const Color(0xFF6366F1)),
              title: Text('${ch['name'] ?? ch['platform']}', style: const TextStyle(fontWeight: FontWeight.w800)),
              subtitle: Text('${ch['platform']}'),
              trailing: write ? IconButton(tooltip: AppLocale.isAr ? 'فصل' : 'Disconnect', icon: const Icon(Icons.link_off_rounded, color: Color(0xFFD14343)), onPressed: () async { if (await confirm(c, _l('فصل هذه الصفحة؟', 'Disconnect this page?'), danger: true) && c.mounted && await run(c, () => ctx.api.delete('lawyer/social/channels/${ch['id']}'))) await reload(); }) : null,
            )),
          ]));
        },
      );
}

class _Assistant extends StatelessWidget {
  const _Assistant({required this.ctx, required this.write});
  final Ctx ctx;
  final bool write;
  @override
  Widget build(BuildContext context) => ProfileAutosave(ctx: ctx, builder: (c, s) => ListView(padding: const EdgeInsets.all(16), children: [
        SavedChip(s),
        Text(_l('المساعد الآلي (مجاني، بدون ذكاء اصطناعي)', 'Menu assistant (free, no AI)'), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16)),
        const SizedBox(height: 4),
        Text(_l('يرد على العملاء باختيارات مرقّمة: حجز استشارة، متابعة حجز أو قضية، العنوان والمواعيد، المجالات والأتعاب، أو التحدث مع المحامي.', 'Replies with numbered choices: book, follow a booking or case, address and hours, areas and fees, or talk to the lawyer.'), style: const TextStyle(color: Color(0xFF55677A), fontSize: 12.5)),
        const SizedBox(height: 10),
        _switch(s, 'botMeta', _l('على فيسبوك وإنستجرام', 'On Facebook and Instagram'), _l('يرد على رسائل صفحاتك.', 'Answers your pages\' messages.'), enabled: write),
        _switch(s, 'botWhatsapp', _l('على واتساب', 'On WhatsApp'), _l('يرد على رسائل واتساب مكتبك.', 'Answers your office WhatsApp messages.'), enabled: write),
        TextFormField(initialValue: '${s.values['botWelcome'] ?? ''}', maxLength: 300, minLines: 2, maxLines: 4, enabled: write, onChanged: (v) => s.set('botWelcome', v), decoration: InputDecoration(labelText: _l('سطر ترحيب إضافي', 'Extra welcome line'))),
        const SizedBox(height: 8),
        Text(_l('محادثات تنتظرك', 'Chats waiting for you'), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16)),
        Async<List<dynamic>>(
          load: () async => (await ctx.api.get('lawyer/bot/handoffs')) as List<dynamic>,
          builder: (c, list, reload) {
            if (list.isEmpty) return Padding(padding: const EdgeInsets.all(12), child: Text(_l('لا توجد محادثات تنتظر ردك ✓', 'No chats waiting ✓')));
            return Column(children: [for (final h0 in list) Builder(builder: (c) { final h = Map<String, dynamic>.from(h0 as Map); return Card(child: ListTile(
              leading: Icon(h['channel'] == 'WHATSAPP' ? Icons.chat_rounded : Icons.forum_rounded, color: const Color(0xFF1E9E5A)),
              title: Text('${h['name'] ?? (h['channel'] == 'WHATSAPP' ? '+${h['userKey']}' : h['channel'])}', style: const TextStyle(fontWeight: FontWeight.w800)),
              subtitle: Text(fmtDate('${h['handedOffAt']}')),
              trailing: Wrap(children: [
                if (h['channel'] == 'WHATSAPP') IconButton(tooltip: AppLocale.isAr ? 'فتح' : 'Open', icon: const Icon(Icons.open_in_new_rounded), onPressed: () => whatsapp('${h['userKey']}')),
                if (write) TextButton(onPressed: () async { if (await run(c, () => ctx.api.post('lawyer/bot/handoffs/resume', {'channel': h['channel'], 'userKey': h['userKey']}))) await reload(); }, child: Text(_l('أعد البوت', 'Resume bot'))),
              ]),
            )); })]);
          },
        ),
      ]));
}

class _Comments extends StatefulWidget {
  const _Comments({required this.ctx, required this.write});
  final Ctx ctx;
  final bool write;
  @override
  State<_Comments> createState() => _CommentsState();
}

class _CommentsState extends State<_Comments> {
  AutoSaver? _s;
  Object? _error;

  @override
  void initState() { super.initState(); _load(); }

  Future<void> _load() async {
    try {
      final d = Map<String, dynamic>.from(await widget.ctx.api.get('lawyer/social/comments/settings') as Map);
      d['publicReply'] = d['publicReply'] == 'STAMP' ? 'STAMP' : 'OFF';
      if (mounted) setState(() => _s = AutoSaver(widget.ctx.api, 'lawyer/social/comments/settings', d, true));
    } catch (e) { if (mounted) setState(() => _error = e); }
  }

  @override
  void dispose() { _s?.dispose(); super.dispose(); }

  @override
  Widget build(BuildContext context) {
    if (_error != null) return errorState(_error!, _load);
    final s = _s;
    if (s == null) return const Center(child: CircularProgressIndicator());
    return ListenableBuilder(listenable: s, builder: (c, _) => ListView(padding: const EdgeInsets.all(16), children: [
      SavedChip(s),
      Text(_l('نصوص ثابتة فقط، بدون تكلفة.', 'Fixed texts only, no cost.'), style: const TextStyle(color: Color(0xFF55677A))),
      const SizedBox(height: 10),
      Container(decoration: BoxDecoration(color: const Color(0x0A000000), borderRadius: BorderRadius.circular(14)), child: Material(type: MaterialType.transparency, child: SwitchListTile(value: s.values['publicReply'] == 'STAMP', onChanged: widget.write ? (v) => s.set('publicReply', v ? 'STAMP' : 'OFF', now: true) : null, title: Text(_l('رد علني على التعليق', 'Public reply to comments'), style: const TextStyle(fontWeight: FontWeight.w800))))),
      if (s.values['publicReply'] == 'STAMP') Padding(padding: const EdgeInsets.only(top: 10), child: TextFormField(initialValue: '${s.values['stampText'] ?? ''}', maxLength: 300, enabled: widget.write, onChanged: (v) => s.set('stampText', v), decoration: InputDecoration(labelText: _l('نص الرد', 'Reply text')))),
      const SizedBox(height: 8),
      Container(decoration: BoxDecoration(color: const Color(0x0A000000), borderRadius: BorderRadius.circular(14)), child: Material(type: MaterialType.transparency, child: SwitchListTile(value: s.values['dmEnabled'] == true, onChanged: widget.write ? (v) => s.set('dmEnabled', v, now: true) : null, title: Text(_l('رسالة خاصة لمن علّق', 'Private message to commenters'), style: const TextStyle(fontWeight: FontWeight.w800))))),
    ]));
  }
}

class _Library extends StatelessWidget {
  const _Library({required this.ctx, required this.write});
  final Ctx ctx;
  final bool write;
  String _src(Object? p) { final v = '${p ?? ''}'; return v.startsWith('/') ? 'https://${ctx.host}${v.replaceFirst('/api/bff/', '/api/v1/')}' : v; }
  @override
  Widget build(BuildContext context) => ProfileAutosave(ctx: ctx, builder: (c, s) => Async<Map<String, dynamic>>(
        load: () async => Map<String, dynamic>.from(await ctx.api.get('lawyer/social/library') as Map),
        builder: (c, lib, reload) {
          final items = ((lib['items'] as List?) ?? const []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
          final posts = ((lib['posts'] as List?) ?? const []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
          return RefreshIndicator(onRefresh: reload, child: ListView(padding: const EdgeInsets.all(16), children: [
            SavedChip(s),
            Text(_l('منشور توعية قانونية كل يوم وريلز كل أسبوع على صفحتك باسمك ورقمك ورابط الحجز. تُصنع مرة واحدة لكل المكاتب: بدون تكلفة عليك.', 'A legal-awareness post every day and a reel every week on your page with your name, number and booking link. Made once for every office: no cost to you.')),
            const SizedBox(height: 10),
            _switch(s, 'postLibrary', _l('انشر لي المنشورات الجاهزة', 'Post the ready-made posts for me'), _l('تحتاج صفحة فيسبوك أو إنستجرام مربوطة.', 'Needs a linked Facebook or Instagram page.'), enabled: write),
            if (lib['connected'] == false) Container(margin: const EdgeInsets.only(top: 8), padding: const EdgeInsets.all(12), decoration: BoxDecoration(color: const Color(0x22F59E0B), borderRadius: BorderRadius.circular(12)), child: Text(_l('اربط صفحة فيسبوك أو إنستجرام أولًا من تبويب «الصفحات».', 'Link a Facebook or Instagram page first from the «Pages» tab.'))),
            if ('${lib['signature'] ?? ''}'.trim().isNotEmpty) ...[
              const SizedBox(height: 12),
              Text(_l('التوقيع الذي يُضاف تحت كل منشور', 'The signature added under every post'), style: const TextStyle(fontWeight: FontWeight.w800)),
              Container(margin: const EdgeInsets.only(top: 4), padding: const EdgeInsets.all(12), decoration: BoxDecoration(color: const Color(0xFFF4F6F9), borderRadius: BorderRadius.circular(12)), child: Text('${lib['signature']}'.trim())),
            ],
            const SizedBox(height: 14),
            Text(_l('المنشورات الجاهزة (${items.length})', 'Ready posts (${items.length})'), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 15)),
            const SizedBox(height: 8),
            GridView.count(crossAxisCount: 2, shrinkWrap: true, physics: const NeverScrollableScrollPhysics(), mainAxisSpacing: 8, crossAxisSpacing: 8, childAspectRatio: .62, children: [
              for (final i in items) Card(clipBehavior: Clip.antiAlias, margin: EdgeInsets.zero, child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                AspectRatio(aspectRatio: 4 / 5, child: '${i['imagePath'] ?? ''}'.isEmpty ? Container(color: const Color(0xFFE8EEF4), child: const Icon(Icons.movie_rounded)) : Stack(fit: StackFit.expand, children: [
                  Image.network(_src(i['imagePath']), fit: BoxFit.cover, errorBuilder: (_, __, ___) => const Icon(Icons.image_not_supported_outlined)),
                  if (i['videoPath'] != null) const Center(child: Icon(Icons.play_circle_fill_rounded, size: 42, color: Colors.white)),
                ])),
                Padding(padding: const EdgeInsets.all(8), child: Text('${i['kind'] == 'REEL' ? _l('ريلز', 'Reel') : _l('منشور', 'Post')} ${i['seq']} · ${'${i['caption'] ?? ''}'.split('\n').first}', maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12))),
              ])),
            ]),
            const SizedBox(height: 14),
            Text(_l('ما نُشر على صفحتك', 'What was posted on your page'), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 15)),
            if (posts.isEmpty) Padding(padding: const EdgeInsets.all(12), child: Text(_l('لم يُنشر شيء بعد', 'Nothing posted yet'), style: const TextStyle(color: Color(0xFF55677A)))),
            for (final x in posts) Card(child: ListTile(
              title: Text('${x['kind'] == 'REEL' ? _l('ريلز', 'Reel') : _l('منشور', 'Post')} ${x['seq']}', style: const TextStyle(fontWeight: FontWeight.w800)),
              subtitle: Text(fmtDate('${x['postedAt'] ?? x['scheduledAt'] ?? ''}')),
              trailing: StatusPill('${x['status']}'),
            )),
          ]));
        },
      ));
}
