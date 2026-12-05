"use client";

import Link from "next/link";
import { motion, useReducedMotion, useScroll, useSpring, useTransform } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";

/** Thin gold bar across the top that fills as the page is read. */
export function NxProgress() {
  const { scrollYProgress } = useScroll();
  const x = useSpring(scrollYProgress, { stiffness: 120, damping: 28, mass: 0.2 });
  const reduce = useReducedMotion();
  if (reduce) return null;
  return <motion.i className="nx-bar" style={{ scaleX: x }} aria-hidden="true" />;
}

/** Section with a soft light that follows the pointer (fine pointers only; touch and reduced-motion get the still light). */
export function NxSpot({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  useEffect(() => {
    const el = ref.current;
    if (!el || reduce || !window.matchMedia("(pointer: fine)").matches) return;
    let raf = 0;
    const move = (e: PointerEvent) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => { const r = el.getBoundingClientRect(); el.style.setProperty("--mx", `${e.clientX - r.left}px`); el.style.setProperty("--my", `${e.clientY - r.top}px`); });
    };
    el.addEventListener("pointermove", move);
    return () => { el.removeEventListener("pointermove", move); cancelAnimationFrame(raf); };
  }, [reduce]);
  return <section ref={ref} className={className}>{children}</section>;
}

/** Link that leans a few pixels toward the pointer. Desktop with a mouse only. */
export function NxMagnet({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLAnchorElement>(null);
  const reduce = useReducedMotion();
  const on = (e: React.PointerEvent) => {
    const el = ref.current; if (!el || reduce || e.pointerType !== "mouse") return;
    const r = el.getBoundingClientRect();
    el.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * 0.14}px, ${(e.clientY - r.top - r.height / 2) * 0.22}px)`;
  };
  return <Link ref={ref} href={href} className={className} onPointerMove={on} onPointerLeave={() => { if (ref.current) ref.current.style.transform = ""; }}>{children}</Link>;
}

/** Practice areas as a horizontal strip of cards (scroll, swipe or use the arrows). All text is in the HTML. */
export function NxPanels({ items, more }: { items: { key: string; n: string; title: string; text: string }[]; more: string }) {
  const [on, setOn] = useState(0);
  const ref = useRef<HTMLUListElement>(null);
  const go = (dir: 1 | -1) => {
    const el = ref.current; if (!el) return;
    const rtl = getComputedStyle(el).direction === "rtl";
    el.scrollBy({ left: dir * (rtl ? -1 : 1) * Math.min(el.clientWidth * 0.8, 440), behavior: "smooth" });
  };
  return (
    <div className="nx-pw">
      <ul className="nx-panels" ref={ref}>
        {items.map((a, i) => (
          <li key={a.key} data-on={on === i} onPointerEnter={(e) => { if (e.pointerType === "mouse") setOn(i); }} onFocus={() => setOn(i)}>
            <Link href={`/areas/${encodeURIComponent(a.key)}`} className="nx-panel">
              <span className="nx-panel-n">{a.n}</span>
              <span className="nx-panel-b"><h3>{a.title}</h3><p>{a.text}</p><span className="nx-panel-go">{more}<i aria-hidden="true" /></span></span>
            </Link>
          </li>
        ))}
      </ul>
      {items.length > 2 && (
        <div className="nx-pw-nav" aria-hidden="true">
          <button type="button" tabIndex={-1} onClick={() => go(-1)}><i className="nx-ar nx-ar-p" /></button>
          <button type="button" tabIndex={-1} onClick={() => go(1)}><i className="nx-ar" /></button>
        </div>
      )}
    </div>
  );
}

/** Sticky storytelling: the steps scroll on one side while a pinned card on the other follows the step in view. */
export function NxStory({ steps }: { steps: { n: string; title: string; text: string }[] }) {
  const [on, setOn] = useState(0);
  const refs = useRef<(HTMLLIElement | null)[]>([]);
  useEffect(() => {
    const io = new IntersectionObserver((es) => { es.forEach((e) => { if (e.isIntersecting) setOn(Number((e.target as HTMLElement).dataset.i)); }); }, { rootMargin: "-45% 0px -45% 0px" });
    refs.current.forEach((r) => r && io.observe(r));
    return () => io.disconnect();
  }, []);
  return (
    <div className="nx-story">
      <div className="nx-story-pin" aria-hidden="true">
        <div className="nx-card">
          <span className="nx-card-n" key={on}>{steps[on].n}</span>
          <span className="nx-card-t" key={`t${on}`}>{steps[on].title}</span>
          <span className="nx-card-dots">{steps.map((_, i) => <i key={i} data-on={i <= on} />)}</span>
        </div>
      </div>
      <ol className="nx-story-l">
        {steps.map((s, i) => (
          <li key={i} data-i={i} data-on={on === i} ref={(el) => { refs.current[i] = el; }}><span>{s.n}</span><h3>{s.title}</h3><p>{s.text}</p></li>
        ))}
      </ol>
    </div>
  );
}

/** Vertical rule that draws itself as the timeline scrolls through the viewport. */
export function NxTimeline({ items }: { items: { year: string; title: string; place: string }[] }) {
  const ref = useRef<HTMLOListElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 80%", "end 60%"] });
  const h = useTransform(scrollYProgress, [0, 1], ["0%", "100%"]);
  return (
    <ol className="nx-tl" ref={ref}>
      <motion.i className="nx-tl-line" style={{ height: reduce ? "100%" : h }} aria-hidden="true" />
      {items.map((e, i) => <li key={i}><span dir="ltr">{e.year}</span><div><b>{e.title}</b>{e.place && <small>{e.place}</small>}</div></li>)}
    </ol>
  );
}

/** One large quote at a time with previous / next. Every quote is in the HTML. */
export function NxQuotes({ items, prev, next }: { items: { name: string; text: string; rating: number }[]; prev: string; next: string }) {
  const [i, setI] = useState(0);
  const n = items.length;
  return (
    <div className="nx-qs">
      <div className="nx-qs-stage">
        {items.map((q, k) => (
          <figure key={k} className="nx-q" data-on={k === i} aria-hidden={k === i ? undefined : true}>
            <blockquote><p>{q.text}</p></blockquote>
            <figcaption><b>{q.name}</b>{q.rating > 0 && <span role="img" aria-label={`${q.rating}/5`}>{"★".repeat(Math.max(0, Math.min(5, q.rating)))}</span>}</figcaption>
          </figure>
        ))}
      </div>
      {n > 1 && (
        <div className="nx-qs-nav">
          <button type="button" onClick={() => setI((i + n - 1) % n)} aria-label={prev}><i className="nx-ar nx-ar-p" /></button>
          <span aria-hidden="true">{String(i + 1).padStart(2, "0")} / {String(n).padStart(2, "0")}</span>
          <button type="button" onClick={() => setI((i + 1) % n)} aria-label={next}><i className="nx-ar" /></button>
        </div>
      )}
    </div>
  );
}

export function NxAccordion({ items }: { items: { q: string; a: string }[] }) {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="nx-acc">
      {items.map((f, i) => {
        const on = open === i;
        return (
          <div key={i} className="nx-acc-i" data-open={on}>
            <h3><button type="button" id={`nx-q${i}`} aria-expanded={on} aria-controls={`nx-a${i}`} onClick={() => setOpen(on ? null : i)}><span>{f.q}</span><i aria-hidden="true" /></button></h3>
            <div className="nx-acc-p" id={`nx-a${i}`} role="region" aria-labelledby={`nx-q${i}`}><div><p>{f.a}</p></div></div>
          </div>
        );
      })}
    </div>
  );
}

/** Image that drifts slowly against the scroll (transform only). */
export function NxParallax({ children, className, range = 40 }: { children: ReactNode; className?: string; range?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], [range, -range]);
  return <div ref={ref} className={className}><motion.div style={reduce ? undefined : { y }}>{children}</motion.div></div>;
}
