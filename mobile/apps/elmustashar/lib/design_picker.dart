import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:platform_core/platform_core.dart';
import 'package:webview_flutter/webview_flutter.dart';

import 'common.dart';

// The website's design chooser on the phone: every design as a real picture, a full preview of the office's own site in it, three colour
// choices (background, main, highlight) with ready colour sets, and one button that saves the design with its colours. The colour maths is the
// website's own (web/lib/theme-derive.ts, web/lib/theme.ts, web/lib/template-palettes.ts) so the result is the same everywhere.

bool get _ar => AppLocale.isAr;
String _l(String ar, String en) => _ar ? ar : en;

/// The designs offered, in the website's order (the new multi-page designs first).
const kLawyerDesigns = ['ln-monument', 'ln-imperium', 'ln-atelier', 'ln-noir', 'ln-legacy', 'classic', 'modern', 'heritage', 'chambers', 'justice', 'gavel', 'minimal', 'emerald', 'nocturne'];
const _names = {
  'ln-monument': ['ميزان العدالة', 'Scales of Justice', 'ميزان العدالة البرونزي المهيب بضوء نحاسي على أرضية قاتمة', 'A monumental bronze Scales of Justice over petrol and copper light'],
  'ln-imperium': ['الهيبة', 'Monumental', 'مهيب بالعنابي والرق: أعمدة ونقوش وبوابة', 'Monumental oxblood and parchment: colonnade, inscriptions, a gateway'],
  'ln-atelier': ['المعماري', 'Architectural', 'فاتح معماري تحريري: حجر جيري وأخضر غامق وخط ضخم جدًا', 'Light, architectural and editorial: limestone, forest green, very large type'],
  'ln-noir': ['السينمائي', 'Cinematic', 'داكن سينمائي بضوء ذهبي وقصة تتحرك مع التمرير', 'Cinematic dark with champagne light and a story that moves as you scroll'],
  'ln-legacy': ['التحريري', 'Editorial', 'كحلي وعاجي، تحريري وأنيق', 'Navy and ivory, editorial and refined'],
  'classic': ['كلاسيكي', 'Classic', 'كحلي وذهبي، فخامة لا تنتهي', 'Navy and gold, timeless'],
  'modern': ['عصري', 'Modern', 'فاتح وبسيط بلون علامتك', 'Light and clean, your brand colour'],
  'heritage': ['أصيل', 'Heritage', 'خشبي دافئ بخط عربي أصيل', 'Warm walnut with Arabic calligraphy'],
  'chambers': ['مكتب المحاماة', 'Chambers', 'غرف المحاماة: رمادي ونحاسي بافتتاحية تحريرية', "Barristers' chambers: slate and brass, an editorial opening"],
  'justice': ['العدالة', 'Justice', 'عنابي وذهبي بشعار، رسمي', 'Claret and gold with an emblem, ceremonial'],
  'gavel': ['المطرقة', 'Gavel', 'فحمي بلمسة حمراء، حاد', 'Charcoal with a red accent, sharp'],
  'minimal': ['البساطة', 'Minimal', 'أبيض بلمسة سوداء واحدة ومساحة واسعة', 'White, one black accent, plenty of air'],
  'emerald': ['الزمردي', 'Emerald', 'أخضر عميق وذهبي، تحريري', 'Deep green and gold, editorial'],
  'nocturne': ['الليلي', 'Nocturne', 'نيلي ليلي وبنفسجي بشريط صورة', 'Midnight indigo and lilac, a photo band'],
};
String designName(String id) { final n = _names[id]; return n == null ? id : _l(n[0], n[1]); }
String designHint(String id) { final n = _names[id]; return n == null ? '' : _l(n[2], n[3]); }

