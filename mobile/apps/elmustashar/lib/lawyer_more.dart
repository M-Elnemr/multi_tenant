import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:open_filex/open_filex.dart';
import 'package:path_provider/path_provider.dart';
import 'package:platform_core/platform_core.dart';
import 'package:printing/printing.dart';

import 'common.dart';
import 'forms.dart';
import 'office_app.dart';

// Screens the website gained after the first app release: the office inbox, inquiries, expenses, the office's lawyers (and who works on what),
// receipts and fee invoices, and opening private documents inside the app. Same API and same rules as the website.

bool get _ar => AppLocale.isAr;
String _l(String ar, String en) => _ar ? ar : en;
List<Map<String, dynamic>> _maps(dynamic v) => ((v as List?) ?? const []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
String _no(Object? n) => '\u2066#$n\u2069';

// ======================================================================================= documents

/// Opens a private file (a case document) inside the app: it is downloaded with the signed-in session, then shown by the phone's own viewer.
Future<void> openDocument(BuildContext context, Ctx ctx, String url, String name) async {
  await run(context, () async {
    final path = url.replaceFirst(RegExp(r'^/api/(v1|bff)/'), '');
    final bytes = await ctx.api.getBytes(path);
    final dir = await getTemporaryDirectory();
    final safe = name.replaceAll(RegExp(r'[\\/:*?"<>|]'), '_');
    final ext = safe.contains('.') ? '' : (bytes.length > 4 && bytes[0] == 0x25 && bytes[1] == 0x50 ? '.pdf' : '.jpg');
    final f = File('${dir.path}/${DateTime.now().millisecondsSinceEpoch}_$safe$ext');
    await f.writeAsBytes(bytes, flush: true);
    final r = await OpenFilex.open(f.path);
    if (r.type != ResultType.done) throw ApiException(0, 'OPEN_FAILED', _l('لا يوجد تطبيق على الهاتف يفتح هذا الملف', 'No app on this phone can open this file'));
  });
}

// ======================================================================================= inbox

const _channelAr = {'WHATSAPP': 'واتساب', 'FACEBOOK': 'ماسنجر', 'INSTAGRAM': 'إنستجرام', 'WEB': 'الموقع'};
const _channelEn = {'WHATSAPP': 'WhatsApp', 'FACEBOOK': 'Messenger', 'INSTAGRAM': 'Instagram', 'WEB': 'Website'};
String channelName(Object? c) => (_ar ? _channelAr : _channelEn)['$c'] ?? '$c';
Widget channelIcon(Object? c, {double size = 20}) => switch ('$c') {
      'WHATSAPP' => Icon(Icons.chat_rounded, size: size, color: const Color(0xFF25D366)),
      'FACEBOOK' => Icon(Icons.facebook_rounded, size: size, color: const Color(0xFF1877F2)),
      'INSTAGRAM' => Icon(Icons.camera_alt_rounded, size: size, color: const Color(0xFFE1306C)),
      _ => Icon(Icons.language_rounded, size: size, color: const Color(0xFF14213D)),
    };

/// Every chat of the office on one screen: own WhatsApp, Messenger, Instagram and the website chat.
class LawyerInbox extends StatefulWidget {
  const LawyerInbox({super.key, required this.ctx});
  final Ctx ctx;
  @override
  State<LawyerInbox> createState() => _LawyerInboxState();
}

class _LawyerInboxState extends State<LawyerInbox> {
  String _filter = 'all', _channel = '', _q = '';
  bool _closed = false;
  Map<String, dynamic>? _data;
  Object? _error;
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _load();
    _timer = Timer.periodic(const Duration(seconds: 15), (_) => _load());
  }

  @override
  void dispose() { _timer?.cancel(); super.dispose(); }

  Future<void> _load() async {
    try {
      final r = await widget.ctx.api.get('lawyer/inbox/conversations', query: {'filter': _filter, if (_channel.isNotEmpty) 'channel': _channel, if (_q.trim().isNotEmpty) 'q': _q.trim(), if (_closed) 'closed': 'true'});
      if (mounted) setState(() { _data = Map<String, dynamic>.from(r as Map); _error = null; });
    } catch (e) { if (mounted && _data == null) setState(() => _error = e); }
  }

  void _set(VoidCallback f) { setState(() { f(); _data = null; }); _load(); }

  @override
  Widget build(BuildContext context) {
    final counts = Map<String, dynamic>.from((_data?['counts'] as Map?) ?? const {});
    final rows = _maps(_data?['data']);
    Widget chip(String label, bool on, VoidCallback tap, {Widget? icon}) => Padding(padding: const EdgeInsetsDirectional.only(end: 6), child: ChoiceChip(avatar: icon, label: Text(label), selected: on, onSelected: (_) => tap()));
    return Column(children: [
      SizedBox(height: 48, child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6), children: [
        chip(_l('الكل', 'All'), _filter == 'all', () => _set(() => _filter = 'all')),
        chip('${_l('تنتظر ردك', 'Needs you')}${(counts['needsPerson'] as num? ?? 0) > 0 ? ' (${counts['needsPerson']})' : ''}', _filter == 'needs', () => _set(() => _filter = 'needs')),
        chip('${_l('غير مقروءة', 'Unread')}${(counts['unread'] as num? ?? 0) > 0 ? ' (${counts['unread']})' : ''}', _filter == 'unread', () => _set(() => _filter = 'unread')),
        for (final c in const ['WHATSAPP', 'FACEBOOK', 'INSTAGRAM', 'WEB']) chip(channelName(c), _channel == c, () => _set(() => _channel = _channel == c ? '' : c), icon: channelIcon(c, size: 16)),
      ])),
      Padding(padding: const EdgeInsets.fromLTRB(12, 0, 12, 4), child: Row(children: [
        Expanded(child: TextField(decoration: InputDecoration(isDense: true, prefixIcon: const Icon(Icons.search_rounded), hintText: _l('ابحث بالاسم أو الرقم', 'Search by name or number')), onSubmitted: (v) => _set(() => _q = v))),
        const SizedBox(width: 6),
        FilterChip(label: Text(_l('المغلقة', 'Closed')), selected: _closed, onSelected: (v) => _set(() => _closed = v)),
      ])),
      Expanded(child: _error != null ? errorState(_error!, _load) : _data == null ? const Center(child: CircularProgressIndicator()) : RefreshIndicator(
        onRefresh: _load,
        child: rows.isEmpty ? ListView(children: [emptyState(_l('لا توجد محادثات بعد. ستظهر هنا فور أن يكتب أحد لمكتبك.', 'No chats yet. They appear here as soon as someone writes to your office.'), icon: Icons.forum_outlined)]) : ListView.separated(
          padding: const EdgeInsets.fromLTRB(12, 4, 12, 24),
          itemCount: rows.length,
          separatorBuilder: (_, __) => const SizedBox(height: 6),
          itemBuilder: (context, i) {
            final r = rows[i];
            final unread = r['unread'] == true;
            return Card(child: ListTile(
              leading: CircleAvatar(backgroundColor: const Color(0xFFF1F4F8), child: channelIcon(r['channel'])),
              title: Row(children: [
                Expanded(child: Text('${r['title']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontWeight: unread ? FontWeight.w900 : FontWeight.w700))),
                if (r['needsHuman'] == true) Container(margin: const EdgeInsetsDirectional.only(start: 6), padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2), decoration: BoxDecoration(color: const Color(0x33F59E0B), borderRadius: BorderRadius.circular(12)), child: Text(_l('تنتظر ردك', 'Needs you'), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: Color(0xFF92400E)))),
                if (unread) Container(margin: const EdgeInsetsDirectional.only(start: 6), width: 9, height: 9, decoration: const BoxDecoration(color: Color(0xFFEF4444), shape: BoxShape.circle)),
              ]),
              subtitle: Text('${r['lastRole'] == 'assistant' ? '↩ ' : ''}${r['lastText'] ?? ''}\n${fmtDate('${r['updatedAt']}')}', maxLines: 2, overflow: TextOverflow.ellipsis),
              isThreeLine: true,
              onTap: () async { await Navigator.of(context).push(MaterialPageRoute(builder: (_) => InboxThread(ctx: widget.ctx, id: '${r['id']}'))); _load(); },
            ));
          },
        ),
      )),
    ]);
  }
}

