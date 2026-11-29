"""
Topic illustrations for the shared lawyer posts: line-art in brass and ivory on navy (viewBox 0 0 600 420), one per post subject,
so every image shows what the post is about (a contract, a deadline, a home, work, documents, family, a cheque).
"""

G = "#d9b97f"      # brass
GD = "#b08d57"     # deep brass
IV = "#f5efe0"     # ivory
NV = "#14213d"     # navy
NV2 = "#1e2f55"    # lighter navy

_DEFS = f"""<defs>
<linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f1d9a6"/><stop offset=".55" stop-color="{G}"/><stop offset="1" stop-color="{GD}"/></linearGradient>
<linearGradient id="paper" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffaf0"/><stop offset="1" stop-color="#efe5cf"/></linearGradient>
<radialGradient id="halo" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="{G}" stop-opacity=".22"/><stop offset="1" stop-color="{G}" stop-opacity="0"/></radialGradient>
<filter id="sh" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="10" stdDeviation="12" flood-color="#000" flood-opacity=".35"/></filter>
</defs>"""


def _wrap(inner: str) -> str:
    return f'<svg viewBox="0 0 600 420" xmlns="http://www.w3.org/2000/svg">{_DEFS}<ellipse cx="300" cy="215" rx="270" ry="200" fill="url(#halo)"/>{inner}</svg>'


def _lines(x, y, w, n, gap=22, color="#c9bda3"):
    return "".join(f'<rect x="{x}" y="{y + i * gap}" width="{w - (i % 3) * 28}" height="7" rx="3.5" fill="{color}"/>' for i in range(n))


def contract() -> str:
    return _wrap(f"""
<g filter="url(#sh)"><rect x="170" y="40" width="250" height="330" rx="14" fill="url(#paper)"/></g>
<rect x="200" y="74" width="140" height="12" rx="6" fill="{NV}"/>
{_lines(200, 110, 190, 7)}
<path d="M205 300 q25 -30 45 0 t45 0 t40 -6" fill="none" stroke="{NV}" stroke-width="4" stroke-linecap="round"/>
<circle cx="370" cy="312" r="34" fill="url(#gold)"/><circle cx="370" cy="312" r="24" fill="none" stroke="{NV}" stroke-width="3" stroke-dasharray="4 4"/>
<path d="M357 312 l9 9 l17 -19" fill="none" stroke="{NV}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
<g transform="rotate(-38 450 250)" filter="url(#sh)"><rect x="438" y="120" width="26" height="190" rx="8" fill="url(#gold)"/><path d="M438 310 l13 34 l13 -34 z" fill="{IV}"/><path d="M447 333 l4 11 l4 -11 z" fill="{NV}"/><rect x="438" y="150" width="26" height="10" fill="{NV}" opacity=".35"/></g>""")


def hourglass() -> str:
    return _wrap(f"""
<g filter="url(#sh)">
<rect x="220" y="40" width="160" height="22" rx="8" fill="url(#gold)"/><rect x="220" y="356" width="160" height="22" rx="8" fill="url(#gold)"/>
<path d="M238 62 h124 c0 70 -50 92 -50 147 c0 55 50 77 50 147 h-124 c0 -70 50 -92 50 -147 c0 -55 -50 -77 -50 -147 z" fill="{NV2}" stroke="{IV}" stroke-width="5"/>
<path d="M256 82 h88 c-6 40 -34 62 -44 92 c-10 -30 -38 -52 -44 -92 z" fill="url(#gold)"/>
<path d="M300 214 v100" stroke="{G}" stroke-width="3" stroke-dasharray="3 7"/>
<path d="M252 340 c14 -30 34 -40 48 -40 c14 0 34 10 48 40 z" fill="url(#gold)"/>
</g>
<g transform="translate(410 120)"><rect width="120" height="120" rx="16" fill="url(#paper)" filter="url(#sh)"/><rect width="120" height="34" rx="16" fill="{GD}"/><rect y="20" width="120" height="14" fill="{GD}"/>
<text x="60" y="95" text-anchor="middle" font-family="Cairo" font-weight="800" font-size="48" fill="{NV}">٣٠</text></g>
<path d="M150 150 a60 60 0 1 0 0.1 0" fill="none" stroke="{IV}" stroke-width="5" opacity=".9"/><path d="M150 112 v40 l26 16" stroke="{G}" stroke-width="6" stroke-linecap="round" fill="none"/>""")