const _tokenKeys = ['primary', 'secondary', 'accent', 'bg', 'bg2', 'surface', 'text', 'text2', 'btnBg', 'btnText', 'border'];
const _cssVar = {'primary': '--c-primary', 'secondary': '--c-secondary', 'accent': '--c-accent', 'bg': '--c-bg', 'bg2': '--c-bg-2', 'surface': '--c-surface', 'text': '--c-text', 'text2': '--c-text-2', 'btnBg': '--c-btn-bg', 'btnText': '--c-btn-text', 'border': '--c-border'};
const _palettes = {
  'classic': '#0b1d3a #13294d #b8892b #f7f5f0 #e7e2d6 #ffffff #0f172a #5b6476 #b8892b #1a1405 #e7e2d6',
  'modern': '#ffffff #eef6f5 #0f766e #f8fafc #e2e8f0 #ffffff #0b1220 #5a6475 #0f766e #ffffff #e2e8f0',
  'heritage': '#2b1d14 #4a3221 #b07a3c #f4ece1 #e3d3bf #fffaf3 #2b1d14 #6b5646 #b07a3c #ffffff #e3d3bf',
  'chambers': '#1c2430 #2f3947 #b9985a #f3f1ec #ddd8cc #ffffff #1c2430 #5d6672 #b9985a #1a1405 #ddd8cc',
  'justice': '#4a0f1c #7a1f33 #c99a3e #faf4ef #ecd9d0 #fffdfa #2a0d14 #7a5a60 #c99a3e #2a1a00 #ecd9d0',
  'gavel': '#17181c #2b2d34 #d64545 #f4f4f5 #e1e2e6 #ffffff #17181c #62656e #d64545 #ffffff #e1e2e6',
  'minimal': '#ffffff #f3f3f3 #111111 #ffffff #ececec #ffffff #111111 #6b6b6b #111111 #ffffff #ececec',
  'emerald': '#0c3a31 #14604f #c9a93f #f4f7f4 #d9e3dd #ffffff #0c2a24 #546a63 #c9a93f #1a1500 #d9e3dd',
  'nocturne': '#120f2b #2a2160 #8a78ff #f6f5fb #e1def2 #ffffff #17143a #615e86 #8a78ff #ffffff #e1def2',
  'ln-legacy': '#101c2c #17283b #b89a62 #f7f4ee #ede8dd #ffffff #282b30 #5d6168 #101c2c #f7f4ee #d9d2c5',
  'ln-noir': '#c9a96a #e8d3a2 #c9a96a #0b0b0d #131316 #17171b #f4efe6 #a39d92 #c9a96a #0b0b0d #2a2a2f',
  'ln-atelier': '#263b32 #777d65 #713c45 #f1eee7 #faf9f5 #faf9f5 #292a27 #5e6058 #263b32 #faf9f5 #d9d5cc',
  'ln-imperium': '#3b0d16 #561522 #b08d57 #2a090f #3b0d16 #4a1420 #efe6d3 #c9bba0 #b08d57 #2a090f #5c2a33',
  'ln-monument': '#0b3a46 #124f5e #c98e5e #031314 #062022 #0a2a2d #f4ece0 #a7bcc0 #c98e5e #07171b #1b4147',
};
Map<String, String>? designPalette(String? id) {
  final v = _palettes[id];
  if (v == null) return null;
  final parts = v.split(' ');
  return {for (var i = 0; i < _tokenKeys.length; i++) _tokenKeys[i]: parts[i]};
}