class InboxThread extends StatefulWidget {
  const InboxThread({super.key, required this.ctx, required this.id});
  final Ctx ctx;
  final String id;
  @override
  State<InboxThread> createState() => _InboxThreadState();
}

class _InboxThreadState extends State<InboxThread> {
  Map<String, dynamic>? _c;
  Object? _error;
  final _text = TextEditingController();
  final _scroll = ScrollController();
  bool _sending = false;
  Timer? _timer;
  int _count = 0;

  @override
  void initState() {
    super.initState();
    _load();
    _timer = Timer.periodic(const Duration(seconds: 8), (_) => _load());
  }

  @override
  void dispose() { _timer?.cancel(); _text.dispose(); _scroll.dispose(); super.dispose(); }

  Future<void> _load() async {
    try {
      final r = Map<String, dynamic>.from(await widget.ctx.api.get('lawyer/inbox/conversations/${widget.id}') as Map);
      if (!mounted) return;
      final n = _maps(r['messages']).length;
      setState(() { _c = r; _error = null; });
      if (n != _count) { _count = n; WidgetsBinding.instance.addPostFrameCallback((_) { if (_scroll.hasClients) _scroll.jumpTo(_scroll.position.maxScrollExtent); }); }
    } catch (e) { if (mounted && _c == null) setState(() => _error = e); }
  }

  Future<void> _send() async {
    final m = _text.text.trim();
    if (m.isEmpty) return;
    setState(() => _sending = true);
    try {
      final r = Map<String, dynamic>.from(await widget.ctx.api.post('lawyer/inbox/conversations/${widget.id}/reply', {'message': m}) as Map);
      _text.clear();
      await _load();
      if (mounted) toast(context, r['delivery'] == 'FAILED' ? '${r['note'] ?? _l('اتحفظت الرسالة لكن لم تصل على هذه القناة.', 'Saved, but it could not be delivered on that channel.')}' : _l('تم الإرسال', 'Sent'), isError: r['delivery'] == 'FAILED');
    } catch (e) {
      if (mounted) toast(context, errorText(e), isError: true);
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = _c;
    final write = widget.ctx.canWrite('inbox');
    if (c == null) return Scaffold(appBar: AppBar(), body: _error != null ? errorState(_error!, _load) : const Center(child: CircularProgressIndicator()));
    final phone = '${c['contactPhone'] ?? ''}';
    final closed = c['status'] == 'CLOSED';
    return Scaffold(
      appBar: AppBar(
        title: Row(children: [channelIcon(c['channel']), const SizedBox(width: 8), Expanded(child: Text('${c['title']}', overflow: TextOverflow.ellipsis))]),
        actions: [
          if (phone.isNotEmpty) IconButton(tooltip: AppLocale.isAr ? 'اتصال' : 'Call', onPressed: () => dial(phone), icon: const Icon(Icons.phone_rounded)),
          if (phone.isNotEmpty) IconButton(tooltip: AppLocale.isAr ? 'إرسال رسالة' : 'Message', onPressed: () => whatsapp(phone), icon: const Icon(Icons.chat_rounded, color: Color(0xFF25D366))),
          if (write) PopupMenuButton<String>(onSelected: (v) async {
            if (v == 'close') { if (await run(context, () => widget.ctx.api.post('lawyer/inbox/conversations/${widget.id}/status', {'closed': !closed}))) await _load(); }
            if (v == 'assistant' && context.mounted) { if (await run(context, () => widget.ctx.api.post('lawyer/inbox/conversations/${widget.id}/assistant', {}))) { await _load(); if (context.mounted) toast(context, _l('المساعد هيرد على هذه المحادثة من جديد', 'The assistant answers this chat again')); } }
          }, itemBuilder: (_) => [
            PopupMenuItem(value: 'close', child: Text(closed ? _l('إعادة فتح', 'Reopen') : _l('إغلاق المحادثة', 'Close chat'))),
            PopupMenuItem(value: 'assistant', child: Text(_l('إرجاع المحادثة للمساعد', 'Hand back to the assistant'))),
          ]),
        ],
      ),
      body: Column(children: [
        if (c['needsHuman'] == true) Container(width: double.infinity, color: const Color(0x22F59E0B), padding: const EdgeInsets.all(10), child: Text(_l('هذه المحادثة تنتظر ردك', 'This chat needs you'), textAlign: TextAlign.center, style: const TextStyle(fontWeight: FontWeight.w800, color: Color(0xFF92400E)))),
        Expanded(child: ListView(controller: _scroll, padding: const EdgeInsets.all(12), children: [
          for (final m in _maps(c['messages'])) Align(
            alignment: m['role'] == 'user' ? AlignmentDirectional.centerStart : AlignmentDirectional.centerEnd,
            child: Container(
              margin: const EdgeInsets.only(bottom: 8),
              constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * .8),
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              decoration: BoxDecoration(
                color: m['role'] == 'user' ? Colors.white : m['byOwner'] == true ? const Color(0xFF14213D) : const Color(0xFFFFF7E6),
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: m['role'] == 'user' ? const Color(0xFFE2E8F0) : m['byOwner'] == true ? Colors.transparent : const Color(0xFFFCD9A0)),
              ),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                if (m['role'] == 'assistant') Text(m['byOwner'] == true ? _l('أنت', 'You') : _l('المساعد', 'Assistant'), style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: m['byOwner'] == true ? Colors.white70 : const Color(0xFF92400E))),
                SelectableText('${m['content']}', style: TextStyle(color: m['byOwner'] == true && m['role'] != 'user' ? Colors.white : const Color(0xFF14213D))),
                Text(fmtDate('${m['createdAt']}'), style: TextStyle(fontSize: 12, color: m['byOwner'] == true && m['role'] != 'user' ? Colors.white60 : const Color(0xFF8A9AAB))),
              ]),
            ),
          ),
        ])),
        SafeArea(top: false, child: Padding(padding: const EdgeInsets.fromLTRB(10, 4, 10, 8), child: write ? Row(children: [
          Expanded(child: TextField(controller: _text, minLines: 1, maxLines: 4, decoration: InputDecoration(hintText: _l('اكتب ردك…', 'Write your answer…')))),
          const SizedBox(width: 6),
          IconButton.filled(onPressed: _sending ? null : _send, icon: _sending ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.send_rounded)),
        ]) : Text(_l('تقدر تقرأ هذه المحادثة لكن لا تردّ عليها.', 'You can read this chat but not answer it.'), textAlign: TextAlign.center))),
      ]),
    );
  }
}

// ======================================================================================= inquiries

const _inqKind = {'CALLBACK': ['يطلب اتصالًا', 'Wants a call back'], 'HUMAN': ['يريد التحدث معك', 'Wants to talk to you'], 'MESSAGE': ['رسالة', 'Message']};
const _inqStatus = {'NEW': ['جديدة', 'New'], 'CONTACTED': ['تم التواصل', 'Contacted'], 'DONE': ['منتهية', 'Done'], 'ALL': ['الكل', 'All']};

/// «استعلامات العملاء»: people who asked for a call back or to talk to the lawyer, from the assistant or the website chat.
class LawyerInquiries extends StatefulWidget {
  const LawyerInquiries({super.key, required this.ctx});
  final Ctx ctx;
  @override
  State<LawyerInquiries> createState() => _LawyerInquiriesState();
}

class _LawyerInquiriesState extends State<LawyerInquiries> {
  String _tab = 'NEW';
  int _v = 0;