def house() -> str:
    return _wrap(f"""
<g filter="url(#sh)">
<path d="M160 205 L300 85 L440 205" fill="none" stroke="url(#gold)" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>
<rect x="190" y="195" width="220" height="170" rx="8" fill="url(#paper)"/>
<rect x="270" y="270" width="60" height="95" rx="6" fill="{NV}"/><circle cx="318" cy="320" r="5" fill="{G}"/>
<rect x="210" y="225" width="44" height="40" rx="4" fill="{NV2}"/><rect x="346" y="225" width="44" height="40" rx="4" fill="{NV2}"/>
<path d="M232 225 v40 M210 245 h44 M368 225 v40 M346 245 h44" stroke="{G}" stroke-width="3"/>
<rect x="372" y="110" width="26" height="60" rx="3" fill="{IV}"/>
</g>
<g transform="translate(430 250) rotate(25)" filter="url(#sh)"><circle r="34" fill="none" stroke="url(#gold)" stroke-width="14"/><rect x="28" y="-8" width="110" height="16" rx="8" fill="url(#gold)"/>
<rect x="100" y="8" width="12" height="22" rx="3" fill="url(#gold)"/><rect x="120" y="8" width="12" height="16" rx="3" fill="url(#gold)"/></g>
<g transform="translate(70 250)"><rect width="110" height="140" rx="10" fill="url(#paper)" filter="url(#sh)"/>{_lines(16, 26, 78, 4, 20)}<circle cx="78" cy="112" r="16" fill="url(#gold)"/></g>""")


def worker() -> str:
    return _wrap(f"""
<g filter="url(#sh)">
<rect x="150" y="150" width="300" height="200" rx="22" fill="url(#gold)"/>
<path d="M245 150 v-26 a16 16 0 0 1 16 -16 h78 a16 16 0 0 1 16 16 v26" fill="none" stroke="{IV}" stroke-width="12"/>
<rect x="150" y="225" width="300" height="14" fill="{NV}" opacity=".25"/>
<rect x="282" y="214" width="36" height="36" rx="6" fill="{NV}"/><rect x="292" y="224" width="16" height="16" rx="3" fill="{G}"/>
</g>
<g transform="translate(395 70)" filter="url(#sh)"><rect width="150" height="96" rx="12" fill="url(#paper)"/><circle cx="38" cy="44" r="20" fill="{NV2}"/><path d="M14 84 a24 18 0 0 1 48 0" fill="{NV2}"/>
<rect x="74" y="28" width="60" height="9" rx="4.5" fill="{NV}"/><rect x="74" y="48" width="48" height="7" rx="3.5" fill="#c9bda3"/><rect x="74" y="64" width="54" height="7" rx="3.5" fill="#c9bda3"/></g>
<g transform="translate(60 80)"><path d="M60 0 l52 20 v40 c0 44 -26 72 -52 86 c-26 -14 -52 -42 -52 -86 v-40 z" fill="{NV2}" stroke="url(#gold)" stroke-width="7" filter="url(#sh)"/>
<path d="M38 68 l16 16 l30 -32" fill="none" stroke="{G}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/></g>""")


