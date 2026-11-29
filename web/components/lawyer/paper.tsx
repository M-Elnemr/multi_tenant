"use client";

import type { ReactNode } from "react";
import { useI18n } from "@/components/i18n-provider";
import { Icon } from "@/components/icons";
import { Button } from "@/components/ui";

export type Letterhead = { title?: string; displayName: string; barLevel?: string; barNumber?: string; phone?: string; email?: string; officeAddress?: string; officeCity?: string };

/** Inline styles only: the paper is printed from its own window, where the app's CSS is not loaded. */
export const P = {
  page: { fontFamily: "Cairo, 'IBM Plex Sans Arabic', system-ui, sans-serif", color: "#14213d", background: "#fff", padding: 32, maxWidth: 760, margin: "0 auto", lineHeight: 1.6, fontSize: 14 },
  head: { display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, borderBottom: "2px solid #b08d57", paddingBottom: 14, marginBottom: 18 },
  office: { fontSize: 20, fontWeight: 800, margin: 0 },
  muted: { color: "#5b6476", margin: 0, fontSize: 12.5 },
  docTitle: { fontSize: 18, fontWeight: 800, margin: 0, textAlign: "end" as const },
  table: { width: "100%", borderCollapse: "collapse" as const, marginTop: 8 },
  th: { textAlign: "start" as const, fontSize: 12, color: "#5b6476", borderBottom: "1px solid #d9dde5", padding: "6px 4px" },
  td: { borderBottom: "1px solid #eef0f4", padding: "7px 4px", verticalAlign: "top" as const },
  num: { textAlign: "end" as const, whiteSpace: "nowrap" as const, fontVariantNumeric: "tabular-nums" },
  total: { display: "flex", justifyContent: "space-between", fontWeight: 800, fontSize: 16, borderTop: "2px solid #14213d", paddingTop: 10, marginTop: 10 },
  foot: { marginTop: 36, display: "flex", justifyContent: "space-between", gap: 16, fontSize: 12.5, color: "#5b6476" },
};

export function PaperHead({ office, title, sub }: { office: Letterhead; title: string; sub?: ReactNode }) {
  const name = `${office.title ? office.title + " " : ""}${office.displayName}`;
  return (
    <div style={P.head}>
      <div>
        <p style={P.office}>{name}</p>
        {office.barLevel && <p style={P.muted}>{office.barLevel}{office.barNumber ? ` · ${office.barNumber}` : ""}</p>}
        <p style={P.muted}>{[office.officeAddress, office.officeCity].filter(Boolean).join("، ")}</p>
        <p style={P.muted} dir="ltr">{[office.phone, office.email].filter(Boolean).join(" · ")}</p>
      </div>
      <div><p style={P.docTitle}>{title}</p>{sub && <div style={{ ...P.muted, textAlign: "end" }}>{sub}</div>}</div>
    </div>
  );
}

/** The paper on screen plus a Print button that prints only the paper (its own window, so the dashboard around it never prints). */
export function Paper({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const { t, locale } = useI18n();
  const print = () => {
    const el = document.getElementById(id);
    const w = window.open("", "_blank");
    if (!el || !w) return;
    w.document.write(`<!doctype html><html dir="${locale === "ar" ? "rtl" : "ltr"}" lang="${locale}"><head><meta charset="utf-8"><title>${title.replace(/</g, "")}</title>`
      + `<style>@page{margin:14mm}body{margin:0}</style></head><body>${el.outerHTML}</body></html>`);
    w.document.close();
    w.focus();
    w.print();
  };
  return (
    <div className="space-y-4">
      <div className="flex justify-end"><Button onClick={print}><Icon name="print" className="h-4 w-4" />{t("lw.print")}</Button></div>
      <div className="overflow-x-auto rounded-[18px] bg-white shadow-card ring-1 ring-line"><div id={id} dir={locale === "ar" ? "rtl" : "ltr"} style={P.page}>{children}</div></div>
    </div>
  );
}
