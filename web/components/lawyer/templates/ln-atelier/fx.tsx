"use client";

import Link from "next/link";
import { motion, useReducedMotion, useScroll, useSpring, useTransform } from "motion/react";
import { useRef, useState, type ReactNode } from "react";

/** Vertical rail on the page edge (wide screens): the lawyer's name set sideways and a hairline that fills as the page is read. */
export function AtRail({ label }: { label: string }) {
  const { scrollYProgress } = useScroll();
  const h = useSpring(scrollYProgress, { stiffness: 110, damping: 28, mass: 0.2 });
  const reduce = useReducedMotion();
  return (
    <aside className="at-rail" aria-hidden="true">
      <span className="at-rail-t">{label}</span>
      <i className="at-rail-l">{!reduce && <motion.b style={{ scaleY: h }} />}</i>
    </aside>
  );
}

/** Image revealed from behind a mask while its picture settles from a slight zoom. */
export function AtMask({ children, className }: { children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  if (reduce) return <div className={className}>{children}</div>;
  return (
    <motion.div className={className} initial={{ clipPath: "inset(0 0 100% 0)" }} whileInView={{ clipPath: "inset(0 0 0% 0)" }} viewport={{ once: true, margin: "0px 0px -10% 0px" }} transition={{ duration: 1.3, ease: [0.76, 0, 0.24, 1] }}>
      <motion.div initial={{ scale: 1.18 }} whileInView={{ scale: 1 }} viewport={{ once: true }} transition={{ duration: 1.9, ease: [0.16, 0.84, 0.24, 1] }} style={{ blockSize: "100%" }}>{children}</motion.div>
    </motion.div>
  );
}

export function AtParallax({ children, className, range = 40 }: { children: ReactNode; className?: string; range?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], [range, -range]);
  return <div ref={ref} className={className}><motion.div style={reduce ? undefined : { y }}>{children}</motion.div></div>;
}

/** Practice areas as chapters in a list: the one in focus opens to show its text and its link. Everything is in the HTML; on phones all chapters are open. */
export function AtDirectory({ items, more }: { items: { key: string; n: string; title: string; text: string }[]; more: string }) {
  const [on, setOn] = useState(0);
  return (
    <ol className="at-dir">
      {items.map((a, i) => (
        <li key={a.key} data-on={on === i} onPointerEnter={(e) => { if (e.pointerType === "mouse") setOn(i); }} onFocus={() => setOn(i)}>
          <Link href={`/areas/${encodeURIComponent(a.key)}`}>
            <span className="at-dir-n">{a.n}</span>
            <span className="at-dir-b"><h3>{a.title}</h3><span className="at-dir-d"><span><span className="at-dir-p">{a.text}</span><span className="at-dir-go">{more}</span></span></span></span>
            <i className="at-dir-a" aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ol>
  );
}

/** One large quote at a time, cross-fading, with numbered dots. Every quote is in the HTML. */
export function AtQuotes({ items }: { items: { name: string; text: string; rating: number }[] }) {
  const [i, setI] = useState(0);
  return (
    <div className="at-qs">
      <div className="at-qs-s">
        {items.map((q, k) => (
          <figure key={k} className="at-q" data-on={k === i} aria-hidden={k === i ? undefined : true}>
            <blockquote><p>{q.text}</p></blockquote>
            <figcaption><b>{q.name}</b>{q.rating > 0 && <span role="img" aria-label={`${q.rating}/5`}>{"★".repeat(Math.max(0, Math.min(5, q.rating)))}</span>}</figcaption>
          </figure>
        ))}
      </div>
      {items.length > 1 && (
        <div className="at-qs-n" role="group">
          {items.map((q, k) => <button key={k} type="button" aria-pressed={k === i} onClick={() => setI(k)}>{String(k + 1).padStart(2, "0")}</button>)}
        </div>
      )}
    </div>
  );
}

export function AtAccordion({ items }: { items: { q: string; a: string }[] }) {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="at-acc">
      {items.map((f, i) => {
        const on = open === i;
        return (
          <div key={i} className="at-acc-i" data-open={on}>
            <h3><button type="button" id={`at-q${i}`} aria-expanded={on} aria-controls={`at-a${i}`} onClick={() => setOpen(on ? null : i)}><em>{String(i + 1).padStart(2, "0")}</em><span>{f.q}</span><i aria-hidden="true" /></button></h3>
            <div className="at-acc-p" id={`at-a${i}`} role="region" aria-labelledby={`at-q${i}`}><div><p>{f.a}</p></div></div>
          </div>
        );
      })}
    </div>
  );
}