def documents() -> str:
    return _wrap(f"""
<g filter="url(#sh)"><path d="M130 130 h120 l26 26 h194 a14 14 0 0 1 14 14 v186 a14 14 0 0 1 -14 14 h-340 a14 14 0 0 1 -14 -14 v-212 a14 14 0 0 1 14 -14 z" fill="{GD}"/></g>
<g transform="rotate(-8 250 170)" filter="url(#sh)"><rect x="180" y="70" width="170" height="210" rx="10" fill="url(#paper)"/>{_lines(205, 110, 120, 6)}</g>
<g transform="rotate(7 360 170)" filter="url(#sh)"><rect x="290" y="80" width="170" height="210" rx="10" fill="#fffdf6"/><rect x="312" y="104" width="80" height="11" rx="5.5" fill="{NV}"/>{_lines(312, 134, 120, 5)}
<rect x="312" y="246" width="70" height="22" rx="6" fill="url(#gold)"/></g>
<path d="M116 212 h368 a14 14 0 0 1 13 18 l-36 138 a14 14 0 0 1 -13 10 h-292 a14 14 0 0 1 -13 -10 l-40 -138 a14 14 0 0 1 13 -18 z" fill="url(#gold)" filter="url(#sh)"/>
<rect x="262" y="262" width="76" height="20" rx="10" fill="{NV}" opacity=".5"/>""")


def family() -> str:
    return _wrap(f"""
<g filter="url(#sh)">
<circle cx="220" cy="120" r="38" fill="url(#gold)"/><path d="M150 300 c0 -70 30 -120 70 -120 s70 50 70 120 z" fill="url(#gold)"/>
<circle cx="380" cy="128" r="34" fill="{IV}"/><path d="M318 300 c0 -64 28 -112 62 -112 s62 48 62 112 z" fill="{IV}"/>
<circle cx="300" cy="200" r="26" fill="#f1d9a6"/><path d="M256 320 c0 -50 18 -84 44 -84 s44 34 44 84 z" fill="#f1d9a6"/>
</g>
<path d="M300 330 c-60 -40 -90 -70 -90 -100" fill="none" stroke="{IV}" stroke-width="0"/>
<path d="M300 392 c-36 -26 -60 -46 -60 -72 a30 30 0 0 1 60 -10 a30 30 0 0 1 60 10 c0 26 -24 46 -60 72 z" fill="#c0504d" opacity=".9" filter="url(#sh)"/>
<path d="M120 340 h360" stroke="{G}" stroke-width="4" stroke-linecap="round" opacity=".6"/>""")


def cheque() -> str:
    return _wrap(f"""
<g transform="rotate(-6 300 210)" filter="url(#sh)">
<rect x="90" y="110" width="420" height="200" rx="16" fill="url(#paper)"/>
<rect x="90" y="110" width="420" height="44" rx="16" fill="{NV2}"/><rect x="90" y="138" width="420" height="16" fill="{NV2}"/>
<rect x="114" y="124" width="120" height="14" rx="7" fill="{G}"/>
<rect x="114" y="180" width="250" height="8" rx="4" fill="#c9bda3"/><rect x="114" y="210" width="200" height="8" rx="4" fill="#c9bda3"/>
<rect x="390" y="172" width="96" height="36" rx="8" fill="none" stroke="{NV}" stroke-width="3"/><text x="438" y="198" text-anchor="middle" font-family="Cairo" font-weight="800" font-size="20" fill="{NV}">ج.م</text>
<path d="M330 270 q20 -24 38 0 t40 -2 t36 -6" fill="none" stroke="{NV}" stroke-width="4" stroke-linecap="round"/>
<text x="114" y="286" font-family="monospace" font-size="18" fill="#8a8170">⑈ 0012 ⑆ 4471 ⑈</text>
</g>
<g transform="translate(440 70)" filter="url(#sh)"><path d="M50 0 l46 82 h-92 z" fill="url(#gold)" stroke="{NV}" stroke-width="4" stroke-linejoin="round"/>
<rect x="45" y="26" width="10" height="32" rx="5" fill="{NV}"/><circle cx="50" cy="68" r="6" fill="{NV}"/></g>""")


SCENES = {"contract": contract, "hourglass": hourglass, "house": house, "worker": worker, "documents": documents, "family": family, "cheque": cheque}
