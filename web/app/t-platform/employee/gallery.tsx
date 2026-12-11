"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Img = { src: string; full: string; caption: string };

/** Project pictures: a grid of thumbnails and a keyboard-friendly lightbox (arrows, Escape, focus returns to the thumbnail). Pictures are plain <img> tags in the page, so they stay crawlable. */
export function Gallery({ images, labels }: { images: Img[]; labels: { next: string; prev: string; close: string } }) {
  const [open, setOpen] = useState<number | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const close = useCallback(() => { setOpen(null); opener.current?.focus(); }, []);
  useEffect(() => {
    if (open === null) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      else if (e.key === "ArrowRight") setOpen((i) => (i === null ? i : (i + (document.dir === "rtl" ? -1 : 1) + images.length) % images.length));
      else if (e.key === "ArrowLeft") setOpen((i) => (i === null ? i : (i + (document.dir === "rtl" ? 1 : -1) + images.length) % images.length));
    };
    document.addEventListener("keydown", key);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", key); document.body.style.overflow = ""; };
  }, [open, images.length, close]);
  return (
    <>
      <ul className="pf-gallery">
        {images.map((im, i) => (
          <li key={im.src}>
            <button type="button" onClick={(e) => { opener.current = e.currentTarget; setOpen(i); }} aria-label={im.caption || `${i + 1}`}>
              <img src={im.src} alt={im.caption} loading={i < 2 ? "eager" : "lazy"} decoding="async" />
            </button>
          </li>
        ))}
      </ul>
      {open !== null && (
        <div className="pf-lightbox" role="dialog" aria-modal="true" aria-label={images[open].caption || "Gallery"} onClick={close}>
          <button type="button" className="pf-lb-close" onClick={close} aria-label={labels.close} autoFocus>✕</button>
          {images.length > 1 && <button type="button" className="pf-lb-nav pf-lb-prev" aria-label={labels.prev} onClick={(e) => { e.stopPropagation(); setOpen((open - 1 + images.length) % images.length); }}>‹</button>}
          <figure onClick={(e) => e.stopPropagation()}>
            <img src={images[open].full} alt={images[open].caption} />
            {images[open].caption && <figcaption>{images[open].caption}</figcaption>}
          </figure>
          {images.length > 1 && <button type="button" className="pf-lb-nav pf-lb-next" aria-label={labels.next} onClick={(e) => { e.stopPropagation(); setOpen((open + 1) % images.length); }}>›</button>}
        </div>
      )}
    </>
  );
}