// ---- colour maths (same as the website)
final _hex = RegExp(r'^#[0-9a-fA-F]{6}$');
bool _isHex(Object? v) => v is String && _hex.hasMatch(v);
List<int> _rgb(String h) => [int.parse(h.substring(1, 3), radix: 16), int.parse(h.substring(3, 5), radix: 16), int.parse(h.substring(5, 7), radix: 16)];
double _lin(int v) { final c = v / 255; return c <= 0.03928 ? c / 12.92 : math.pow((c + 0.055) / 1.055, 2.4).toDouble(); }
double luminance(String hex) { final c = _rgb(hex); return 0.2126 * _lin(c[0]) + 0.7152 * _lin(c[1]) + 0.0722 * _lin(c[2]); }
double contrast(String a, String b) { final la = luminance(a), lb = luminance(b); return (math.max(la, lb) + 0.05) / (math.min(la, lb) + 0.05); }
String readableOn(String bg) => contrast(bg, '#ffffff') >= contrast(bg, '#111111') ? '#ffffff' : '#111111';
String _mix(String a, String b, double t) { final x = _rgb(a), y = _rgb(b); return '#${List.generate(3, (i) => (x[i] + (y[i] - x[i]) * t).round().toRadixString(16).padLeft(2, '0')).join()}'; }
double _dist(String a, String b) { final x = _rgb(a), y = _rgb(b); return math.sqrt(math.pow(x[0] - y[0], 2) + math.pow(x[1] - y[1], 2) + math.pow(x[2] - y[2], 2)); }
bool isDarkPalette(Map<String, String> p) => _isHex(p['bg']) && luminance(p['bg']!) < 0.18;

class Picks {
  const Picks(this.bg, this.primary, this.accent);
  final String bg, primary, accent;
  bool same(Picks o) => bg.toLowerCase() == o.bg.toLowerCase() && primary.toLowerCase() == o.primary.toLowerCase() && accent.toLowerCase() == o.accent.toLowerCase();
  Picks copyWith({String? bg, String? primary, String? accent}) => Picks(bg ?? this.bg, primary ?? this.primary, accent ?? this.accent);
}

Picks picksOf(Map<String, dynamic> t, Map<String, String> base) => Picks(_isHex(t['bg']) ? t['bg'] as String : base['bg']!, _isHex(t['primary']) ? t['primary'] as String : base['primary']!, _isHex(t['accent']) ? t['accent'] as String : base['accent']!);

Map<String, String> deriveTokens(Picks p, Map<String, String> base) {
  final dark = isDarkPalette(base);
  final bg = p.bg.toLowerCase(), primary = p.primary.toLowerCase(), accent = p.accent.toLowerCase();
  final bg2 = dark ? _mix(bg, '#ffffff', 0.05) : _mix(bg, '#000000', 0.04);
  final surface = dark ? _mix(bg, '#ffffff', 0.08) : _mix(bg, '#ffffff', 0.6);
  var text = dark ? _mix('#ffffff', bg, 0.06) : _mix('#111111', bg, 0.12);
  if (contrast(text, bg) < 7) text = readableOn(bg);
  var k = 0.35;
  var text2 = _mix(text, bg, k);
  while (contrast(text2, bg) < 4.5 && k > 0.05) { k -= 0.05; text2 = _mix(text, bg, k); }
  final border = _mix(bg, text, 0.14);
  final secondary = _dist(base['secondary']!, base['accent']!) < _dist(base['secondary']!, base['primary']!) ? _mix(accent, dark ? '#ffffff' : '#000000', 0.25) : _mix(primary, dark ? '#ffffff' : '#000000', 0.15);
  final btnBg = _dist(base['btnBg']!, base['accent']!) <= _dist(base['btnBg']!, base['primary']!) ? accent : primary;
  return {'primary': primary, 'secondary': secondary, 'accent': accent, 'bg': bg, 'bg2': bg2, 'surface': surface, 'text': text, 'text2': text2, 'btnBg': btnBg, 'btnText': readableOn(btnBg), 'border': border};
}

String fitBg(String hex, bool dark) {
  var c = hex.toLowerCase();
  if (dark) { for (var i = 0; i < 12 && luminance(c) > 0.04; i++) { c = _mix(c, '#000000', 0.2); } }
  else { for (var i = 0; i < 12 && luminance(c) < 0.7; i++) { c = _mix(c, '#ffffff', 0.2); } }
  return c;
}

