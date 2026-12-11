"use client";

import { useState } from "react";
import { useTr } from "@/lib/resume/use-tr";
import { LangBar, useContentLang } from "@/components/resume/content";
import { SectionManager, type SectionCfg, type FieldDef } from "@/components/resume/section-manager";
import { Spinner } from "@/components/resume/ui";

type T = (k: string, v?: Record<string, string | number>) => string;
const dates = (r: Record<string, unknown>, tr: T) => {
  const s = r.startDate ? String(r.startDate).slice(0, 7) : "", e = r.current ? tr("c.present") : r.endDate ? String(r.endDate).slice(0, 7) : "";
  return [s, e].filter(Boolean).join(" → ");
};
const opt = (prefix: string, keys: string[], tr: T) => keys.map((k) => ({ value: k, label: tr(`${prefix}.${k}`) }));

function configs(tr: T): Record<string, SectionCfg> {
  const cur = (v: Record<string, unknown>) => !!v.current;
  return {
    experience: {
      section: "experience", title: (r) => String(r.position), sub: (r, t) => [r.company, dates(r, t)].filter(Boolean).join(" · "),
      defaults: { employmentType: "", current: false, responsibilities: [], achievements: [], technologies: [] },
      fields: [
        { key: "position", label: tr("f.position"), type: "text", required: true }, { key: "company", label: tr("f.company"), type: "text", required: true },
        { key: "employmentType", label: tr("f.employmentType"), type: "select", options: [{ value: "", label: "—" }, ...opt("emp", ["full-time", "part-time", "contract", "freelance", "internship", "self-employed", "volunteer"], tr)] }, { key: "location", label: tr("f.location"), type: "text" },
        { key: "startDate", label: tr("f.startDate"), type: "month" }, { key: "endDate", label: tr("f.endDate"), type: "month", hideWhen: cur }, { key: "current", label: tr("f.current"), type: "bool" },
        { key: "description", label: tr("f.description"), type: "area" }, { key: "responsibilities", label: tr("f.responsibilities"), type: "lines" }, { key: "achievements", label: tr("f.achievements"), type: "lines" },
        { key: "technologies", label: tr("f.technologies"), type: "chips" }, { key: "results", label: tr("f.results"), type: "area" },
      ] as FieldDef[],
    },
    education: {
      section: "education", title: (r) => String(r.degree || r.institution), sub: (r, t) => [r.institution && r.degree ? r.institution : "", r.fieldOfStudy, dates(r, t)].filter(Boolean).join(" · "),
      defaults: { achievements: [] },
      fields: [
        { key: "institution", label: tr("f.institution"), type: "text", required: true }, { key: "degree", label: tr("f.degree"), type: "text" }, { key: "fieldOfStudy", label: tr("f.fieldOfStudy"), type: "text" }, { key: "grade", label: tr("f.grade"), type: "text" },
        { key: "startDate", label: tr("f.startDate"), type: "month" }, { key: "endDate", label: tr("f.endDate"), type: "month" }, { key: "description", label: tr("f.description"), type: "area" }, { key: "achievements", label: tr("f.achievements"), type: "lines" },
      ],
    },
    skills: {
      section: "skills", title: (r) => String(r.name), sub: (r, t) => [r.category, t("skill.level", { n: Number(r.level) })].filter(Boolean).join(" · "), badge: (r, t) => (r.primary ? t("f.primary") : null),
      defaults: { level: 3, primary: false },
      fields: [
        { key: "name", label: tr("f.name"), type: "text", required: true }, { key: "category", label: tr("f.category"), type: "text" }, { key: "level", label: tr("f.level"), type: "level" }, { key: "years", label: tr("f.years"), type: "number" }, { key: "primary", label: tr("f.primary"), type: "bool" },
      ],
    },
    certificates: {
      section: "certificates", title: (r) => String(r.name), sub: (r) => [r.issuer, r.issueDate ? String(r.issueDate).slice(0, 7) : ""].filter(Boolean).join(" · "), defaults: {},
      fields: [
        { key: "name", label: tr("f.name"), type: "text", required: true }, { key: "issuer", label: tr("f.issuer"), type: "text" }, { key: "issueDate", label: tr("f.issueDate"), type: "month" }, { key: "expiryDate", label: tr("f.expiryDate"), type: "month" },
        { key: "credentialId", label: tr("f.credentialId"), type: "text" }, { key: "credentialUrl", label: tr("f.credentialUrl"), type: "url" }, { key: "fileId", label: tr("f.file"), type: "file", wide: true },
      ],
    },
    languages: {
      section: "languages", title: (r) => String(r.name), sub: (r, t) => t(`lvl.${r.level}`), defaults: { level: "professional" },
      fields: [{ key: "name", label: tr("f.name"), type: "text", required: true }, { key: "level", label: tr("f.level"), type: "select", options: opt("lvl", ["native", "fluent", "professional", "intermediate", "basic"], tr) }],
    },
    extras: {
      section: "extras", title: (r) => String(r.title), sub: (r) => [r.organization, r.eventDate ? String(r.eventDate).slice(0, 7) : ""].filter(Boolean).join(" · "), badge: (r, t) => t(`kind.${r.kind}`), defaults: { kind: "award" },
      fields: [
        { key: "kind", label: tr("f.kind"), type: "select", options: opt("kind", ["award", "publication", "volunteering", "conference", "membership", "reference", "testimonial"], tr) }, { key: "title", label: tr("f.title"), type: "text", required: true },
        { key: "organization", label: tr("f.organization"), type: "text" }, { key: "eventDate", label: tr("f.eventDate"), type: "month" }, { key: "description", label: tr("f.description"), type: "area" }, { key: "url", label: tr("f.url"), type: "url" },
      ],
    },
  };
}

const TABS = ["experience", "education", "skills", "certificates", "languages", "extras"] as const;

export function CareerPage() {
  const { tr } = useTr();
  const cl = useContentLang();
  const [tab, setTab] = useState<(typeof TABS)[number]>("experience");
  if (!cl.settings) return <p><Spinner /> {tr("c.loading")}</p>;
  const cfgs = configs(tr);
  return (
    <div className="rs-stack" style={{ gap: "1.25rem" }}>
      <header><h1 className="rs-h1">{tr("career.title")}</h1></header>
      <LangBar settings={cl.settings} lang={cl.lang} setLang={cl.setLang} enable={cl.enable} />
      <div className="rs-tabs" role="tablist">{TABS.map((k) => <button key={k} role="tab" aria-selected={tab === k} className="rs-tab" onClick={() => setTab(k)}>{tr(`career.${k}`)}</button>)}</div>
      <SectionManager key={`${tab}-${cl.lang}`} cfg={cfgs[tab]} lang={cl.lang} />
    </div>
  );
}
