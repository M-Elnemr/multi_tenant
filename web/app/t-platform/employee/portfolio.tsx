import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { makeTr } from "@/lib/resume/strings";
import { accentOf, base, ldJson, loadProfile, mediaUrl, monthYear, projectId, projectPath, range } from "@/lib/resume/public";
import type { Lang, ProjectRow, PublicProfile, Row } from "@/lib/resume/types";
import { Gallery } from "./gallery";
import { ViewBeacon } from "./view-beacon";

const str = (v: unknown) => (v == null ? "" : String(v));
const arr = (v: unknown) => (Array.isArray(v) ? (v as string[]) : []);
const cut = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n - 1).trimEnd()}…`);
const kindLabel = (u: string) => u.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");

function descriptionOf(p: PublicProfile) { return p.seoDescription || cut((p.intro || p.summary || `${p.fullName} - ${p.headline}`).replace(/\s+/g, " "), 158); }

export async function portfolioMetadata(username: string, lang?: string): Promise<Metadata> {
  const p = await loadProfile(username, lang);
  const title = p.seoTitle || `${p.fullName}${p.headline ? ` - ${p.headline}` : ""}`;
  const url = base(p);
  const image = p.og ?? p.avatar;
  const languages: Record<string, string> = {};
  for (const l of p.langs) languages[l] = base(p, l);
  return {
    title: { absolute: title }, description: descriptionOf(p),
    alternates: { canonical: url, languages: p.langs.length > 1 ? { ...languages, "x-default": base(p, p.primaryLang) } : undefined },
    robots: { index: true, follow: true },
    openGraph: { type: "profile", title, description: descriptionOf(p), url, siteName: "Elmanassa Resume", locale: p.lang === "ar" ? "ar_EG" : "en_US", images: image ? [{ url: mediaUrl(image, "original"), alt: p.fullName }] : undefined, firstName: p.fullName.split(" ")[0] },
    twitter: { card: image ? "summary_large_image" : "summary", title, description: descriptionOf(p), images: image ? [mediaUrl(image, "original")] : undefined },
  };
}

function personLd(p: PublicProfile, origin: string) {
  const exps = p.sections.experience ?? [];
  const current = exps.find((e) => e.current);
  const abs = (path: string) => `${origin}${path}`;
  const ld: Record<string, unknown> = { "@context": "https://schema.org", "@type": "Person", name: p.fullName, url: abs(base(p)), inLanguage: p.lang };
  if (p.headline) ld.jobTitle = p.headline;
  if (p.intro || p.summary) ld.description = cut((p.intro || p.summary).replace(/\s+/g, " "), 300);
  if (p.avatar) ld.image = abs(mediaUrl(p.avatar, "original"));
  if (p.location) ld.homeLocation = { "@type": "Place", name: p.location };
  const sameAs = p.links.map((l) => l.url);
  if (p.contact.website) sameAs.push(p.contact.website);
  if (sameAs.length) ld.sameAs = sameAs;
  if (p.contact.email) ld.email = p.contact.email;
  if (p.contact.phone) ld.telephone = p.contact.phone;
  if (current) ld.worksFor = { "@type": "Organization", name: str(current.company) };
  const alumni = (p.sections.education ?? []).map((e) => str(e.institution)).filter(Boolean);
  if (alumni.length) ld.alumniOf = alumni.map((n) => ({ "@type": "EducationalOrganization", name: n }));
  const know = [...(p.specialties ?? []), ...(p.sections.skills ?? []).filter((s) => s.primary).map((s) => str(s.name))];
  if (know.length) ld.knowsAbout = Array.from(new Set(know)).slice(0, 25);
  return { "@context": "https://schema.org", "@type": "ProfilePage", inLanguage: p.lang, url: abs(base(p)), dateModified: p.updatedAt, mainEntity: ld };
}

const SECTION_ICON = "—";

export async function PortfolioPage({ username, lang, origin }: { username: string; lang?: string; origin: string }) {
  const p = await loadProfile(username, lang);
  const tr = makeTr(p.lang);
  const accent = accentOf(p);
  const dir = p.lang === "ar" ? "rtl" : "ltr";
  const other = p.langs.find((l) => l !== p.lang);
  const S = p.sections;
  const show = (k: string) => p.order.includes(k);
  const nav = p.order.filter((k) => ["experience", "projects", "skills", "education"].includes(k));
  const projects = (S.projects ?? []) as ProjectRow[];
  const feat = projects.filter((x) => x.featured || x.images.length > 0).slice(0, 3);
  const rest = projects.filter((x) => !feat.includes(x));
  let n = 0;
  const num = () => String(++n).padStart(2, "0");
  const heading = (id: string, key: string) => <h2 id={id} className="pf-h2"><span className="pf-num" aria-hidden="true">{num()}</span>{tr(key)}</h2>;
  const skillGroups = (() => { const g = new Map<string, Row[]>(); for (const s of S.skills ?? []) { const c = str(s.category); g.set(c, [...(g.get(c) ?? []), s]); } return Array.from(g.entries()); })();

  return (
    <div className="pf" lang={p.lang} dir={dir} style={{ "--pf-accent": accent } as React.CSSProperties}>
      <a href="#main" className="pf-skip">{tr("pf.skipToContent")}</a>
      <header className="pf-bar">
        <a href="#top" className="pf-mono" aria-label={p.fullName}>{p.fullName.trim().charAt(0)}</a>
        <nav aria-label={tr("pf.menu")}>
          {nav.map((k) => <a key={k} href={`#${k}`}>{tr(`pf.${k}`)}</a>)}
          <a href="#contact">{tr("pf.contact")}</a>
        </nav>
        <div className="pf-bar-end">
          {other && <Link href={base(p, other)} hrefLang={other} lang={other} className="pf-lang">{tr("pf.langSwitch", { lang: other === "ar" ? "العربية" : "English" })}</Link>}
          {p.hasCv && <a className="pf-btn pf-btn-solid" href={`/employee/${p.username}/cv`} download>{tr("pf.downloadCv")}</a>}
        </div>
      </header>
      <main id="main">
        <section id="top" className="pf-hero">
          <div className="pf-hero-copy">
            {p.location && <p className="pf-kicker">{p.location}</p>}
            <h1 className="pf-name">{p.fullName}</h1>
            {p.headline && <p className="pf-headline">{p.headline}</p>}
            {p.intro && <p className="pf-intro">{p.intro}</p>}
            <div className="pf-cta">
              <a className="pf-btn pf-btn-solid" href="#contact">{tr("pf.getInTouch")}</a>
              {projects.length > 0 && <a className="pf-btn pf-btn-line" href="#projects">{tr("pf.noSpace")}</a>}
              {p.hasCv && <a className="pf-btn pf-btn-line" href={`/employee/${p.username}/cv`} download>{tr("pf.downloadCv")}</a>}
            </div>
            {p.specialties.length > 0 && <ul className="pf-tags" aria-label={tr("pf.specialties")}>{p.specialties.map((s) => <li key={s}>{s}</li>)}</ul>}
          </div>
          <div className="pf-hero-art" aria-hidden={p.avatar ? undefined : true}>
            <div className="pf-blob" aria-hidden="true" />
            {p.avatar ? <img className="pf-portrait" src={mediaUrl(p.avatar, "original")} alt={p.fullName} width={560} height={700} fetchPriority="high" /> : <div className="pf-portrait pf-portrait-ph"><span>{p.fullName.trim().charAt(0)}</span></div>}
            {p.cover && <img className="pf-cover" src={mediaUrl(p.cover, "medium")} alt="" loading="lazy" />}
          </div>
        </section>

        {(p.summary || p.objectives) && (
          <section id="about" className="pf-sec pf-about" aria-labelledby="about-h">
            <h2 id="about-h" className="pf-h2"><span className="pf-num" aria-hidden="true">{num()}</span>{tr("pf.about")}</h2>
            <div className="pf-prose">{p.summary.split(/\n{2,}/).map((x, i) => <p key={i}>{x}</p>)}{p.objectives && <><h3>{tr("pf.objectives")}</h3>{p.objectives.split(/\n{2,}/).map((x, i) => <p key={i}>{x}</p>)}</>}</div>
          </section>
        )}

        {p.order.map((k) => {
          const rows = S[k] ?? [];
          if (k === "experience") return (
            <section key={k} id={k} className="pf-sec" aria-labelledby="experience-h">
              {heading("experience-h", "pf.experience")}
              <ol className="pf-timeline">
                {rows.map((r) => (
                  <li key={r.id} className="pf-reveal">
                    <div className="pf-when">{range(r, p.lang, tr("pf.present"))}</div>
                    <div className="pf-what">
                      <h3>{str(r.position)}</h3>
                      <p className="pf-org">{[str(r.company), str(r.location)].filter(Boolean).join(" · ")}</p>
                      {str(r.description) && <p>{str(r.description)}</p>}
                      {[...arr(r.responsibilities), ...arr(r.achievements)].length > 0 && <ul>{[...arr(r.responsibilities), ...arr(r.achievements)].map((b, i) => <li key={i}>{b}</li>)}</ul>}
                      {str(r.results) && <p className="pf-result"><b>{tr("pf.results")}:</b> {str(r.results)}</p>}
                      {arr(r.technologies).length > 0 && <ul className="pf-tags pf-tags-sm">{arr(r.technologies).map((t) => <li key={t}>{t}</li>)}</ul>}
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          );
          if (k === "projects") return (
            <section key={k} id={k} className="pf-sec" aria-labelledby="projects-h">
              {heading("projects-h", "pf.projects")}
              <div className="pf-feat">
                {feat.map((r, i) => (
                  <article key={r.id} className={`pf-case pf-reveal ${i % 2 ? "pf-case-flip" : ""}`}>
                    <Link href={projectPath(p, r)} className="pf-case-img" aria-label={str(r.name)} tabIndex={-1}>
                      {r.images[0] ? <img src={mediaUrl(r.images[0].id, "medium")} alt={r.images[0].caption || str(r.name)} loading={i === 0 ? "eager" : "lazy"} decoding="async" /> : <span className="pf-case-ph" aria-hidden="true">{str(r.name).charAt(0)}</span>}
                      {r.images.length > 1 && <span className="pf-count" aria-hidden="true">+{r.images.length - 1}</span>}
                    </Link>
                    <div className="pf-case-body">
                      {r.featured && <span className="pf-chip">{tr("pf.featured")}</span>}
                      <h3><Link href={projectPath(p, r)}>{str(r.name)}</Link></h3>
                      <p className="pf-org">{[str(r.role), str(r.client)].filter(Boolean).join(" · ")}</p>
                      {str(r.description) && <p>{cut(str(r.description), 220)}</p>}
                      {arr(r.technologies).length > 0 && <ul className="pf-tags pf-tags-sm">{arr(r.technologies).slice(0, 6).map((t) => <li key={t}>{t}</li>)}</ul>}
                      <Link href={projectPath(p, r)} className="pf-more">{tr("pf.viewProject")} <span aria-hidden="true">→</span></Link>
                    </div>
                  </article>
                ))}
              </div>
              {rest.length > 0 && (
                <ul className="pf-grid">
                  {rest.map((r) => (
                    <li key={r.id} className="pf-card pf-reveal">
                      <h3><Link href={projectPath(p, r)}>{str(r.name)}</Link></h3>
                      <p className="pf-org">{[str(r.role), str(r.client)].filter(Boolean).join(" · ")}</p>
                      {str(r.description) && <p>{cut(str(r.description), 140)}</p>}
                      {arr(r.technologies).length > 0 && <ul className="pf-tags pf-tags-sm">{arr(r.technologies).slice(0, 4).map((t) => <li key={t}>{t}</li>)}</ul>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
          if (k === "skills") return (
            <section key={k} id={k} className="pf-sec" aria-labelledby="skills-h">
              {heading("skills-h", "pf.skills")}
              <div className="pf-skillgrid">
                {skillGroups.map(([cat, list]) => (
                  <div key={cat} className="pf-reveal">
                    {cat && <h3 className="pf-sub">{cat}</h3>}
                    <ul className="pf-skills">{list.map((s) => <li key={s.id} className={s.primary ? "is-primary" : undefined}><span>{str(s.name)}</span><i style={{ "--lv": `${(Number(s.level) / 5) * 100}%` } as React.CSSProperties} aria-hidden="true" /></li>)}</ul>
                  </div>
                ))}
              </div>
            </section>
          );
          if (k === "education") return (
            <section key={k} id={k} className="pf-sec" aria-labelledby="education-h">
              {heading("education-h", "pf.education")}
              <ul className="pf-cols">{rows.map((r) => (
                <li key={r.id} className="pf-card pf-reveal"><div className="pf-when">{range(r, p.lang, tr("pf.present"))}</div><h3>{str(r.degree) || str(r.institution)}</h3><p className="pf-org">{[str(r.degree) ? str(r.institution) : "", str(r.fieldOfStudy), str(r.grade)].filter(Boolean).join(" · ")}</p>{str(r.description) && <p>{str(r.description)}</p>}</li>))}</ul>
            </section>
          );
          if (k === "certificates") return (
            <section key={k} id={k} className="pf-sec" aria-labelledby="certificates-h">
              {heading("certificates-h", "pf.certificates")}
              <ul className="pf-cols">{rows.map((r) => (
                <li key={r.id} className="pf-card pf-reveal"><div className="pf-when">{monthYear(r.issueDate, p.lang)}</div><h3>{str(r.name)}</h3>{str(r.issuer) && <p className="pf-org">{tr("pf.issuedBy", { issuer: str(r.issuer) })}</p>}{str(r.credentialUrl) && <a href={str(r.credentialUrl)} rel="noopener noreferrer nofollow" target="_blank" className="pf-more">{tr("pf.credential")} <span aria-hidden="true">↗</span></a>}</li>))}</ul>
            </section>
          );
          if (k === "languages") return (
            <section key={k} id={k} className="pf-sec" aria-labelledby="languages-h">
              {heading("languages-h", "pf.languages")}
              <ul className="pf-tags pf-tags-lg">{rows.map((r) => <li key={r.id}>{str(r.name)} <small>{tr(`lvl.${r.level}`) !== `lvl.${r.level}` ? "" : ""}{levelWord(str(r.level), p.lang)}</small></li>)}</ul>
            </section>
          );
          if (["awards", "publications", "volunteering", "conferences", "memberships", "testimonials", "references"].includes(k)) return (
            <section key={k} id={k} className="pf-sec" aria-labelledby={`${k}-h`}>
              {heading(`${k}-h`, `pf.${k}`)}
              <ul className="pf-cols">{rows.map((r) => (
                <li key={r.id} className="pf-card pf-reveal">{r.eventDate ? <div className="pf-when">{monthYear(r.eventDate, p.lang)}</div> : null}<h3>{str(r.title)}</h3>{str(r.organization) && <p className="pf-org">{str(r.organization)}</p>}{str(r.description) && <p>{str(r.description)}</p>}{str(r.url) && <a href={str(r.url)} rel="noopener noreferrer nofollow" target="_blank" className="pf-more">{kindLabel(str(r.url))} <span aria-hidden="true">↗</span></a>}</li>))}</ul>
            </section>
          );
          return null;
        })}

        <section id="contact" className="pf-sec pf-contact" aria-labelledby="contact-h">
          <h2 id="contact-h" className="pf-big">{tr("pf.getInTouch")}</h2>
          <ul className="pf-contact-list">
            {p.contact.email && <li><span>{tr("pf.email")}</span><a href={`mailto:${p.contact.email}`} dir="ltr">{p.contact.email}</a></li>}
            {p.contact.phone && <li><span>{tr("pf.phone")}</span><a href={`tel:${p.contact.phone.replace(/[^+\d]/g, "")}`} dir="ltr">{p.contact.phone}</a></li>}
            {p.contact.whatsapp && <li><span>{tr("pf.whatsapp")}</span><a href={`https://wa.me/${p.contact.whatsapp.replace(/\D/g, "")}`} rel="noopener noreferrer" target="_blank" dir="ltr">{p.contact.whatsapp}</a></li>}
            {p.contact.website && <li><span>{tr("pf.website")}</span><a href={p.contact.website} rel="noopener noreferrer" target="_blank" dir="ltr">{kindLabel(p.contact.website)}</a></li>}
          </ul>
          {p.links.length > 0 && <ul className="pf-links">{p.links.map((l) => <li key={l.url}><a href={l.url} rel="me noopener noreferrer" target="_blank">{tr(`link.${l.kind}`) !== `link.${l.kind}` ? linkName(l.kind) : kindLabel(l.url)} <span aria-hidden="true">↗</span></a></li>)}</ul>}
        </section>
      </main>
      <footer className="pf-foot"><span>© {new Date().getFullYear()} {p.fullName}</span><a href="/employee">{tr("pf.madeWith")}</a></footer>
      <ViewBeacon username={p.username} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(personLd(p, origin)) }} />
    </div>
  );
}

const LINK_NAMES: Record<string, string> = { linkedin: "LinkedIn", github: "GitHub", behance: "Behance", dribbble: "Dribbble", x: "X", instagram: "Instagram", facebook: "Facebook", youtube: "YouTube", medium: "Medium", website: "Website", other: "Link" };
const linkName = (k: string) => LINK_NAMES[k] ?? k;
const LEVELS = { en: { native: "Native", fluent: "Fluent", professional: "Professional", intermediate: "Intermediate", basic: "Basic" }, ar: { native: "اللغة الأم", fluent: "إتقان", professional: "مستوى مهني", intermediate: "متوسط", basic: "أساسي" } } as const;
const levelWord = (l: string, lang: Lang) => (LEVELS[lang] as Record<string, string>)[l] ?? l;

// ---- project page -------------------------------------------------------------------------------------------------------------------------

async function findProject(username: string, lang: string | undefined, idParam: string) {
  const p = await loadProfile(username, lang);
  const id = projectId(idParam);
  const proj = ((p.sections.projects ?? []) as ProjectRow[]).find((x) => x.id === id);
  if (!proj) notFound();
  return { p, proj };
}

export async function projectMetadata(username: string, lang: string | undefined, idParam: string): Promise<Metadata> {
  const { p, proj } = await findProject(username, lang, idParam);
  const url = projectPath(p, proj);
  const title = `${proj.name} - ${p.fullName}`;
  const desc = cut((proj.description || `${proj.name} by ${p.fullName}`).replace(/\s+/g, " "), 158);
  const img = proj.images[0]?.id ?? p.og ?? p.avatar;
  return { title: { absolute: title }, description: desc, alternates: { canonical: url }, robots: { index: true, follow: true }, openGraph: { type: "article", title, description: desc, url, locale: p.lang === "ar" ? "ar_EG" : "en_US", images: img ? [{ url: mediaUrl(img, "original") }] : undefined }, twitter: { card: img ? "summary_large_image" : "summary", title, description: desc, images: img ? [mediaUrl(img, "original")] : undefined } };
}

export async function ProjectDetail({ username, lang, idParam, origin }: { username: string; lang?: string; idParam: string; origin: string }) {
  const { p, proj } = await findProject(username, lang, idParam);
  const tr = makeTr(p.lang);
  const accent = accentOf(p);
  const imgs = proj.images.map((im) => ({ src: mediaUrl(im.id, "medium"), full: mediaUrl(im.id, "original"), caption: im.caption }));
  const ld = {
    "@context": "https://schema.org", "@type": "CreativeWork", name: proj.name, description: proj.description || undefined, inLanguage: p.lang, url: `${origin}${projectPath(p, proj)}`,
    author: { "@type": "Person", name: p.fullName, url: `${origin}${base(p)}` }, image: imgs.map((i) => `${origin}${i.full}`), keywords: proj.technologies.join(", ") || undefined,
    dateCreated: proj.startDate || undefined, sameAs: [proj.demoUrl, proj.repoUrl].filter(Boolean),
  };
  const dates = range(proj as unknown as Record<string, unknown>, p.lang, tr("pf.present"));
  return (
    <div className="pf" lang={p.lang} dir={p.lang === "ar" ? "rtl" : "ltr"} style={{ "--pf-accent": accent } as React.CSSProperties}>
      <a href="#main" className="pf-skip">{tr("pf.skipToContent")}</a>
      <header className="pf-bar">
        <Link href={base(p)} className="pf-mono" aria-label={p.fullName}>{p.fullName.trim().charAt(0)}</Link>
        <nav aria-label={tr("pf.menu")}><Link href={`${base(p)}#projects`}>← {tr("pf.back")}</Link></nav>
        <div className="pf-bar-end" />
      </header>
      <main id="main" className="pf-project">
        <p className="pf-kicker"><Link href={base(p)}>{p.fullName}</Link></p>
        <h1 className="pf-name pf-name-sm">{proj.name}</h1>
        <p className="pf-org">{[proj.role, proj.client, dates].filter(Boolean).join(" · ")}</p>
        <div className="pf-cta">
          {proj.demoUrl && <a className="pf-btn pf-btn-solid" href={proj.demoUrl} target="_blank" rel="noopener noreferrer nofollow">{tr("pf.demo")} ↗</a>}
          {proj.repoUrl && <a className="pf-btn pf-btn-line" href={proj.repoUrl} target="_blank" rel="noopener noreferrer nofollow">{tr("pf.repo")} ↗</a>}
        </div>
        {imgs.length > 0 && <section aria-label={tr("pf.gallery")}><Gallery images={imgs} labels={{ next: tr("pf.next"), prev: tr("pf.prev"), close: tr("pf.closeGallery") }} /></section>}
        <div className="pf-prose pf-narrow">
          {proj.description && proj.description.split(/\n{2,}/).map((x, i) => <p key={i}>{x}</p>)}
          {proj.achievements.length > 0 && <><h2>{tr("pf.results")}</h2><ul>{proj.achievements.map((a, i) => <li key={i}>{a}</li>)}</ul></>}
          {proj.technologies.length > 0 && <><h2>{tr("pf.tech")}</h2><ul className="pf-tags">{proj.technologies.map((t) => <li key={t}>{t}</li>)}</ul></>}
        </div>
      </main>
      <footer className="pf-foot"><Link href={base(p)}>← {tr("pf.back")}</Link><a href="/employee">{tr("pf.madeWith")}</a></footer>
      <ViewBeacon username={p.username} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(ld) }} />
    </div>
  );
}
