"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { rapi } from "@/lib/resume/client";
import { useTr } from "@/lib/resume/use-tr";
import type { Lang, Letter, Settings } from "@/lib/resume/types";
import { Btn, errorText, fmtDate, Spinner, useToast } from "@/components/resume/ui";

export function LetterList() {
  const { tr, locale } = useTr();
  const toast = useToast();
  const router = useRouter();
  const params = useSearchParams();
  const [rows, setRows] = useState<Letter[] | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [busy, setBusy] = useState(false);
  const started = useRef(false);
  const load = () => rapi<Letter[]>("me/letters").then(setRows).catch((e) => toast(errorText(tr, e), true));
  useEffect(() => { load(); rapi<Settings>("me/profile").then(setSettings); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const create = async () => {
    setBusy(true);
    try { const l = await rapi<Letter>("me/letters", { body: { lang: (settings?.primaryLang ?? "en") as Lang, tone: "professional" } }); router.push(`/employee/dashboard/letters/${l.id}`); } catch (e) { toast(errorText(tr, e), true); setBusy(false); }
  };
  useEffect(() => { if (settings && params.get("new") && !started.current) { started.current = true; create(); } }, [settings, params]); // eslint-disable-line react-hooks/exhaustive-deps
  const dup = async (id: string) => { try { await rapi(`me/letters/${id}/duplicate`, { method: "POST" }); load(); } catch (e) { toast(errorText(tr, e), true); } };
  const del = async (id: string) => { if (!confirm(tr("let.confirmDelete"))) return; try { await rapi(`me/letters/${id}`, { method: "DELETE" }); load(); } catch (e) { toast(errorText(tr, e), true); } };
  if (!rows) return <p><Spinner /> {tr("c.loading")}</p>;
  return (
    <div className="rs-stack" style={{ gap: "1.25rem" }}>
      <header className="rs-spread"><div><h1 className="rs-h1">{tr("let.title")}</h1><p className="rs-sub">{tr("let.sub")}</p></div><Btn variant="primary" busy={busy} onClick={create}>+ {tr("let.new")}</Btn></header>
      {rows.length === 0 ? <div className="rs-empty"><b>{tr("let.empty")}</b><Btn variant="ember" busy={busy} onClick={create}>{tr("let.new")}</Btn></div> : (
        <div className="rs-list">
          {rows.map((l) => (
            <div key={l.id} className="rs-item">
              <Link href={`/employee/dashboard/letters/${l.id}`} className="rs-item-main" style={{ textDecoration: "none" }}><div className="rs-item-title">{l.name}</div><div className="rs-item-sub">{[l.company, l.jobTitle].filter(Boolean).join(" · ")} · {tr(`c.lang.${l.lang}`)} · {fmtDate(l.updatedAt, locale)}</div></Link>
              <Link className="rs-btn rs-btn-sm" href={`/employee/dashboard/letters/${l.id}`}>{tr("c.open")}</Link>
              <Btn size="sm" variant="quiet" onClick={() => dup(l.id)}>{tr("c.duplicate")}</Btn>
              <Btn size="sm" variant="quiet" aria-label={tr("c.delete")} onClick={() => del(l.id)}>✕</Btn>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