const _presets = [
  ('ocean', false, Picks('#f6fafc', '#0b4a73', '#1d8fd1'), 'أزرق', 'Blue'),
  ('forest', false, Picks('#f6f8f3', '#1f4d33', '#6a9a3a'), 'أخضر', 'Green'),
  ('sunset', false, Picks('#fbf6f0', '#7a2e12', '#d9701f'), 'برتقالي', 'Orange'),
  ('berry', false, Picks('#fbf5f8', '#5c1236', '#b8326b'), 'وردي', 'Pink'),
  ('royal', false, Picks('#f7f7fd', '#26226b', '#5b4bd6'), 'بنفسجي', 'Purple'),
  ('sand', false, Picks('#f6f1e7', '#4a3a22', '#a6812f'), 'رملي', 'Sand'),
  ('graphite', true, Picks('#101216', '#d9dde3', '#4db3e6'), 'رمادي', 'Grey'),
  ('midnight', true, Picks('#0a0f1c', '#8fb4ff', '#5eb0ff'), 'ليلي', 'Night'),
  ('wine', true, Picks('#2a0a12', '#5a1626', '#d9a65b'), 'عنابي', 'Wine'),
  ('emerald', true, Picks('#06231c', '#0f5a47', '#d6b45a'), 'زمردي', 'Emerald'),
  ('plum', true, Picks('#1a1026', '#4b2a73', '#e0a6ff'), 'برقوقي', 'Plum'),
  ('ink', true, Picks('#0b0b0d', '#c9a96a', '#e8d3a2'), 'ذهبي', 'Gold'),
];

/// Colours offered for each of the three choices (the picked shade is moved to suit the design for the background).
const _swatches = ['#0b1d3a', '#0b4a73', '#1d8fd1', '#0f766e', '#1f4d33', '#6a9a3a', '#0c3a31', '#c9a93f', '#b8892b', '#c98e5e', '#d9701f', '#7a2e12', '#4a0f1c', '#b8326b', '#5c1236', '#26226b', '#5b4bd6', '#8a78ff', '#111111', '#4a4a4a', '#d9dde3', '#ffffff', '#f6f1e7', '#e8d3a2'];

Color _c(String hex) => Color(int.parse('FF${hex.substring(1)}', radix: 16));

/// The design card of «موقعي»: the current design and a grid of every design; tapping one opens its preview with colours.
class DesignChooser extends StatelessWidget {
  const DesignChooser({super.key, required this.ctx, required this.current, required this.savedTheme, required this.onSaved, this.write = true});
  final Ctx ctx;
  final String current;
  final Object? savedTheme;
  final bool write;
  final void Function(String template, Map<String, String>? tokens) onSaved;

  @override
  Widget build(BuildContext context) {
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Text(_l('اضغط على أي تصميم لتشاهد موقعك به وتختار ألوانه.', 'Tap any design to see your own website in it, and choose its colours.'), style: const TextStyle(fontSize: 12.5, color: Color(0xFF55677A))),
      const SizedBox(height: 10),
      GridView.count(
        crossAxisCount: 2, shrinkWrap: true, physics: const NeverScrollableScrollPhysics(), mainAxisSpacing: 10, crossAxisSpacing: 10, childAspectRatio: .98,
        children: [
          for (final id in kLawyerDesigns) InkWell(
            borderRadius: BorderRadius.circular(14),
            onTap: () async {
              final r = await Navigator.of(context).push<(String, Map<String, String>?)>(MaterialPageRoute(fullscreenDialog: true, builder: (_) => DesignPreview(ctx: ctx, id: id, current: current, savedTheme: savedTheme, write: write)));
              if (r != null) onSaved(r.$1, r.$2);
            },
            child: Container(
              decoration: BoxDecoration(borderRadius: BorderRadius.circular(14), border: Border.all(color: id == current ? const Color(0xFFB08D57) : const Color(0xFFE2E8F0), width: id == current ? 2.5 : 1)),
              clipBehavior: Clip.antiAlias,
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Expanded(child: Stack(fit: StackFit.expand, children: [
                  Image.network('https://${ctx.host}/theme-previews/lawyer/$id.jpg', fit: BoxFit.cover, alignment: Alignment.topCenter, errorBuilder: (_, __, ___) {
                    final p = designPalette(id);
                    return Container(color: p == null ? const Color(0xFFE8EEF4) : _c(p['bg']!), child: Center(child: Icon(Icons.balance_rounded, color: p == null ? Colors.grey : _c(p['accent']!), size: 36)));
                  }),
                  if (id == current) PositionedDirectional(top: 6, start: 6, child: Container(padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3), decoration: BoxDecoration(color: const Color(0xFFB08D57), borderRadius: BorderRadius.circular(12)), child: Text(_l('تصميمك الحالي', 'Your design'), style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w800)))),
                ])),
                Padding(padding: const EdgeInsets.fromLTRB(8, 6, 8, 2), child: Text(designName(id), style: const TextStyle(fontWeight: FontWeight.w900))),
                Padding(padding: const EdgeInsets.fromLTRB(8, 0, 8, 8), child: Text(designHint(id), maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: Color(0xFF55677A)))),
              ]),
            ),
          ),
        ],
      ),
    ]);
  }
}

