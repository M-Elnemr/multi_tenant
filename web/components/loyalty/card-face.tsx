"use client";

/** What a loyalty card looks like (the same look the wallet cards get): shop logo and title, the balance or the stamps, the member and the card's QR. */
export type CardFaceData = {
  title: string;
  logoUrl?: string | null;
  color: string;
  textColor: string;
  type: "POINTS" | "STAMPS" | "CASHBACK";
  points?: number;
  stamps?: number;
  stampsNeeded: number;
  rewardText?: string;
  currency?: string;
  name?: string;
  message?: string;
  qr?: string | null;
  labels: { points: string; cashback: string; stamps: string; reward: string; member: string; news: string };
};

export function CardFace({ d, className = "" }: { d: CardFaceData; className?: string }) {
  const stamps = Math.min(d.stamps ?? 0, d.stampsNeeded);
  return (
    <div className={`relative w-full max-w-[360px] overflow-hidden rounded-[22px] p-5 shadow-[0_18px_40px_-18px_rgb(0_0_0/.45)] ${className}`} style={{ background: d.color, color: d.textColor }}>
      <div className="pointer-events-none absolute -end-16 -top-16 h-44 w-44 rounded-full opacity-15" style={{ background: d.textColor }} />
      <div className="flex items-center gap-3">
        {d.logoUrl ? <img src={d.logoUrl} alt="" className="h-10 w-10 rounded-full bg-white object-cover" /> : <span className="h-10 w-10 rounded-full bg-white/25" />}
        <p className="min-w-0 flex-1 truncate text-[17px] font-bold">{d.title}</p>
      </div>
      {d.type === "STAMPS" ? (
        <div className="mt-5">
          <p className="text-[11px] font-semibold uppercase tracking-wide opacity-75">{d.labels.stamps}</p>
          <div className="mt-2 flex flex-wrap gap-1.5" dir="ltr">
            {Array.from({ length: d.stampsNeeded }).map((_, i) => (
              <span key={i} className="grid h-7 w-7 place-items-center rounded-full border-2 text-[13px]" style={{ borderColor: d.textColor, background: i < stamps ? d.textColor : "transparent", color: d.color }}>{i < stamps ? "★" : ""}</span>
            ))}
          </div>
          {d.rewardText && <p className="mt-2 text-[12.5px] opacity-90">{d.labels.reward}: <b>{d.rewardText}</b></p>}
        </div>
      ) : (
        <div className="mt-5">
          <p className="text-[11px] font-semibold uppercase tracking-wide opacity-75">{d.type === "CASHBACK" ? d.labels.cashback : d.labels.points}</p>
          <p className="mt-1 text-[34px] font-extrabold leading-none tnum" dir="ltr">{(d.points ?? 0).toLocaleString("en-US")}{d.type === "CASHBACK" && d.currency ? <span className="ms-1 text-[15px] font-bold opacity-80">{d.currency}</span> : null}</p>
        </div>
      )}
      <div className="mt-5 flex items-end justify-between gap-3">
        <div className="min-w-0 text-[12px]">
          {d.name ? <><p className="opacity-70">{d.labels.member}</p><p className="truncate font-semibold">{d.name}</p></> : null}
          {d.message ? <p className="mt-2 line-clamp-2 opacity-90"><b>{d.labels.news}:</b> {d.message}</p> : null}
        </div>
        {d.qr ? <img src={d.qr} alt="" className="h-20 w-20 shrink-0 rounded-lg bg-white p-1" /> : null}
      </div>
    </div>
  );
}

/** "Add to Apple Wallet" / "Save to Google Wallet" in the platforms' own black style. */
export function WalletButtons({ appleUrl, googleUrl, labels }: { appleUrl?: string | null; googleUrl?: string | null; labels: { apple: string; google: string } }) {
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
  const ios = /iPhone|iPad|iPod|Macintosh/.test(ua) && !/Android/.test(ua);
  const android = /Android/.test(ua);
  const showApple = appleUrl && !android;
  const showGoogle = googleUrl && !(ios && /iPhone|iPad|iPod/.test(ua));
  if (!showApple && !showGoogle) return null;
  const cls = "inline-flex h-12 items-center justify-center gap-2 rounded-[12px] bg-black px-5 text-[14px] font-semibold text-white shadow-sm transition hover:bg-neutral-800";
  return (
    <div className="flex flex-wrap justify-center gap-2.5">
      {showApple && <a href={appleUrl!} className={cls}><svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden><path d="M16.37 12.6c-.02-2.2 1.8-3.26 1.88-3.31-1.03-1.5-2.62-1.7-3.19-1.73-1.36-.14-2.65.8-3.34.8-.69 0-1.75-.78-2.88-.76-1.48.02-2.85.86-3.61 2.19-1.54 2.67-.39 6.62 1.11 8.79.73 1.06 1.6 2.25 2.75 2.21 1.1-.04 1.52-.71 2.85-.71s1.71.71 2.88.69c1.19-.02 1.94-1.08 2.67-2.15.84-1.23 1.19-2.42 1.21-2.48-.03-.01-2.32-.89-2.33-3.54zM14.18 6.13c.61-.74 1.02-1.76.91-2.78-.88.04-1.94.59-2.57 1.32-.56.65-1.06 1.69-.93 2.69.98.08 1.98-.5 2.59-1.23z"/></svg>{labels.apple}</a>}
      {showGoogle && <a href={googleUrl!} target="_blank" rel="noopener" className={cls}><svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden><path fill="#4285F4" d="M21.6 12.23c0-.68-.06-1.36-.18-2.02H12v3.83h5.4a4.62 4.62 0 0 1-2 3.03v2.5h3.23c1.9-1.75 2.97-4.32 2.97-7.34z"/><path fill="#34A853" d="M12 22c2.7 0 4.97-.9 6.63-2.43l-3.23-2.5c-.9.6-2.04.95-3.4.95-2.6 0-4.81-1.76-5.6-4.12H3.07v2.58A10 10 0 0 0 12 22z"/><path fill="#FBBC04" d="M6.4 13.9a6 6 0 0 1 0-3.8V7.52H3.07a10 10 0 0 0 0 8.96L6.4 13.9z"/><path fill="#EA4335" d="M12 5.98c1.47 0 2.79.5 3.83 1.5l2.86-2.86A9.6 9.6 0 0 0 12 2 10 10 0 0 0 3.07 7.52L6.4 10.1C7.19 7.74 9.4 5.98 12 5.98z"/></svg>{labels.google}</a>}
    </div>
  );
}
