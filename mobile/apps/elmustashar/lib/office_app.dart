import 'package:flutter/material.dart';

/// Set when this panel is built into ONE office's own app (e.g. المستشار أحمد الحسيني, com.elhusseiny.lawyer): sign-in shows that office's
/// name and picture, there is no «create your office», and only that office opens. The Elmustashar app leaves it empty.
class OfficeApp {
  static String? slug;
  static String nameAr = 'المستشار', nameEn = 'Elmustashar';
  static String taglineAr = 'مكتبك، قضاياك، مواعيدك: كلها في جيبك', taglineEn = 'Your office, cases and appointments in your pocket';
  /// Extra links under the sign-in card (the office app adds «I'm a client» and «office page»).
  static List<Widget> Function(BuildContext context)? loginFooter;
  static bool get on => slug != null;
  /// An office app is free for its team: no subscription, no pay screens, and no ready-made social posts or reels.
  static bool get free => on;
}