/// The office's own site in one design, with the colour choices applied live; «use» saves the design with its colours.
class DesignPreview extends StatefulWidget {
  const DesignPreview({super.key, required this.ctx, required this.id, required this.current, required this.savedTheme, required this.write});
  final Ctx ctx;
  final String id, current;
  final Object? savedTheme;
  final bool write;
  @override
  State<DesignPreview> createState() => _DesignPreviewState();
}

class _DesignPreviewState extends State<DesignPreview> {
  late final Map<String, String>? _base = designPalette(widget.id);
  late final Picks? _own = _base == null ? null : picksOf(const {}, _base);
  Picks? _picks;
  late final WebViewController _web;
  bool _loaded = false, _saving = false;

  @override
  void initState() {
    super.initState();
    final base = _base;
    if (base != null) {
      final saved = ((widget.savedTheme as Map?)?['tokens'] as Map?)?.cast<String, dynamic>() ?? const <String, dynamic>{};
      _picks = widget.id == widget.current && saved.isNotEmpty ? picksOf(saved, base) : picksOf(const {}, base);
    }
    _web = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setNavigationDelegate(NavigationDelegate(onPageFinished: (_) { if (mounted) setState(() => _loaded = true); _apply(); Future.delayed(const Duration(milliseconds: 900), _apply); }))
      ..loadRequest(Uri.parse('https://${widget.ctx.host}/?tpl=${Uri.encodeComponent(widget.id)}&preview=1&lang=${_ar ? 'ar' : 'en'}&theme=off'));
  }

  Map<String, String>? get _tokens {
    final base = _base, p = _picks, own = _own;
    if (base == null || p == null || own == null || p.same(own)) return null;
    return deriveTokens(p, base);
  }

  void _apply() {
    final tk = _tokens;
    final sets = [for (final k in _tokenKeys) tk == null ? "r.style.removeProperty('${_cssVar[k]}');" : "r.style.setProperty('${_cssVar[k]}','${tk[k]}');"].join();
    _web.runJavaScript("(function(){var r=document.documentElement;$sets document.querySelectorAll('.lw').forEach(function(e){${tk == null ? "e.removeAttribute('data-themed')" : "e.setAttribute('data-themed','')"}});})();").catchError((_) {});
  }


  void _set(Picks p) { setState(() => _picks = p); _apply(); }

  Future<void> _use() async {
    setState(() => _saving = true);
    final tk = _tokens;
    try {
      await widget.ctx.api.patch('lawyer/profile', {'template': widget.id, 'siteTheme': tk == null ? null : {'tokens': tk}});
      if (!mounted) return;
      toast(context, _l('تم حفظ التصميم والألوان', 'Your design and colours are saved'));
      Navigator.pop(context, (widget.id, tk));
    } catch (e) {
      if (mounted) { toast(context, errorText(e), isError: true); setState(() => _saving = false); }
    }
  }