  @override
  Widget build(BuildContext context) {
    final write = widget.ctx.canWrite('inbox');
    return Async<Map<String, dynamic>>(
      key: ValueKey('$_tab$_v'),
      load: () async => Map<String, dynamic>.from(await widget.ctx.api.get('lawyer/inbox/inquiries', query: {'status': _tab}) as Map),
      builder: (context, r, reload) {
        final counts = Map<String, dynamic>.from((r['counts'] as Map?) ?? const {});
        final n = {'NEW': counts['newCount'], 'CONTACTED': counts['contacted'], 'DONE': counts['done']};
        final rows = _maps(r['data']);
        return RefreshIndicator(onRefresh: reload, child: ListView(padding: const EdgeInsets.fromLTRB(12, 8, 12, 32), children: [
          Wrap(spacing: 6, children: [for (final s in _inqStatus.keys) ChoiceChip(label: Text('${_l(_inqStatus[s]![0], _inqStatus[s]![1])}${n[s] != null && (n[s] as num) > 0 ? ' (${n[s]})' : ''}'), selected: _tab == s, onSelected: (_) => setState(() => _tab = s))]),
          const SizedBox(height: 8),
          if (rows.isEmpty) emptyState(_l('لا توجد استعلامات هنا.', 'No inquiries here.'), icon: Icons.phone_callback_outlined),
          for (final i in rows) _InquiryCard(ctx: widget.ctx, i: i, write: write, onChanged: () => setState(() => _v++)),
        ]));
      },
    );
  }
}

class _InquiryCard extends StatefulWidget {
  const _InquiryCard({required this.ctx, required this.i, required this.write, required this.onChanged});
  final Ctx ctx;
  final Map<String, dynamic> i;
  final bool write;
  final VoidCallback onChanged;
  @override
  State<_InquiryCard> createState() => _InquiryCardState();
}

class _InquiryCardState extends State<_InquiryCard> {
  late final _note = TextEditingController(text: '${widget.i['note'] ?? ''}');

  @override
  void dispose() { _note.dispose(); super.dispose(); }

  @override
  Widget build(BuildContext context) {
    final i = widget.i;
    final phone = '${i['phone'] ?? ''}';
    final kind = _inqKind['${i['kind']}'] ?? ['${i['kind']}', '${i['kind']}'];
    return Card(margin: const EdgeInsets.only(bottom: 10), child: Padding(padding: const EdgeInsets.all(14), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(children: [
        channelIcon(i['channel'], size: 18), const SizedBox(width: 6),
        Container(padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2), decoration: BoxDecoration(color: i['kind'] == 'HUMAN' ? const Color(0x33F59E0B) : const Color(0x222563EB), borderRadius: BorderRadius.circular(12)), child: Text(_l(kind[0], kind[1]), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800))),
        const Spacer(),
        Text(fmtDate('${i['createdAt']}'), style: const TextStyle(fontSize: 12, color: Color(0xFF55677A))),
      ]),
      const SizedBox(height: 8),
      Text('${i['name'] ?? ''}'.isEmpty ? _l('بدون اسم', 'No name given') : '${i['name']}', style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16)),
      if (phone.isNotEmpty) Text(localPhone(phone), textDirection: TextDirection.ltr, textAlign: TextAlign.start),
      if ('${i['area'] ?? ''}'.isNotEmpty) Text('${i['area']}', style: const TextStyle(fontSize: 12.5, color: Color(0xFF55677A))),
      if ('${i['topic'] ?? ''}'.isNotEmpty) Container(width: double.infinity, margin: const EdgeInsets.only(top: 8), padding: const EdgeInsets.all(10), decoration: BoxDecoration(color: const Color(0xFFF4F6F9), borderRadius: BorderRadius.circular(12)), child: Text('${i['topic']}')),
      const SizedBox(height: 8),
      Wrap(spacing: 8, runSpacing: 6, children: [
        if (phone.isNotEmpty) FilledButton.icon(style: FilledButton.styleFrom(minimumSize: const Size(0, 44)), onPressed: () => dial(phone), icon: const Icon(Icons.phone_rounded, size: 18), label: Text(_l('اتصال', 'Call'))),
        if (phone.isNotEmpty) FilledButton.icon(style: FilledButton.styleFrom(backgroundColor: const Color(0xFF25D366), minimumSize: const Size(0, 44)), onPressed: () => whatsapp(phone), icon: const Icon(Icons.chat_rounded, size: 18), label: const Text('WhatsApp')),
        if (i['conversationId'] != null) OutlinedButton(style: OutlinedButton.styleFrom(minimumSize: const Size(0, 44)), onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => InboxThread(ctx: widget.ctx, id: '${i['conversationId']}'))), child: Text(_l('افتح المحادثة', 'Open the chat'))),
      ]),
      if (widget.write) ...[
        const Divider(height: 22),
        TextField(controller: _note, maxLength: 500, decoration: InputDecoration(isDense: true, hintText: _l('ملاحظة للمكتب (اختياري)', 'A note for the office (optional)'), counterText: '')),
        const SizedBox(height: 6),
        Wrap(spacing: 6, children: [
          for (final s in const ['NEW', 'CONTACTED', 'DONE']) ChoiceChip(
            label: Text(_l(const {'NEW': 'جديد', 'CONTACTED': 'تم التواصل', 'DONE': 'منتهي'}[s]!, const {'NEW': 'New', 'CONTACTED': 'Contacted', 'DONE': 'Done'}[s]!)),
            selected: i['status'] == s,
            onSelected: (_) async { if (await run(context, () => widget.ctx.api.put('lawyer/inbox/inquiries/${i['id']}', {'status': s, 'note': _note.text.trim()}))) { if (context.mounted) toast(context, _l('تم الحفظ', 'Saved')); widget.onChanged(); } },
          ),
        ]),
        if (i['handledByName'] != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text(_l('آخر تعامل: ${i['handledByName']}', 'Last handled by ${i['handledByName']}'), style: const TextStyle(fontSize: 12, color: Color(0xFF5E6B80)))),
      ],
    ])));
  }
}

// ======================================================================================= expenses

const kExpenseCategories = ['RENT', 'SALARIES', 'COURT_FEES', 'TRANSPORT', 'UTILITIES', 'OFFICE', 'MARKETING', 'OTHER'];
const _expAr = {'RENT': 'إيجار', 'SALARIES': 'مرتبات', 'COURT_FEES': 'رسوم ودمغات', 'TRANSPORT': 'مواصلات', 'UTILITIES': 'كهرباء ومياه وإنترنت', 'OFFICE': 'أدوات مكتبية', 'MARKETING': 'تسويق', 'OTHER': 'أخرى'};
const _expEn = {'RENT': 'Rent', 'SALARIES': 'Salaries', 'COURT_FEES': 'Court fees & stamps', 'TRANSPORT': 'Transport', 'UTILITIES': 'Utilities', 'OFFICE': 'Office supplies', 'MARKETING': 'Marketing', 'OTHER': 'Other'};
String expenseCategory(Object? c) => (_ar ? _expAr : _expEn)['$c'] ?? '$c';

/// The office's expenses (rent, court fees, transport…) month by month: add, list with the total, delete. An office lawyer sees only their own.
class LawyerExpenses extends StatefulWidget {
  const LawyerExpenses({super.key, required this.ctx, this.mine = false});
  final Ctx ctx;
  /// An office lawyer's own expenses (no «money» screen): they still record what they spent.
  final bool mine;
  @override
  State<LawyerExpenses> createState() => _LawyerExpensesState();
}

class _LawyerExpensesState extends State<LawyerExpenses> {
  DateTime _month = DateTime(DateTime.now().year, DateTime.now().month);
  int _v = 0;

