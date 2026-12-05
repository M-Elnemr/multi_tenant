import { Fragment, type CSSProperties, type ReactNode } from "react";

/** Headline that rises word by word (CSS only, so the text is in the HTML and the first paint never waits for JavaScript). The last `grad` words get the gold gradient. */
export function NxWords({ text, grad = 0, delay = 0, className }: { text: string; grad?: number; delay?: number; className?: string }) {
  const words = text.trim().split(/\s+/);
  return (
    <span className={className} dir="auto">
      {words.map((w, i) => (
        <Fragment key={i}>
          <span className="nx-w"><span className={i >= words.length - grad ? "nx-grad" : undefined} style={{ "--i": i + delay } as CSSProperties}>{w}</span></span>
          {i < words.length - 1 ? " " : ""}
        </Fragment>
      ))}
    </span>
  );
}

/** Row of items repeated twice for an endless ticker. The second copy is hidden from assistive tech. */
export function NxMarquee({ items, label }: { items: ReactNode[]; label: string }) {
  return (
    <div className="nx-mq" role="group" aria-label={label}>
      <div className="nx-mq-t">
        {[0, 1].map((k) => <ul key={k} aria-hidden={k === 1 ? true : undefined}>{items.map((it, i) => <li key={i}>{it}</li>)}</ul>)}
      </div>
    </div>
  );
}
