import 'package:flutter/material.dart';
import 'package:platform_core/platform_core.dart';

import 'common.dart';
import 'lawyer_panel.dart';
import 'theme/templates.dart';

/// Group headings of the menu (Arabic, English), in the order they appear: the same as the website's menu.
const Map<String, List<String>> kMenuGroups = {
  'start': ['أهم إعدادات الموقع', 'Key site settings'], 'office': ['مواعيد المكتب', 'Office appointments'], 'work': ['القضايا والعملاء', 'Cases & clients'],
  'setup': ['إعداد المكتب', 'Office setup'], 'account': ['الحساب', 'Account'],
};

/// One section of the control panel. Mirrors the website's menu: the same sections, hidden without the same permission.
class PanelSection {
  const PanelSection(this.ar, this.en, this.icon, {this.perm, this.screen, this.hideWhenScreen, this.group = '', this.bottom = false, required this.build});
  final String ar, en;
  final IconData icon;
  final dynamic perm; // String or List<String>
  final dynamic screen; // access screen key (String or List<String>) the owner shows / hides per employee
  /// Hidden for anyone who has this screen (an office lawyer's own expenses disappear when they see the office's money).
  final String? hideWhenScreen;
  final String group;
  final bool bottom; // preferred for the bottom bar
  final Widget Function(Ctx) build;
  String title(bool isAr) => isAr ? ar : en;
  bool allowed(Ctx c) => (hideWhenScreen == null || !c.canSee(hideWhenScreen!)) && (screen == null || c.canSee(screen as Object)) && (perm == null || (perm is List ? c.canAny((perm as List).cast<String>()) : c.can(perm as String)));
}

/// Bottom bar with the main sections plus "More" with everything else, grouped like the website's menu.
class PanelShell extends StatefulWidget {
  const PanelShell({super.key, required this.ctx, this.setupLeft = 0, this.setupDone = false, this.onSetupChanged, this.profile});
  final Ctx ctx;
  /// Builds «ملفي الشخصي» (the first item under الحساب).
  final Widget Function()? profile;
  /// Steps of «أهم إعدادات الموقع» still open (the item stays highlighted: yellow with the number, green when everything is done).
  final int setupLeft;
  final bool setupDone;
  final VoidCallback? onSetupChanged;
  @override
  State<PanelShell> createState() => _PanelShellState();
}

class _PanelShellState extends State<PanelShell> {
  int _tab = 0;
  late final List<PanelSection> _all = _withProfile(lawyerSections()).where((s) => s.allowed(widget.ctx)).toList();

  List<PanelSection> _withProfile(List<PanelSection> list) {
    final make = widget.profile;
    if (make == null) return list;
    final at = list.indexWhere((s) => s.group == 'account');
    final me = PanelSection('ملفي الشخصي', 'My profile', Icons.account_circle_rounded, group: 'account', build: (_) => make());
    return [...list]..insert(at < 0 ? list.length : at, me);
  }
  late final List<PanelSection> _bottom = _all.where((x) => x.bottom).take(4).toList();
  late final List<PanelSection> _more = _all.where((s) => !_bottom.contains(s)).toList();
  final Map<int, Widget> _pages = {};

  Widget _page(int i) => _pages.putIfAbsent(i, () => i < _bottom.length ? _bottom[i].build(widget.ctx) : _MoreList(ctx: widget.ctx, sections: _more, setupLeft: widget.setupLeft, setupDone: widget.setupDone, onSetupChanged: widget.onSetupChanged));

  @override
  Widget build(BuildContext context) {
    final isAr = S.of(context).ar;
    final count = _bottom.length + 1;
    final hot = widget.setupLeft > 0 || widget.setupDone;
    return Column(children: [
      Expanded(child: AnimatedSwitcher(duration: const Duration(milliseconds: 260), switchInCurve: Curves.easeOutCubic, child: KeyedSubtree(key: ValueKey('$_tab'), child: _page(_tab)))),
      TemplateNavBar(
        selectedIndex: _tab.clamp(0, count - 1),
        onSelected: (i) => setState(() { _tab = i; if (i == _bottom.length) _pages.remove(i); }),
        destinations: [
          for (final sec in _bottom) NavigationDestination(icon: Icon(sec.icon), label: sec.title(isAr)),
          NavigationDestination(
            icon: Badge(isLabelVisible: hot && !widget.setupDone, backgroundColor: const Color(0xFFF59E0B), textColor: const Color(0xFF14213D), label: Text('${widget.setupLeft}'), child: const Icon(Icons.apps_rounded)),
            label: isAr ? 'المزيد' : 'More',
          ),
        ],
      ),
    ]);
  }
}

class _MoreList extends StatelessWidget {
  const _MoreList({required this.ctx, required this.sections, required this.setupLeft, required this.setupDone, this.onSetupChanged});
  final Ctx ctx;
  final List<PanelSection> sections;
  final int setupLeft;
  final bool setupDone;
  final VoidCallback? onSetupChanged;
  @override
  Widget build(BuildContext context) {
    final isAr = S.of(context).ar;
    final t = AppTemplate.of(context);
    final tiles = <Widget>[];
    String? lastGroup;
    for (var i = 0; i < sections.length; i++) {
      final sec = sections[i];
      final g = sec.group;
      if (g == 'start') continue;   // «أهم إعدادات الموقع» already sits under the header on every screen
      if (g.isNotEmpty && g != lastGroup && g != 'start' && kMenuGroups[g] != null) {
        tiles.add(Padding(padding: EdgeInsets.fromLTRB(4, tiles.isEmpty ? 0 : 16, 4, 6), child: Text(kMenuGroups[g]![isAr ? 0 : 1], style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800, color: t.muted))));
      }
      lastGroup = g;
      final isStart = g == 'start';
      final bg = isStart ? (setupDone ? const Color(0xFF10B981) : const Color(0xFFFACC15)) : null;
      final fg = isStart ? (setupDone ? Colors.white : const Color(0xFF111827)) : t.ink;
      tiles.add(FadeSlideIn(index: i, child: Card(
        color: bg,
        elevation: 2,
        shadowColor: t.ink.withValues(alpha: 0.12),
        clipBehavior: Clip.antiAlias,
        child: ListTile(
          leading: Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(color: isStart ? Colors.white.withValues(alpha: .35) : t.accent.withValues(alpha: 0.16), borderRadius: BorderRadius.circular(14)),
            child: Icon(setupDone && isStart ? Icons.check_circle_rounded : sec.icon, color: fg),
          ),
          title: Text(sec.title(isAr), style: TextStyle(fontWeight: FontWeight.w800, color: isStart ? fg : null)),
          trailing: isStart && !setupDone && setupLeft > 0
              ? Container(padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5), decoration: BoxDecoration(color: const Color(0xFF14213D), borderRadius: BorderRadius.circular(20)), child: Text('$setupLeft', style: const TextStyle(color: Color(0xFFFACC15), fontWeight: FontWeight.w900)))
              : Icon(isAr ? Icons.chevron_left_rounded : Icons.chevron_right_rounded, color: isStart ? fg : t.muted),
          onTap: () async {
            await Navigator.of(context).push(MaterialPageRoute(builder: (_) => Scaffold(appBar: AppBar(title: Text(sec.title(isAr))), body: sec.build(ctx))));
            onSetupChanged?.call();
          },
        ),
      )));
    }
    return ListView(padding: const EdgeInsets.all(16), children: tiles);
  }
}