  Future<void> _add() async {
    final fe = FieldErrors();
    final amount = TextEditingController(), note = TextEditingController();
    var category = 'OTHER';
    var day = DateTime.now();
    final ok = await showModalBottomSheet<bool>(context: context, isScrollControlled: true, showDragHandle: true, builder: (c) => StatefulBuilder(builder: (c, set) {
      fe.addListener(() { if (c.mounted) set(() {}); });
      return Padding(padding: EdgeInsets.fromLTRB(18, 0, 18, MediaQuery.of(c).viewInsets.bottom + 16), child: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(_l('مصروف جديد', 'New expense'), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 17)),
        const SizedBox(height: 10),
        tf(amount, '${_l('المبلغ', 'Amount')} (${widget.ctx.currency})', number: true, ltr: true, fe: fe, field: 'amountMinor'),
        Wrap(spacing: 6, runSpacing: 6, children: [for (final k in kExpenseCategories) ChoiceChip(label: Text(expenseCategory(k)), selected: category == k, onSelected: (_) => set(() => category = k))]),
        ListTile(contentPadding: EdgeInsets.zero, leading: const Icon(Icons.event_rounded), title: Text(ymd(day), textDirection: TextDirection.ltr, textAlign: TextAlign.start), onTap: () async {
          final d = await showDatePicker(context: c, firstDate: DateTime(2020), lastDate: DateTime.now().add(const Duration(days: 1)), initialDate: day);
          if (d != null) set(() => day = d);
        }),
        tf(note, _l('ملاحظة', 'Note'), fe: fe, field: 'note'),
        FilledButton(onPressed: () async {
          final minor = toMinor(amount.text);
          if (!fe.check({'amountMinor': minor <= 0 ? _l('اكتب المبلغ المصروف', 'Enter the amount spent') : null})) return;
          if (await runForm(c, fe, () => widget.ctx.api.post('lawyer/expenses', {'amountMinor': minor, 'category': category, 'spentOn': ymd(day), 'note': note.text.trim()})) && c.mounted) Navigator.pop(c, true);
        }, child: Text(_l('إضافة', 'Add'))),
      ])));
    }));
    if (ok == true) setState(() => _v++);
  }

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final from = _month, to = DateTime(_month.year, _month.month + 1, 0);
    final write = widget.mine || widget.ctx.canWrite('money');
    return Scaffold(
      backgroundColor: Colors.transparent,
      floatingActionButton: write ? FloatingActionButton.extended(heroTag: 'exp', onPressed: _add, icon: const Icon(Icons.add_rounded), label: Text(_l('مصروف', 'Expense'))) : null,
      body: Async<Map<String, dynamic>>(
        key: ValueKey('$_month$_v'),
        load: () async => Map<String, dynamic>.from(await widget.ctx.api.get('lawyer/expenses', query: {'from': ymd(from), 'to': ymd(to), 'pageSize': '100'}) as Map),
        builder: (context, r, reload) {
          final rows = _maps(r['data']);
          return RefreshIndicator(onRefresh: reload, child: ListView(padding: const EdgeInsets.fromLTRB(14, 8, 14, 96), children: [
            if (widget.mine) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(_l('سجّل ما صرفته في شغلك (مواصلات، رسوم محاكم…). ترى مصروفاتك أنت فقط.', 'Record what you spent on your work (transport, court fees…). You see only your own expenses.'), style: const TextStyle(color: Color(0xFF55677A)))),
            Row(children: [
              IconButton(tooltip: AppLocale.isAr ? 'التالي' : 'Next', onPressed: () => setState(() => _month = DateTime(_month.year, _month.month - 1)), icon: Icon(_ar ? Icons.chevron_right_rounded : Icons.chevron_left_rounded)),
              Expanded(child: Text('${_month.month}/${_month.year}', textAlign: TextAlign.center, style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 17))),
              IconButton(tooltip: AppLocale.isAr ? 'السابق' : 'Previous', onPressed: () => setState(() => _month = DateTime(_month.year, _month.month + 1)), icon: Icon(_ar ? Icons.chevron_left_rounded : Icons.chevron_right_rounded)),
            ]),
            Card(color: const Color(0xFFFFF1F2), child: ListTile(leading: const Icon(Icons.receipt_long_rounded, color: Color(0xFFBE123C)), title: Text(_l('إجمالي الشهر', 'Total this month')), trailing: Text(s.money((r['sumMinor'] as num?) ?? 0, widget.ctx.currency), style: const TextStyle(fontWeight: FontWeight.w900, color: Color(0xFFBE123C), fontSize: 16)))),
            if (rows.isEmpty) emptyState(_l('لا توجد مصروفات في هذه الفترة', 'No expenses in this period'), icon: Icons.receipt_long_outlined),
            for (final e in rows) Card(child: ListTile(
              title: Text('${expenseCategory(e['category'])}${'${e['note'] ?? ''}'.isNotEmpty ? ' · ${e['note']}' : ''}', style: const TextStyle(fontWeight: FontWeight.w800)),
              subtitle: Text(dotted([e['spentOn'], if (e['caseNumber'] != null) '${_no(e['caseNumber'])} ${e['caseTitle'] ?? ''}'])),
              trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                Text('−${s.money((e['amountMinor'] as num?) ?? 0, widget.ctx.currency)}', style: const TextStyle(fontWeight: FontWeight.w900, color: Color(0xFFBE123C))),
                if (write) IconButton(tooltip: AppLocale.isAr ? 'حذف' : 'Delete', onPressed: () async { if (await confirm(context, _l('حذف المصروف؟', 'Delete this expense?'), danger: true) && context.mounted && await run(context, () => widget.ctx.api.delete('lawyer/expenses/${e['id']}'))) setState(() => _v++); }, icon: const Icon(Icons.delete_outline_rounded)),
              ]),
            )),
          ]));
        },
      ),
    );
  }
}

// ======================================================================================= the office's lawyers

String _fullName(Map<String, dynamic> l) => '${l['firstName'] ?? ''} ${l['lastName'] ?? ''}'.trim();
const _moneyLevels = ['HIDDEN', 'READ', 'WRITE'];
String _moneyLabel(String l) => switch (l) { 'HIDDEN' => _l('مخفية', 'Hidden'), 'READ' => _l('عرض', 'View'), _ => _l('عرض وتسجيل', 'View and record') };

Widget _moneyPicker(String value, ValueChanged<String> onChanged) => SegmentedButton<String>(
      showSelectedIcon: false,
      segments: [for (final l in _moneyLevels) ButtonSegment(value: l, label: Text(_moneyLabel(l), style: const TextStyle(fontSize: 12.5)))],
      selected: {value},
      onSelectionChanged: (s) => onChanged(s.first),
    );

/// «محامو المكتب»: add lawyers under the office, choose whether each sees money, new sign-in code, remove. Owner only.
class FirmLawyersScreen extends StatefulWidget {
  const FirmLawyersScreen({super.key, required this.ctx});
  final Ctx ctx;
  @override
  State<FirmLawyersScreen> createState() => _FirmLawyersScreenState();
}

class _FirmLawyersScreenState extends State<FirmLawyersScreen> {
  int _v = 0;
  Map<String, dynamic>? _pin;
  Map<String, dynamic>? _charge;

