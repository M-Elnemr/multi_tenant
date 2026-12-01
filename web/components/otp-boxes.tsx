"use client";

import { useEffect, useRef } from "react";
import { latinDigits } from "./inputs";

/**
 * A one-time code as separate boxes: numeric keypad on phones, SMS/WhatsApp autofill, paste of the whole code, Arabic digits turned into Latin,
 * moving on by itself and back on delete. Always left-to-right so the digits read in the order they were sent, also on Arabic pages.
 */
export function OtpBoxes({ length = 4, value, onChange, onComplete, accent, invalid, disabled, autoFocus, label }: { length?: number; value: string; onChange: (v: string) => void; onComplete?: (v: string) => void; accent?: string; invalid?: boolean; disabled?: boolean; autoFocus?: boolean; label: string }) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length }, (_, i) => value[i] ?? "");
  const set = (v: string) => { const clean = latinDigits(v).replace(/\D/g, "").slice(0, length); onChange(clean); if (clean.length === length) onComplete?.(clean); return clean; };
  const focus = (i: number) => refs.current[Math.max(0, Math.min(length - 1, i))]?.focus();
  // when the code is cleared from outside (a wrong code), start again from the first box
  const had = useRef(false);
  useEffect(() => { if (value === "" && had.current) refs.current[0]?.focus(); had.current = value !== ""; }, [value]);

  return (
    <div dir="ltr" role="group" aria-label={label} className="flex justify-center gap-3">
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => { refs.current[i] = el; }}
          value={d}
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          aria-label={`${label} ${i + 1}`}
          maxLength={length}   // a paste or an autofill lands whole in the first box, then is spread
          disabled={disabled}
          autoFocus={autoFocus && i === 0}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => {
            const typed = latinDigits(e.target.value).replace(/\D/g, "");
            if (typed.length > 1) { const next = set((value.slice(0, i) + typed).slice(0, length)); focus(Math.min(next.length, length - 1)); return; }
            // typing into a code that is already complete starts a NEW code (otherwise every digit would re-submit a half-changed code and burn the tries)
            if (typed && value.length === length) { onChange(typed); focus(1); return; }
            const arr = digits.slice(); arr[i] = typed;
            const joined = arr.join("").slice(0, length);
            set(joined);
            if (typed && i < length - 1) focus(i + 1);
          }}
          onKeyDown={(e) => {
            if (e.key === "Backspace" && !digits[i] && i > 0) { e.preventDefault(); const arr = digits.slice(); arr[i - 1] = ""; set(arr.join("")); focus(i - 1); }
            else if (e.key === "ArrowLeft") { e.preventDefault(); focus(i - 1); }
            else if (e.key === "ArrowRight") { e.preventDefault(); focus(i + 1); }
          }}
          onPaste={(e) => { e.preventDefault(); const next = set(e.clipboardData.getData("text")); focus(Math.min(next.length, length - 1)); }}
          className={`h-16 w-14 rounded-2xl border bg-white text-center font-display text-3xl font-bold tabular-nums outline-none transition focus:ring-4 disabled:opacity-60 ${invalid ? "border-red-400 focus:ring-red-100" : "border-black/10 focus:border-black/40 focus:ring-black/5"}`}
          style={!invalid && d ? { borderColor: accent } : undefined}
        />
      ))}
    </div>
  );
}
