import { contrast, isHex, luminance, readableOn, type ThemeTokens } from "./theme";
import type { FullPalette } from "./template-palettes";

/**
 * The colour picker asks for three colours only (page background, main colour, highlight colour). Everything else a design needs (text, panels, borders,
 * button text...) is worked out here so the result is always readable; the design's own CSS then keeps each colour in a safe range on top of that.
 */
export type Picks = { bg: string; primary: string; accent: string };

const rgb = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a: string, b: string, t: number) => { const x = rgb(a), y = rgb(b); return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join(""); };
const dist = (a: string, b: string) => { const x = rgb(a), y = rgb(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
export const isDarkPalette = (p: ThemeTokens) => !!p.bg && luminance(p.bg) < 0.18;

export const picksOf = (t: ThemeTokens, base: FullPalette): Picks => ({ bg: isHex(t.bg) ? t.bg : base.bg, primary: isHex(t.primary) ? t.primary : base.primary, accent: isHex(t.accent) ? t.accent : base.accent });
export const samePicks = (a: Picks, b: Picks) => a.bg.toLowerCase() === b.bg.toLowerCase() && a.primary.toLowerCase() === b.primary.toLowerCase() && a.accent.toLowerCase() === b.accent.toLowerCase();

/** The full token set for three picks, laid out the way the design's own palette (`base`) is: same light or dark scheme, same role for each colour. */
export function deriveTokens(p: Picks, base: FullPalette): ThemeTokens {
  const dark = isDarkPalette(base);
  const bg = p.bg.toLowerCase(), primary = p.primary.toLowerCase(), accent = p.accent.toLowerCase();
  const bg2 = dark ? mix(bg, "#ffffff", 0.05) : mix(bg, "#000000", 0.04);
  const surface = dark ? mix(bg, "#ffffff", 0.08) : mix(bg, "#ffffff", 0.6);
  let text = dark ? mix("#ffffff", bg, 0.06) : mix("#111111", bg, 0.12);
  if (contrast(text, bg) < 7) text = readableOn(bg);
  let k = 0.35, text2 = mix(text, bg, k);
  while (contrast(text2, bg) < 4.5 && k > 0.05) { k -= 0.05; text2 = mix(text, bg, k); }
  const border = mix(bg, text, 0.14);
  const secondary = dist(base.secondary, base.accent) < dist(base.secondary, base.primary) ? mix(accent, dark ? "#ffffff" : "#000000", 0.25) : mix(primary, dark ? "#ffffff" : "#000000", 0.15);
  const btnBg = dist(base.btnBg, base.accent) <= dist(base.btnBg, base.primary) ? accent : primary;
  return { primary, secondary, accent, bg, bg2, surface, text, text2, btnBg, btnText: readableOn(btnBg), border };
}

/** Ready-made colour sets, shown as one-tap choices. Names are i18n keys under lw.pick.set.*; light sets suit light designs, dark sets suit dark designs. */
export const PRESETS: { id: string; dark: boolean; picks: Picks }[] = [
  { id: "ocean", dark: false, picks: { bg: "#f6fafc", primary: "#0b4a73", accent: "#1d8fd1" } },
  { id: "forest", dark: false, picks: { bg: "#f6f8f3", primary: "#1f4d33", accent: "#6a9a3a" } },
  { id: "sunset", dark: false, picks: { bg: "#fbf6f0", primary: "#7a2e12", accent: "#d9701f" } },
  { id: "berry", dark: false, picks: { bg: "#fbf5f8", primary: "#5c1236", accent: "#b8326b" } },
  { id: "royal", dark: false, picks: { bg: "#f7f7fd", primary: "#26226b", accent: "#5b4bd6" } },
  { id: "sand", dark: false, picks: { bg: "#f6f1e7", primary: "#4a3a22", accent: "#a6812f" } },
  { id: "graphite", dark: true, picks: { bg: "#101216", primary: "#d9dde3", accent: "#4db3e6" } },
  { id: "midnight", dark: true, picks: { bg: "#0a0f1c", primary: "#8fb4ff", accent: "#5eb0ff" } },
  { id: "wine", dark: true, picks: { bg: "#2a0a12", primary: "#5a1626", accent: "#d9a65b" } },
  { id: "emerald", dark: true, picks: { bg: "#06231c", primary: "#0f5a47", accent: "#d6b45a" } },
  { id: "plum", dark: true, picks: { bg: "#1a1026", primary: "#4b2a73", accent: "#e0a6ff" } },
  { id: "ink", dark: true, picks: { bg: "#0b0b0d", primary: "#c9a96a", accent: "#e8d3a2" } },
];

/** A page colour that suits the design: dark designs keep a deep background, light designs a pale one (the picked hue is kept, only its lightness moves). */
export function fitBg(hex: string, dark: boolean): string {
  let c = hex.toLowerCase();
  if (dark) { for (let i = 0; i < 12 && luminance(c) > 0.04; i++) c = mix(c, "#000000", 0.2); }
  else { for (let i = 0; i < 12 && luminance(c) < 0.7; i++) c = mix(c, "#ffffff", 0.2); }
  return c;
}