  Future<void> _add(Map<String, dynamic> status) async {
    final seat = status['nextSeat'] is Map ? Map<String, dynamic>.from(status['nextSeat'] as Map) : const <String, dynamic>{};
    final fe = FieldErrors();
    final first = TextEditingController(), last = TextEditingController(), phone = TextEditingController();
    var money = 'HIDDEN';
    final r = await showModalBottomSheet<Map<String, dynamic>>(context: context, isScrollControlled: true, showDragHandle: true, builder: (c) => StatefulBuilder(builder: (c, set) {
      fe.addListener(() { if (c.mounted) set(() {}); });
      return Padding(padding: EdgeInsets.fromLTRB(18, 0, 18, MediaQuery.of(c).viewInsets.bottom + 16), child: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(_l('إضافة محامٍ', 'Add a lawyer'), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 17)),
        const SizedBox(height: 10),
        if (seat.isNotEmpty) Container(
          margin: const EdgeInsets.only(bottom: 8), padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(color: const Color(0xFFFFFBEB), borderRadius: BorderRadius.circular(12), border: Border.all(color: const Color(0xFFFDE68A))),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(_l('كل محامٍ تضيفه بـ ${fmtMoney(seat['seatPriceMinor'] as num?)} جنيه في ${seat['interval'] == 'YEAR' ? 'السنة' : 'الشهر'}', 'Each added lawyer costs ${fmtMoney(seat['seatPriceMinor'] as num?)} EGP a ${seat['interval'] == 'YEAR' ? 'year' : 'month'}'), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13)),
            const SizedBox(height: 2),
            Text(seat['chargedNow'] == true
                ? _l('اشتراكك باقي منه ${seat['remainingDays']} يوم، فيدفع هذا المحامي عن الأيام المتبقية فقط: ${fmtMoney(seat['netMinor'] as num?)} + ${fmtMoney(seat['vatMinor'] as num?)} ضريبة (${seat['vatPercent']}٪) = ${fmtMoney(seat['totalMinor'] as num?)} جنيه. ومن التجديد القادم يُضاف السعر كاملًا.',
                    'Your subscription has ${seat['remainingDays']} day(s) left, so this lawyer pays only for those days: ${fmtMoney(seat['netMinor'] as num?)} + ${fmtMoney(seat['vatMinor'] as num?)} VAT (${seat['vatPercent']}%) = ${fmtMoney(seat['totalMinor'] as num?)} EGP. From your next renewal the full price is added.')
                : _l('أنت في الفترة التجريبية المجانية: لا يُحصَّل شيء الآن، ويُضاف هذا المحامي إلى أول دفعة.', 'You are in your free trial: nothing is charged now. This lawyer is added to your first payment.'), style: const TextStyle(fontSize: 12.5)),
          ])),
        tf(first, _l('الاسم الأول', 'First name'), fe: fe, field: 'firstName'),
        tf(last, _l('اسم العائلة', 'Last name'), fe: fe, field: 'lastName'),
        tf(phone, _l('رقم الواتساب', 'WhatsApp number'), ltr: true, number: true, fe: fe, field: 'phone', hint: _l('يدخل المحامي بهذا الرقم وكود لمرة واحدة.', 'The lawyer signs in with this number and a one-time code.')),
        const SizedBox(height: 6),
        Text(_l('الماليه', 'Money'), style: const TextStyle(fontWeight: FontWeight.w800)),
        Text(_l('هل يرى هذا المحامي الأتعاب والمدفوعات والمبالغ؟ تقدر تغيّر ده في أي وقت.', 'Should this lawyer see fees, payments and amounts? You can change it any time.'), style: const TextStyle(fontSize: 12.5, color: Color(0xFF55677A))),
        const SizedBox(height: 6),
        _moneyPicker(money, (v) => set(() => money = v)),
        const SizedBox(height: 12),
        FilledButton(onPressed: () async {
          if (!fe.check({'firstName': first.text.trim().isEmpty ? _l('اكتب الاسم', 'Write the name') : null, 'phone': phone.text.trim().length < 8 ? _l('اكتب رقم الواتساب', 'Write the WhatsApp number') : null})) return;
          try {
            final res = Map<String, dynamic>.from(await widget.ctx.api.post('lawyer/firm/lawyers', {'firstName': first.text.trim(), 'lastName': last.text.trim(), 'phone': phone.text.trim(), 'money': money}) as Map);
            if (c.mounted) Navigator.pop(c, {...res, 'name': first.text.trim()});
          } on ApiException catch (e) {
            if (!fe.take(e) && c.mounted) toast(c, errorText(e), isError: true);
          }
        }, child: Text(_l('أضف المحامي', 'Add the lawyer'))),
      ])));
    }));
    if (r == null || !mounted) return;
    setState(() { _v++; _charge = r['seatCharge'] is Map ? Map<String, dynamic>.from(r['seatCharge'] as Map) : null; if (r['activationPin'] != null) _pin = {'pin': r['activationPin'], 'name': r['name'], 'sent': r['sentOnWhatsApp'] == true}; });
    toast(context, _l('تمت إضافة المحامي', 'The lawyer was added'));
  }

  @override
  Widget build(BuildContext context) {
    final ctx = widget.ctx;
    return Async<List<dynamic>>(
      key: ValueKey(_v),
      load: () async => [await ctx.api.get('lawyer/firm/lawyers'), await ctx.api.get('lawyer/firm/status')],
      builder: (context, both, reload) {
        final list = _maps(both[0]);
        final status = Map<String, dynamic>.from(both[1] as Map);
        return Scaffold(
          backgroundColor: Colors.transparent,
          floatingActionButton: FloatingActionButton.extended(heroTag: 'firm', onPressed: () => _add(status), icon: const Icon(Icons.person_add_alt_1_rounded), label: Text(_l('إضافة محامٍ', 'Add a lawyer'))),
          body: RefreshIndicator(onRefresh: reload, child: ListView(padding: const EdgeInsets.fromLTRB(14, 10, 14, 96), children: [
            Text(_l('أضف محامين تحت مكتبك. كل محامٍ يرى قضاياه وموكليه ومواعيده فقط، وأنت ترى كل شيء وتقرر من يعمل على ماذا.', 'Add lawyers under your office. Each lawyer sees only their own cases, clients and appointments. You see everything and decide who works on what.'), style: const TextStyle(color: Color(0xFF55677A))),
            const SizedBox(height: 10),
            if (_pin != null) Card(color: const Color(0xFFECFDF5), child: Padding(padding: const EdgeInsets.all(14), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              CopyRow(_l('كود الدخول لـ ${_pin!['name']}', 'Sign-in code for ${_pin!['name']}'), '${_pin!['pin']}'),
              Text(_pin!['sent'] == true ? _l('الكود اتبعت للمحامي تلقائيًا على واتساب من رقمنا الرسمي.', 'The code was sent to the lawyer automatically on WhatsApp from our official number.') : _l('أعطِ هذا الكود للمحامي: يعمل مرة واحدة لإنشاء كلمة مروره.', 'Give this code to the lawyer: it works once, to create their password.'), style: const TextStyle(fontSize: 13)),
            ]))),
            if (_charge != null) Card(color: const Color(0xFFFFFBEB), child: Padding(padding: const EdgeInsets.all(14), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(_l('تمت إضافة المحامي. المطلوب عن ${_charge!['prorateDays']} يوم متبقٍ: ${fmtMoney(_charge!['amountMinor'] as num?)} جنيه (شامل الضريبة)', 'The lawyer was added. Charge for the ${_charge!['prorateDays']} remaining day(s): ${fmtMoney(_charge!['amountMinor'] as num?)} EGP (VAT included)'), style: const TextStyle(fontWeight: FontWeight.w900)),
              const SizedBox(height: 4),
              Text(_l('سيتواصل معك فريق خدمة العملاء لتحصيله. ولا يتغير تاريخ انتهاء اشتراكك.', 'Customer service will contact you to collect it. Your subscription end date does not change.')),
            ]))),
            for (final l in list) Card(margin: const EdgeInsets.only(bottom: 10), child: Padding(padding: const EdgeInsets.all(14), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                CircleAvatar(child: Text(_fullName(l).isEmpty ? '?' : _fullName(l).characters.first)),
                const SizedBox(width: 10),
                Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Wrap(spacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
                    Text(_fullName(l), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16)),
                    if (l['owner'] == true) _tag(_l('صاحب المكتب', 'Office owner'), const Color(0xFFB45309)) else if (l['userStatus'] == 'INVITED') _tag(_l('لم يدخل بعد', 'Has not signed in yet'), const Color(0xFF0369A1)),
                  ]),
                  Text(localPhone(l['phone']), textDirection: TextDirection.ltr, textAlign: TextAlign.start, style: const TextStyle(color: Color(0xFF55677A))),
                  Text(_l('${l['caseCount']} قضية · ${l['clientCount']} موكل', '${l['caseCount']} case(s) · ${l['clientCount']} client(s)'), style: const TextStyle(fontSize: 13)),
                ])),
                if (l['owner'] != true) PopupMenuButton<String>(onSelected: (v) async {
                  if (v == 'pin') {
                    Map<String, dynamic>? r;
                    if (await run(context, () async { r = Map<String, dynamic>.from(await ctx.api.post('lawyer/firm/lawyers/${l['userId']}/pin', {}) as Map); }) && r != null) setState(() => _pin = {'pin': r!['activationPin'], 'name': l['firstName'], 'sent': r!['sentOnWhatsApp'] == true});
                  } else if (v == 'del' && context.mounted) {
                    if (!await confirm(context, _l('${_fullName(l)} لن يقدر يدخل مرة تانية. قضاياه وموكلوه يفضلوا في المكتب بدون محامٍ لحد ما تسلّمهم لحد.', '${_fullName(l)} will no longer be able to sign in. Their cases and clients stay in the office, assigned to nobody until you hand them over.'))) return;
                    Map<String, dynamic>? r;
                    if (context.mounted && await run(context, () async { r = Map<String, dynamic>.from(await ctx.api.delete('lawyer/firm/lawyers/${l['userId']}') as Map); })) {
                      final n = (r?['casesWithoutLawyer'] as num?) ?? 0;
                      if (context.mounted) toast(context, n > 0 ? _l('تم الحذف. $n قضية بقت بدون محامٍ: سلّمها لأي محامٍ من صفحة القضية.', 'Removed. $n case(s) now have no lawyer: hand them to someone from the case page.') : _l('تم حذف المحامي', 'The lawyer was removed'));
                      setState(() => _v++);
                    }
                  }
                }, itemBuilder: (_) => [PopupMenuItem(value: 'pin', child: Text(_l('كود جديد', 'New code'))), PopupMenuItem(value: 'del', child: Text(_l('حذف', 'Delete'), style: const TextStyle(color: Color(0xFFD14343))))]),
              ]),
              if (l['owner'] != true) ...[
                const Divider(height: 20),
                Text(_l('الماليه', 'Money'), style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800, color: Color(0xFF55677A))),
                const SizedBox(height: 6),
                _moneyPicker('${l['money'] ?? 'HIDDEN'}', (m) async { if (await run(context, () => ctx.api.put('lawyer/firm/lawyers/${l['userId']}', {'money': m}))) { if (context.mounted) toast(context, _l('تم الحفظ', 'Saved')); setState(() => _v++); } }),
              ],
            ]))),
            if (list.length <= 1) emptyState(_l('مكتبك فيه أنت بس دلوقتي. أضف محاميًا ليكون له قضاياه وموكلوه.', 'Your office has only you for now. Add a lawyer to give them their own cases and clients.'), icon: Icons.groups_rounded),
            Card(color: const Color(0xFFEFF6FF), child: Padding(padding: const EdgeInsets.all(14), child: Text(_l(
              'يدخل المحامي من صفحة الدخول في موقعك أو من التطبيق برقم الواتساب الذي كتبته والكود، ثم يختار كلمة مروره. أنت فقط ترى كل القضايا والموكلين وتستقبل طلبات الحجز وتسلّم القضايا. في المكتب ${status['lawyers']} محامٍ.${OfficeApp.free ? '' : ' محامٍ واحد: 250 جنيه شهريًا. محاميان أو أكثر: 500 جنيه شهريًا، وتُضاف ضريبة 14٪.'}',
              'A lawyer signs in from your website or this app with the WhatsApp number you entered and the code, then picks a password. Only you see all cases and clients, receive booking requests and hand cases over. The office has ${status['lawyers']} lawyer(s). ${OfficeApp.free ? '' : 'One lawyer: 250 EGP a month. Two or more: 500 EGP a month, plus 14% VAT.'}'), style: const TextStyle(fontSize: 13)))),
          ])),
        );
      },
    );
  }

  Widget _tag(String t, Color c) => Container(padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2), decoration: BoxDecoration(color: c.withValues(alpha: .12), borderRadius: BorderRadius.circular(12)), child: Text(t, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: c)));
}

