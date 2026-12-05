"use client";

import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import { useRef, useState, type ReactNode } from "react";

/** Gentle vertical drift of an image while it crosses the screen (transform only). Off with reduced motion. */
export function LcParallax({ children, className, range = 36 }: { children: ReactNode; className?: string; range?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], [range, -range]);
  return <div ref={ref} className={className}><motion.div style={reduce ? undefined : { y }}>{children}</motion.div></div>;
}

/** Accessible accordion. The answers stay in the HTML (search engines and screen readers see them); the panel animates by grid rows. */
export function LcAccordion({ items }: { items: { q: string; a: string }[] }) {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="lc-acc">
      {items.map((f, i) => {
        const on = open === i;
        return (
          <div key={i} className="lc-acc-i" data-open={on}>
            <h3><button type="button" id={`lc-q${i}`} aria-expanded={on} aria-controls={`lc-a${i}`} onClick={() => setOpen(on ? null : i)}><span>{f.q}</span><i aria-hidden="true" /></button></h3>
            <div className="lc-acc-p" id={`lc-a${i}`} role="region" aria-labelledby={`lc-q${i}`}><div><p>{f.a}</p></div></div>
          </div>
        );
      })}
    </div>
  );
}
