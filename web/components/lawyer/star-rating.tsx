"use client";

/** Tap-to-choose star rating (1-5), gold. Used for the client reviews the lawyer shows on the website. */
export function StarRating({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} dir="ltr" className="inline-flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n}`} onClick={() => onChange(n)}
          className={`grid h-10 w-9 place-items-center text-[26px] leading-none transition active:scale-90 ${n <= value ? "text-amber-400 drop-shadow-[0_1px_1px_rgb(180_83_9/.4)]" : "text-slate-300 hover:text-amber-300"}`}>★</button>
      ))}
    </div>
  );
}