/// The owner's list of the office's lawyers (empty for everyone else: only the owner can hand work over).
Future<List<Map<String, dynamic>>> firmLawyers(Ctx ctx) async {
  if (!ctx.can('legal.firm.manage')) return const [];
  try { return _maps(await ctx.api.get('lawyer/firm/lawyers')); } catch (_) { return const []; }
}

/// Who works on this case / client. The owner picks any of the office's lawyers and saves; everyone else only sees the names.
/// `path` is e.g. "lawyer/cases/{id}"; `current` is the record's `lawyers` list ({id, name}).
class LawyerAssignCard extends StatefulWidget {
  const LawyerAssignCard({super.key, required this.ctx, required this.path, required this.current, required this.onSaved});
  final Ctx ctx;
  final String path;
  final List<Map<String, dynamic>> current;
  final VoidCallback onSaved;
  @override
  State<LawyerAssignCard> createState() => _LawyerAssignCardState();
}

class _LawyerAssignCardState extends State<LawyerAssignCard> {
  List<Map<String, dynamic>>? _lawyers;
  Set<String>? _picked;

  @override
  void initState() { super.initState(); firmLawyers(widget.ctx).then((v) { if (mounted) setState(() => _lawyers = v); }); }

  @override
  Widget build(BuildContext context) {
    final current = widget.current.map((c) => '${c['id']}').toSet();
    final owner = widget.ctx.can('legal.firm.manage');
    if (!owner) {
      if (widget.current.isEmpty) return const SizedBox.shrink();
      return Padding(padding: const EdgeInsets.symmetric(vertical: 6), child: Wrap(spacing: 6, runSpacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
        const Icon(Icons.groups_rounded, size: 18, color: Color(0xFF55677A)), Text(_l('المحامون على هذا:', 'Lawyers on this:')),
        for (final c in widget.current) Chip(label: Text('${c['name']}')),
      ]));
    }
    final lawyers = _lawyers ?? const [];
    if (lawyers.length < 2) return const SizedBox.shrink();   // a one-lawyer office has nothing to hand over
    final ids = _picked ?? current;
    final dirty = _picked != null && (_picked!.length != current.length || !_picked!.containsAll(current));
    return Card(child: Padding(padding: const EdgeInsets.all(14), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(children: [const Icon(Icons.groups_rounded, size: 18, color: Color(0xFF55677A)), const SizedBox(width: 6), Text(_l('المحامون الذين يعملون على هذا', 'Lawyers working on this'), style: const TextStyle(fontWeight: FontWeight.w800))]),
      const SizedBox(height: 8),
      Wrap(spacing: 6, runSpacing: 6, children: [
        for (final l in lawyers) FilterChip(
          label: Text('${_fullName(l)}${l['owner'] == true ? ' (${_l('أنت', 'you')})' : ''}'),
          selected: ids.contains('${l['userId']}'),
          onSelected: (on) => setState(() { final s = {...ids}; on ? s.add('${l['userId']}') : s.remove('${l['userId']}'); _picked = s; }),
        ),
      ]),
      if (dirty) Row(children: [
        FilledButton(style: FilledButton.styleFrom(minimumSize: const Size(0, 44)), onPressed: () async { if (await run(context, () => widget.ctx.api.put('${widget.path}/lawyers', {'userIds': ids.toList()}))) { if (context.mounted) toast(context, _l('تم الحفظ', 'Saved')); setState(() => _picked = null); widget.onSaved(); } }, child: Text(_l('حفظ', 'Save'))),
        TextButton(onPressed: () => setState(() => _picked = null), child: Text(_l('إلغاء', 'Cancel'))),
      ]),
    ])));
  }
}

/// On a booking: the owner picks which lawyer takes the appointment; everyone else sees the name.
class BookingLawyerPicker extends StatefulWidget {
  const BookingLawyerPicker({super.key, required this.ctx, required this.booking, required this.onChanged});
  final Ctx ctx;
  final Map<String, dynamic> booking;
  final VoidCallback onChanged;
  @override
  State<BookingLawyerPicker> createState() => _BookingLawyerPickerState();
}

class _BookingLawyerPickerState extends State<BookingLawyerPicker> {
  List<Map<String, dynamic>>? _lawyers;

  @override
  void initState() { super.initState(); firmLawyers(widget.ctx).then((v) { if (mounted) setState(() => _lawyers = v); }); }

