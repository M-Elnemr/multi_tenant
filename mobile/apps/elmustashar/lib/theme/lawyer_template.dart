import 'package:flutter/material.dart';

import 'app_template.dart';

/// LAWYER: navy and brass on ivory. Classical and authoritative: tight radii, brass hairlines, a navy app bar ruled in brass,
/// a flat navy bottom bar with brass icons and a hero framed by a double brass rule.
const lawyerTemplate = AppTemplate(
  kind: TemplateKind.lawyer,
  ink: Color(0xFF14213D),
  inkSoft: Color(0xFF22325A),
  accent: Color(0xFFB08D57),
  accent2: Color(0xFFD9B97F),
  paper: Color(0xFFF6F3EC),
  card: Color(0xFFFFFFFF),
  line: Color(0xFFEBE4D3),
  muted: Color(0xFF6C6758),
  text: Color(0xFF14213D),
  onInk: Color(0xFFFBF8F1),
  heroGradient: [Color(0xFF0F1B36), Color(0xFF26396A)],
  accentGradient: [Color(0xFFB08D57), Color(0xFFD9B97F)],
  cardRadius: 20,
  controlRadius: 14,
  cardShadow: true,
  cardBorder: false,
  darkAppBar: false,
  headingWeight: FontWeight.w800,
  headingSpacing: 0.4,
  bodyHeight: 1.45,
  gap: 14,
  heroIcon: Icons.balance_rounded,
);

final ThemeData lawyerTheme = lawyerTemplate.buildTheme();
