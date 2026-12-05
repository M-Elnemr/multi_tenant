"use client";

import { motion, useReducedMotion, useScroll, useSpring, useTransform } from "motion/react";
import { useRef, useState, type ReactNode } from "react";

/** The colonnade behind the hero: tall fluted pilasters that rise one after another and drift at slightly different speeds as the page scrolls. */
export function ImColumns({ count = 7 }: { count?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const ys = [useTransform(scrollYProgress, [0, 1], [0, 40]), useTransform(scrollYProgress, [0, 1], [0, 90]), useTransform(scrollYProgress, [0, 1], [0, 20])];
  return (
    <div className="im-cols" ref={ref} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <motion.i key={i} className="im-col" style={{ "--k": i, ...(reduce ? {} : { y: ys[i % 3] }) } as never} />
      ))}
    </div>
  );
}

/** Thin brass line along the top of the screen that fills as the page is read. */
export function ImProgress() {
  const { scrollYProgress } = useScroll();
  const x = useSpring(scrollYProgress, { stiffness: 120, damping: 28, mass: 0.2 });
  const reduce = useReducedMotion();
  if (reduce) return null;
  return <motion.i className="im-bar" style={{ scaleX: x }} aria-hidden="true" />;
}

/** One large quotation at a time with Roman-numeral tabs. Every quotation is in the HTML. */
export function ImQuotes({ items, labels }: { items: { name: string; text: string; rating: number }[]; labels: string[] }) {
  const [i, setI] = useState(0);
  return (
    <div className="im-qs">
      <div className="im-qs-s">
        {items.map((q, k) => (
          <figure key={k} className="im-q" data-on={k === i} aria-hidden={k === i ? undefined : true}>
            <blockquote><p>{q.text}</p></blockquote>
            <figcaption><b>{q.name}</b>{q.rating > 0 && <span role="img" aria-label={`${q.rating}/5`}>{"★".repeat(Math.max(0, Math.min(5, q.rating)))}</span>}</figcaption>
          </figure>
        ))}
      </div>
      {items.length > 1 && (
        <div className="im-qs-n" role="group">{items.map((_, k) => <button key={k} type="button" aria-pressed={k === i} onClick={() => setI(k)}>{labels[k]}</button>)}</div>
      )}
    </div>
  );
}

export function ImAccordion({ items, labels }: { items: { q: string; a: string }[]; labels: string[] }) {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="im-acc">
      {items.map((f, i) => {
        const on = open === i;
        return (
          <div key={i} className="im-acc-i" data-open={on}>
            <h3><button type="button" id={`im-q${i}`} aria-expanded={on} aria-controls={`im-a${i}`} onClick={() => setOpen(on ? null : i)}><em>{labels[i]}</em><span>{f.q}</span><i aria-hidden="true" /></button></h3>
            <div className="im-acc-p" id={`im-a${i}`} role="region" aria-labelledby={`im-q${i}`}><div><p>{f.a}</p></div></div>
          </div>
        );
      })}
    </div>
  );
}

export function ImParallax({ children, className, range = 30 }: { children: ReactNode; className?: string; range?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], [range, -range]);
  return <div ref={ref} className={className}><motion.div style={reduce ? undefined : { y }}>{children}</motion.div></div>;
}