  @override
  Widget build(BuildContext context) {
    final b = widget.booking;
    final lawyers = _lawyers ?? const [];
    if (lawyers.length < 2) {
      return b['lawyerName'] == null ? const SizedBox.shrink() : Padding(padding: const EdgeInsets.only(top: 6), child: Row(children: [const Icon(Icons.person_rounded, size: 16, color: Color(0xFF55677A)), const SizedBox(width: 4), Text('${b['lawyerName']}', style: const TextStyle(fontWeight: FontWeight.w700))]));
    }
    final ids = lawyers.map((l) => '${l['userId']}').toSet();
    final value = ids.contains('${b['assignedTo']}') ? '${b['assignedTo']}' : '';
    return Padding(padding: const EdgeInsets.only(top: 6), child: DropdownButtonFormField<String>(
      initialValue: value,
      isDense: true,
      decoration: InputDecoration(labelText: _l('المحامي', 'Lawyer'), isDense: true),
      items: [DropdownMenuItem(value: '', child: Text(_l('غير محدد', 'Not assigned'))), for (final l in lawyers) DropdownMenuItem(value: '${l['userId']}', child: Text('${_fullName(l)}${l['owner'] == true ? ' (${_l('أنت', 'you')})' : ''}'))],
      onChanged: (v) async { if (await run(context, () => widget.ctx.api.put('lawyer/bookings/${b['id']}/lawyer', {'userId': (v ?? '').isEmpty ? null : v}))) { if (context.mounted) toast(context, _l('تم الحفظ', 'Saved')); widget.onChanged(); } },
    ));
  }
}

// ======================================================================================= receipts and invoices

const _pm = {'CASH': ['نقدي', 'Cash'], 'TRANSFER': ['تحويل بنكي', 'Bank transfer'], 'INSTAPAY': ['إنستاباي', 'InstaPay'], 'WALLET': ['محفظة', 'Mobile wallet'], 'CHEQUE': ['شيك', 'Cheque'], 'OTHER': ['أخرى', 'Other']};
String _method(Object? m) { final x = _pm['$m']; return x == null ? '$m' : _l(x[0], x[1]); }
String _esc(Object? v) => '${v ?? ''}'.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

String _paper(Map<String, dynamic> office, String title, String sub, String body) {
  final dir = _ar ? 'rtl' : 'ltr';
  final name = [office['title'], office['displayName']].where((e) => e != null && '$e'.trim().isNotEmpty).join(' ');
  final lines = [
    [office['barLevel'], if ('${office['barNumber'] ?? ''}'.isNotEmpty) '${_l('رقم القيد', 'Bar no.')} ${office['barNumber']}'].where((e) => e != null && '$e'.trim().isNotEmpty).join(' · '),
    [office['officeAddress'], office['officeCity']].where((e) => e != null && '$e'.trim().isNotEmpty).join('، '),
    [office['phone'], office['email']].where((e) => e != null && '$e'.trim().isNotEmpty).join(' · '),
  ].where((e) => e.isNotEmpty).map((e) => '<div>${_esc(e)}</div>').join();
  return '''<!doctype html><html dir="$dir"><head><meta charset="utf-8"><style>
body{font-family:'Noto Naskh Arabic','Amiri',serif;color:#111;margin:32px;font-size:14px}
.head{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #111;padding-bottom:12px;margin-bottom:18px}
.name{font-size:20px;font-weight:800}.muted{color:#666;font-size:12px}
table{width:100%;border-collapse:collapse}th,td{padding:8px 6px;border-bottom:1px solid #ddd;text-align:start}th{background:#f4f4f4}
.num{text-align:end;white-space:nowrap;direction:ltr}.total{display:flex;justify-content:space-between;font-weight:800;font-size:17px;border-top:2px solid #111;margin-top:14px;padding-top:10px}
.foot{display:flex;justify-content:space-between;margin-top:56px;color:#444}
</style></head><body><div class="head"><div><div class="name">${_esc(name)}</div><div class="muted">$lines</div></div><div style="text-align:end"><div style="font-size:18px;font-weight:800">${_esc(title)}</div><div class="muted">$sub</div></div></div>$body
<div class="foot"><span>${_l('التوقيع', 'Signature')}: ____________________</span><span>${_l('ختم المكتب', 'Office stamp')}</span></div></body></html>''';
}

/// A printable receipt for one payment: number, who paid, for which case, how, and what is still due after it. Print, save as PDF or share.
Future<void> printReceipt(BuildContext context, Ctx ctx, String paymentId) async {
  final s = S.of(context);
  Map<String, dynamic>? r;
  if (!await run(context, () async { r = Map<String, dynamic>.from(await ctx.api.get('lawyer/payments/$paymentId/receipt') as Map); }) || r == null) return;
  final d = r!;
  final no = d['receiptNo'] == null ? '—' : '${d['receiptNo']}'.padLeft(5, '0');
  String money(Object? m) => s.money((m as num?) ?? 0, ctx.currency);
  final body = '''<p>${_esc(_l('استلمنا من: ${d['clientName'] ?? '—'}', 'Received from: ${d['clientName'] ?? '—'}'))}</p><table>
<tr><td>${_l('المبلغ', 'Amount')}</td><td class="num" style="font-size:18px;font-weight:800">${_esc(money(d['amountMinor']))}</td></tr>
<tr><td>${_l('عن قضية', 'For case')}</td><td class="num">${_esc(d['caseTitle'])} <span dir="ltr">(#${_esc(d['caseNumber'])})</span></td></tr>
<tr><td>${_l('طريقة الدفع', 'Paid by')}</td><td class="num">${_esc(_method(d['method']))}</td></tr>
${'${d['note'] ?? ''}'.isEmpty ? '' : '<tr><td>${_l('ملاحظة', 'Note')}</td><td class="num">${_esc(d['note'])}</td></tr>'}
</table><div class="total"><span>${_l('المتبقي بعد هذه الدفعة', 'Still due after this payment')}</span><span class="num">${_esc(money(d['dueAfterMinor']))}</span></div>''';
  final html = _paper(Map<String, dynamic>.from((d['office'] as Map?) ?? const {}), _l('إيصال استلام', 'Payment receipt'), '${_l('رقم الإيصال', 'Receipt no.')}: $no<br>${_esc(d['paidOn'])}', body);
  if (context.mounted) await _print(context, html, '${_l('إيصال', 'Receipt')} $no');
}

/// A printable fee invoice for one case: agreed fee, every action with a fee, the payments received and what is still due.
Future<void> printInvoice(BuildContext context, Ctx ctx, String caseId) async {
  final s = S.of(context);
  Map<String, dynamic>? k, office;
  if (!await run(context, () async {
    final both = await Future.wait([ctx.api.get('lawyer/cases/$caseId'), ctx.api.get('lawyer/letterhead')]);
    k = Map<String, dynamic>.from(both[0] as Map);
    office = Map<String, dynamic>.from(both[1] as Map);
  }) || k == null) {
    return;
  }
  final c = k!;
  String money(Object? m) => s.money((m as num?) ?? 0, ctx.currency);
  final charged = _maps(c['actions']).where((a) => ((a['feeMinor'] as num?) ?? 0) > 0);
  final pays = _maps(c['payments']);
  final balance = (c['balanceMinor'] as num?) ?? 0;
  final body = '''<p><b>${_l('الموكل', 'Client')}:</b> ${_esc(_maps(c['clients']).map((x) => x['name']).join('، '))}</p>
<p><b>${_l('القضية', 'Case')}:</b> ${_esc(c['title'])}${'${c['court'] ?? ''}'.isEmpty ? '' : ' — ${_esc(c['court'])}'}</p>
<table><tr><th>${_l('البند', 'Item')}</th><th class="num">${_l('المبلغ', 'Amount')}</th></tr>
<tr><td>${_l('الأتعاب المتفق عليها', 'Agreed fee')}</td><td class="num">${_esc(money(c['agreedFeeMinor']))}</td></tr>
${charged.map((a) => '<tr><td>${_esc(a['title'])} <span class="muted">(${_esc(a['actionDate'])})</span></td><td class="num">${_esc(money(a['feeMinor']))}</td></tr>').join()}
<tr><td><b>${_l('إجمالي الأتعاب', 'Total fees')}</b></td><td class="num"><b>${_esc(money(c['billedMinor']))}</b></td></tr></table>
${pays.isEmpty ? '' : '<table style="margin-top:18px"><tr><th>${_l('الدفعات المستلمة', 'Payments received')}</th><th class="num">${_l('المبلغ', 'Amount')}</th></tr>${pays.map((p) => '<tr><td>${_esc(p['paidOn'])} · ${_esc(_method(p['method']))}${p['receiptNo'] == null ? '' : ' <span class="muted">· ${_l('رقم الإيصال', 'Receipt no.')} ${'${p['receiptNo']}'.padLeft(5, '0')}</span>'}</td><td class="num">−${_esc(money(p['amountMinor']))}</td></tr>').join()}</table>'}
<div class="total"><span>${_l('إجمالي المستحق', 'Total due')}</span><span class="num">${_esc(money(balance < 0 ? 0 : balance))}</span></div>''';
  if (!context.mounted) return;
  final html = _paper(office ?? const {}, _l('فاتورة أتعاب', 'Fees invoice'), '<span dir="ltr">#${_esc(c['number'])}</span><br>${ymd(DateTime.now())}', body);
  await _print(context, html, '${_l('فاتورة', 'Invoice')} ${c['number']}');
}

