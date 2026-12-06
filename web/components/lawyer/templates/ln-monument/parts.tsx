import type { CSSProperties } from "react";

/** The name set on two lines, each carved up from behind a ledge (CSS only, so the text is in the HTML and the first paint never waits for JavaScript). */
export function MnName({ text, delay = 0 }: { text: string; delay?: number }) {
  const w = text.trim().split(/\s+/);
  const lines = w.length > 1 ? [w[0], w.slice(1).join(" ")] : [w[0]];
  return <>{lines.map((l, i) => <span key={i} className="mn-ln" dir="auto"><span style={{ "--i": i + delay } as CSSProperties}>{l}</span></span>)}</>;
}