  Future<void> _pick(String which) async {
    final p = _picks!;
    final dark = isDarkPalette(_base!);
    final chosen = await showModalBottomSheet<String>(context: context, showDragHandle: true, builder: (c) => SafeArea(child: Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 16), child: Wrap(spacing: 10, runSpacing: 10, children: [
      for (final h in _swatches) InkWell(onTap: () => Navigator.pop(c, h), customBorder: const CircleBorder(), child: Container(width: 44, height: 44, decoration: BoxDecoration(color: _c(h), shape: BoxShape.circle, border: Border.all(color: const Color(0xFFCBD5E1))))),
    ]))));
    if (chosen == null) return;
    _set(switch (which) { 'bg' => p.copyWith(bg: fitBg(chosen, dark)), 'primary' => p.copyWith(primary: chosen), _ => p.copyWith(accent: chosen) });
  }

  @override
  Widget build(BuildContext context) {
    final p = _picks, base = _base;
    final dark = base != null && isDarkPalette(base);
    Widget row(String key, String label, String hint, String value) => ListTile(
          contentPadding: EdgeInsets.zero, dense: true,
          leading: Container(width: 38, height: 38, decoration: BoxDecoration(color: _c(value), shape: BoxShape.circle, border: Border.all(color: const Color(0xFFCBD5E1), width: 2))),
          title: Text(label, style: const TextStyle(fontWeight: FontWeight.w800)), subtitle: Text(hint),
          onTap: () => _pick(key),
        );
    return Scaffold(
      appBar: AppBar(title: Text(designName(widget.id))),
      body: Column(children: [
        Expanded(child: Stack(children: [
          WebViewWidget(controller: _web),
          if (!_loaded) Center(child: Column(mainAxisSize: MainAxisSize.min, children: [const CircularProgressIndicator(), const SizedBox(height: 8), Text(_l('جاري تحميل المعاينة…', 'Loading the preview…'))])),
        ])),
        if (p != null && base != null) Material(
          elevation: 8,
          child: SafeArea(top: false, child: SizedBox(height: MediaQuery.of(context).size.height * .38, child: ListView(padding: const EdgeInsets.fromLTRB(16, 10, 16, 10), children: [
            Text(_l('الألوان', 'Colours'), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16)),
            Text(_l('أي لون تغيّره يظهر فورًا في المعاينة.', 'Every colour you change shows on the preview at once.'), style: const TextStyle(fontSize: 12, color: Color(0xFF55677A))),
            row('bg', _l('لون الخلفية', 'Background colour'), _l('اللون الذي خلف الصفحة', 'The colour behind the page'), p.bg),
            row('primary', _l('اللون الأساسي', 'Main colour'), _l('العناوين والمساحات الغامقة', 'Headings and the deep areas'), p.primary),
            row('accent', _l('اللون المميز', 'Highlight colour'), _l('الأزرار والتفاصيل الصغيرة', 'Buttons and small details'), p.accent),
            const SizedBox(height: 6),
            Text(_l('ألوان جاهزة', 'Ready colours'), style: const TextStyle(fontWeight: FontWeight.w800)),
            const SizedBox(height: 6),
            Wrap(spacing: 6, runSpacing: 6, children: [
              for (final s in _presets.where((x) => x.$2 == dark)) ActionChip(
                avatar: CircleAvatar(backgroundColor: _c(s.$3.primary), child: Container(width: 10, height: 10, decoration: BoxDecoration(color: _c(s.$3.accent), shape: BoxShape.circle))),
                label: Text(_l(s.$4, s.$5)),
                onPressed: () => _set(s.$3),
              ),
            ]),
            if (_own != null && !p.same(_own)) TextButton.icon(onPressed: () => _set(_own), icon: const Icon(Icons.restart_alt_rounded), label: Text(_l('رجوع لألوان التصميم الأصلية', "Back to the design's own colours"))),
            const SizedBox(height: 8),
            if (widget.write) FilledButton(onPressed: _saving ? null : _use, style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(50)), child: _saving ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : Text(_l('استخدم هذا التصميم بهذه الألوان', 'Use this design with these colours'))),
          ]))),
        ),
      ]),
    );
  }
}
