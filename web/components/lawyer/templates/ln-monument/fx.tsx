"use client";

import { motion, useReducedMotion, useScroll, useSpring, useTransform } from "motion/react";
import { useRef, useState, type ReactNode } from "react";

/** A thin bronze line along the top of the screen that fills as the page is read. */
export function MnProgress() {
  const { scrollYProgress } = useScroll();
  const x = useSpring(scrollYProgress, { stiffness: 120, damping: 28, mass: 0.2 });
  const reduce = useReducedMotion();
  if (reduce) return null;
  return <motion.i className="mn-bar" style={{ scaleX: x }} aria-hidden="true" />;
}

/** The beam of the balance: a vertical line that fills with bronze as the list scrolls through the screen. */
export function MnBeam({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 75%", "end 55%"] });
  const h = useTransform(scrollYProgress, [0, 1], ["0%", "100%"]);
  return <div ref={ref} className={className}><i className="mn-beam-l" aria-hidden="true"><motion.b style={{ height: reduce ? "100%" : h }} /></i>{children}</div>;
}

/** One quotation at a time, cross-fading, with numbered tabs. Every quotation is in the HTML. */
export function MnQuotes({ items, labels }: { items: { name: string; text: string; rating: number }[]; labels: string[] }) {
  const [i, setI] = useState(0);
  return (
    <div className="mn-qs">
      <div className="mn-qs-s">
        {items.map((q, k) => (
          <figure key={k} className="mn-q" data-on={k === i} aria-hidden={k === i ? undefined : true}>
            <blockquote><p>{q.text}</p></blockquote>
            <figcaption><b>{q.name}</b>{q.rating > 0 && <span role="img" aria-label={`${q.rating}/5`}>{"★".repeat(Math.max(0, Math.min(5, q.rating)))}</span>}</figcaption>
          </figure>
        ))}
      </div>
      {items.length > 1 && <div className="mn-qs-n" role="group">{items.map((_, k) => <button key={k} type="button" aria-pressed={k === i} onClick={() => setI(k)}>{labels[k]}</button>)}</div>}
    </div>
  );
}

export function MnAccordion({ items, labels }: { items: { q: string; a: string }[]; labels: string[] }) {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="mn-acc">
      {items.map((f, i) => {
        const on = open === i;
        return (
          <div key={i} className="mn-acc-i" data-open={on}>
            <h3><button type="button" id={`mn-q${i}`} aria-expanded={on} aria-controls={`mn-a${i}`} onClick={() => setOpen(on ? null : i)}><em>{labels[i]}</em><span>{f.q}</span><i aria-hidden="true" /></button></h3>
            <div className="mn-acc-p" id={`mn-a${i}`} role="region" aria-labelledby={`mn-q${i}`}><div><p>{f.a}</p></div></div>
          </div>
        );
      })}
    </div>
  );
}

export function MnParallax({ children, className, range = 24 }: { children: ReactNode; className?: string; range?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], [range, -range]);
  return <div ref={ref} className={className}><motion.div style={reduce ? undefined : { y }}>{children}</motion.div></div>;
}