Future<void> _print(BuildContext context, String html, String name) async {
  try {
    // ignore: deprecated_member_use -- the phone's own web view lays the Arabic out correctly; supported on Android
    await Printing.layoutPdf(name: name, onLayout: (format) => Printing.convertHtml(format: format, html: html));
  } catch (e) {
    if (context.mounted) toast(context, errorText(e), isError: true);
  }
}

// ======================================================================================= Google and the directory

/// «جوجل ودليل المحامين» on the website screen: a readiness score with what is missing, the office's place (used in titles and the directory),
/// the directory switch and the Google review link. Changes go into the profile being edited; «نشر» saves them with the rest.
class SeoCard extends StatefulWidget {
  const SeoCard({super.key, required this.p, required this.ctx, required this.onChanged});
  final Map<String, dynamic> p;
  final Ctx ctx;
  final VoidCallback onChanged;
  @override
  State<SeoCard> createState() => _SeoCardState();
}

class _SeoCardState extends State<SeoCard> {
  List<Map<String, dynamic>> _places = const [];

  @override
  void initState() {
    super.initState();
    widget.ctx.api.get('tenant/lawyers/catalog').then((r) { if (mounted) setState(() => _places = _maps((r as Map)['places'])); }).catchError((_) {});
  }

  static String _t(Object? v) => '${v ?? ''}'.trim();

  @override
  Widget build(BuildContext context) {
    final p = widget.p;
    final areas = _maps(p['practiceAreas']);
    final faq = _maps(p['faq']).where((f) => _t(f['q']).isNotEmpty && _t(f['a']).isNotEmpty).length;
    final checks = [
      (_l('صورة شخصية حقيقية', 'A real photo of you'), _t(p['photoUrl']).isNotEmpty),
      (_l('سطر تعريفي قصير', 'A one-line headline'), _t(p['headline']).length >= 10),
      (_l('نبذة لا تقل عن ٣٠٠ حرف', 'A bio of 300+ characters'), _t(p['bio']).length >= 300),
      (_l('٣ مجالات عمل على الأقل', 'At least 3 practice areas'), areas.length >= 3),
      (_l('وصف لكل مجال عمل', 'A description for every area'), areas.isNotEmpty && areas.every((a) => _t(a['description']).length >= 60)),
      (_l('مدينتك أو الحي', 'Your city or district'), _t(p['governorate']).isNotEmpty || _t(p['officeCity']).isNotEmpty),
      (_l('عنوان المكتب ورابط الخريطة', 'Office address and map link'), _t(p['officeAddress']).isNotEmpty && _t(p['mapUrl']).isNotEmpty),
      (_l('رقم هاتف أو واتساب', 'Phone or WhatsApp'), _t(p['phone']).isNotEmpty || _t(p['whatsapp']).isNotEmpty),
      (_l('٣ أسئلة شائعة على الأقل', 'At least 3 questions & answers'), faq >= 3),
      (_l('رقم القيد بالنقابة', 'Bar registration number'), _t(p['barNumber']).isNotEmpty),
    ];
    final score = (checks.where((c) => c.$2).length * 100 / checks.length).round();
    final color = score >= 80 ? const Color(0xFF059669) : score >= 50 ? const Color(0xFFF59E0B) : const Color(0xFFEF4444);
    String name(Map<String, dynamic> x) => '${_ar ? x['nameAr'] : x['nameEn']}';
    final govs = _places.where((x) => x['parent'] == null).toList();
    final items = <DropdownMenuItem<String>>[DropdownMenuItem(value: '', child: Text(_l('تلقائي من عنوانك', 'From your address')))];
    for (final g in govs) {
      items.add(DropdownMenuItem(value: '${g['key']}', child: Text(name(g), style: const TextStyle(fontWeight: FontWeight.w800))));
      for (final d in _places.where((x) => x['parent'] == g['key'])) { items.add(DropdownMenuItem(value: '${d['key']}', child: Text('   ${name(d)}'))); }
    }
    final gov = _t(p['governorate']);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Text(_l('جاهزيتك لجوجل: $score٪', 'Ready for Google: $score%'), style: const TextStyle(fontWeight: FontWeight.w800)),
      const SizedBox(height: 6),
      LinearProgressIndicator(value: score / 100, minHeight: 9, color: color, backgroundColor: const Color(0xFFE2E8F0), borderRadius: BorderRadius.circular(8)),
      const SizedBox(height: 8),
      for (final c in checks) Padding(padding: const EdgeInsets.symmetric(vertical: 2), child: Row(children: [
        Icon(c.$2 ? Icons.check_circle_rounded : Icons.error_outline_rounded, size: 18, color: c.$2 ? const Color(0xFF059669) : const Color(0xFFD97706)),
        const SizedBox(width: 6),
        Expanded(child: Text(c.$1, style: TextStyle(color: c.$2 ? const Color(0xFF55677A) : null, fontWeight: c.$2 ? null : FontWeight.w700))),
      ])),
      const SizedBox(height: 10),
      if (items.length > 1) DropdownButtonFormField<String>(
        initialValue: items.any((i) => i.value == gov) ? gov : '',
        isExpanded: true,
        decoration: InputDecoration(labelText: _l('مكانك (يظهر في العناوين والدليل)', 'Your place (used in titles and the directory)')),
        items: items,
        onChanged: (v) { p['governorate'] = (v ?? '').isEmpty ? null : v; widget.onChanged(); setState(() {}); },
      ),
      Material(type: MaterialType.transparency, child: SwitchListTile(
        contentPadding: EdgeInsets.zero,
        value: p['listedInDirectory'] != false,
        onChanged: (v) { p['listedInDirectory'] = v; widget.onChanged(); setState(() {}); },
        title: Text(_l('الظهور في دليل المحامين', "Show me in the lawyers' directory"), style: const TextStyle(fontWeight: FontWeight.w800)),
        subtitle: Text(_l('صفحة باسمك في دليل المستشار تظهر في جوجل', 'A page with your name in the Elmustashar directory that Google shows')),
      )),
      TextFormField(
        initialValue: _t(p['googleReviewUrl']),
        textDirection: TextDirection.ltr,
        onChanged: (v) { p['googleReviewUrl'] = v.trim(); widget.onChanged(); },
        decoration: InputDecoration(labelText: _l('رابط تقييمك على جوجل', 'Your Google review link'), hintText: 'https://g.page/r/...'),
      ),
      const SizedBox(height: 8),
      OutlinedButton.icon(onPressed: () => launch('https://business.google.com/create'), icon: const Icon(Icons.storefront_rounded), label: Text(_l('أنشئ ملفك على Google Business (مجانًا)', 'Create your Google Business Profile (free)'))),
    ]);
  }
}
