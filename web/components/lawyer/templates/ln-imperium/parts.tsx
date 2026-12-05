import { Fragment, type CSSProperties } from "react";

/** Roman numerals for chapter and list numbering. */
export function roman(n: number): string {
  let x = Math.max(1, Math.min(Math.floor(n), 3999)); let r = "";
  for (const [v, k] of [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]] as [number, string][]) while (x >= v) { r += k; x -= v; }
  return r;
}

/** Headline carved in word by word: each word rises from behind a ledge (CSS only, so the text is in the HTML and the first paint never waits for JavaScript). */
export function ImWords({ text, delay = 0, className }: { text: string; delay?: number; className?: string }) {
  const words = text.trim().split(/\s+/);
  return (
    <span className={className} dir="auto">
      {words.map((w, i) => (
        <Fragment key={i}>
          <span className="im-w"><span style={{ "--i": i + delay } as CSSProperties}>{w}</span></span>
          {i < words.length - 1 ? " " : ""}
        </Fragment>
      ))}
    </span>
  );
}
