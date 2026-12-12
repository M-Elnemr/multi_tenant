import 'package:flutter/material.dart';
import 'package:platform_core/platform_core.dart';

import 'common.dart';
import 'lawyer_panel.dart';
import 'theme/templates.dart';

/// Group headings of the menu (Arabic, English), in the order they appear: the same as the website's menu.
const Map<String, List<String>> kMenuGroups = {
  'start': ['أهم إعدادات الموقع', 'Key site settings'], 'daily': ['يومك', 'Your day'], 'work': ['القضايا والموكلون', 'Cases & clients'],
  'talk': ['التواصل والمال', 'Messages & money'], 'site': ['الموقع والإعداد', 'Website & setup'], 'account': ['الحساب والفريق', 'Account & team'],
};

/// One section of the control panel. Mirrors the website's menu: the same sections, hidden without the same permission.
class PanelSection {
  const PanelSection(this.ar, this.en, this.icon, {this.perm, this.screen, this.hideWhenScreen, this.group = '', this.bottom = false, this.subs = const [], this.hint, required this.build});
  /// A merged section: the screens that used to be separate menu items become tabs of one (only the tabs the person may open).
  final List<PanelSection> subs;
  /// One line under the title in the «More» list.
  final String? hint;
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
  bool allowed(Ctx c) => subs.isNotEmpty ? subs.any((s) => s.allowed(c)) : _own(c);
  bool _own(Ctx c) => (hideWhenScreen == null || !c.canSee(hideWhenScreen!)) && (screen == null || c.canSee(screen as Object)) && (perm == null || (perm is List ? c.canAny((perm as List).cast<String>()) : c.can(perm as String)));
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

  Future<void> _open(BuildContext context, PanelSection sec) async {
    final isAr = S.of(context).ar;
    await Navigator.of(context).push(MaterialPageRoute(builder: (_) => Scaffold(appBar: AppBar(title: Text(sec.title(isAr))), body: sec.build(ctx))));
    onSetupChanged?.call();
  }

  @override
  Widget build(BuildContext context) {
    final isAr = S.of(context).ar;
    final t = AppTemplate.of(context);
    // group → sections, in the order of kMenuGroups; the full search sits on top as a search bar
    final search = sections.where((s) => s.en == 'Search').toList();
    final groups = <String, List<PanelSection>>{};
    for (final sec in sections) {
      if (sec.group == 'start' || sec.en == 'Search') continue;   // «أهم إعدادات الموقع» already sits under the header on every screen
      groups.putIfAbsent(sec.group, () => []).add(sec);
    }
    final children = <Widget>[];
    if (search.isNotEmpty) {
      children.add(Padding(padding: const EdgeInsets.only(bottom: 6), child: Material(
        color: t.card, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(t.controlRadius), side: BorderSide(color: t.line)),
        child: InkWell(
          borderRadius: BorderRadius.circular(t.controlRadius),
          onTap: () => _open(context, search.first),
          child: SizedBox(height: 52, child: Row(children: [
            const SizedBox(width: 16), Icon(Icons.search_rounded, color: t.muted), const SizedBox(width: 10),
            Expanded(child: Text(isAr ? 'ابحث في القضايا والموكلين' : 'Search cases and clients', style: TextStyle(color: t.muted, fontWeight: FontWeight.w600))),
          ])),
        ),
      )));
    }
    var n = 0;
    for (final g in kMenuGroups.keys) {
      final list = groups[g];
      if (list == null || list.isEmpty) continue;
      children.add(Padding(padding: const EdgeInsetsDirectional.fromSTEB(6, 18, 6, 8), child: Text(kMenuGroups[g]![isAr ? 0 : 1], style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800, color: t.muted, letterSpacing: 0.2))));
      children.add(FadeSlideIn(index: n++, child: Container(
        decoration: t.cardDecoration(),
        clipBehavior: Clip.antiAlias,
        child: Column(children: [
          for (var i = 0; i < list.length; i++) ...[
            if (i > 0) Divider(height: 1, indent: 72, endIndent: 16, color: t.line),
            InkWell(
              onTap: () => _open(context, list[i]),
              child: ConstrainedBox(constraints: const BoxConstraints(minHeight: 64), child: Padding(padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10), child: Row(children: [
                Container(width: 44, height: 44, decoration: BoxDecoration(color: t.accent.withValues(alpha: 0.14), borderRadius: BorderRadius.circular(13)), child: Icon(list[i].icon, color: t.ink, size: 23)),
                const SizedBox(width: 14),
                Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                  Text(list[i].title(isAr), style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15.5, color: t.text)),
                  if (list[i].hint != null) Padding(padding: const EdgeInsets.only(top: 2), child: Text(list[i].hint!, style: TextStyle(fontSize: 12.5, color: t.muted, height: 1.3))),
                ])),
                Icon(isAr ? Icons.chevron_left_rounded : Icons.chevron_right_rounded, color: t.muted),
              ]))),
            ),
          ],
        ]),
      )));
    }
    return ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 24), children: children);
  }
}

/// Builds one menu item out of several screens: they show as tabs, and a person who may open only one of them sees just that screen.
PanelSection mergedSection(String ar, String en, IconData icon, {required String group, bool bottom = false, String? hint, required List<PanelSection> subs}) => PanelSection(
      ar, en, icon, group: group, bottom: bottom, subs: subs, hint: hint,
      build: (c) {
        final ok = subs.where((s) => s.allowed(c)).toList();
        if (ok.length == 1) return ok.first.build(c);
        return _TabbedSection(ctx: c, subs: ok);
      },
    );

class _TabbedSection extends StatelessWidget {
  const _TabbedSection({required this.ctx, required this.subs});
  final Ctx ctx;
  final List<PanelSection> subs;
  @override
  Widget build(BuildContext context) {
    final isAr = S.of(context).ar;
    return DefaultTabController(length: subs.length, child: Column(children: [
      TabBar(isScrollable: true, tabAlignment: TabAlignment.start, padding: const EdgeInsets.symmetric(horizontal: 6), tabs: [for (final s in subs) Tab(height: 48, text: s.title(isAr))]),
      Expanded(child: TabBarView(children: [for (final s in subs) KeyedSubtree(key: PageStorageKey(s.en), child: s.build(ctx))])),
    ]));
  }
}
