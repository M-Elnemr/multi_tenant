import { Fragment, type CSSProperties } from "react";

/** Headline that is drawn in word by word from behind a mask, slowly (CSS only: the text is in the HTML and the first paint never waits for JavaScript). */
export function AtWords({ text, delay = 0, className }: { text: string; delay?: number; className?: string }) {
  const words = text.trim().split(/\s+/);
  return (
    <span className={className} dir="auto">
      {words.map((w, i) => (
        <Fragment key={i}>
          <span className="at-w"><span style={{ "--i": i + delay } as CSSProperties}>{w}</span></span>
          {i < words.length - 1 ? " " : ""}
        </Fragment>
      ))}
    </span>
  );
}
