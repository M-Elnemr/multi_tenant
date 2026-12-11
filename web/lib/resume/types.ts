export type Lang = "ar" | "en";
export type Settings = {
  username: string; primaryLang: Lang; langs: Lang[]; field: string; accent: string | null; published: boolean; visibility: "PUBLIC" | "PRIVATE"; publishedAt: string | null;
  contactEmail: string; phone: string; whatsapp: string; showEmail: boolean; showPhone: boolean; showWhatsapp: boolean; website: string; links: { kind: string; url: string }[];
  avatarFileId: string | null; coverFileId: string | null; ogFileId: string | null; sectionOrder: string[]; hiddenSections: string[]; onboarded: boolean; publicCvId: string | null; siteSections: string[];
};
export type Texts = { lang: Lang; fullName: string; headline: string; intro: string; summary: string; objectives: string; preferredTitles: string[]; specialties: string[]; location: string; seoTitle: string; seoDescription: string };
export type Account = { id: string; email: string; fullName: string; lang: Lang; verified: boolean; mailEnabled: boolean };
export type Completion = { percent: number; items: { key: string; done: boolean }[] };
export type CvRow = { id: string; name: string; lang: Lang; template: string; updatedAt: string; createdAt: string };
export type Cv = CvRow & { accent: string | null; sections: { key: string; visible: boolean }[]; overrides: CvOverrides };
export type CvOverrides = {
  headline?: string; summary?: string; photo?: boolean; contact?: { email?: boolean; phone?: boolean; location?: boolean; links?: boolean };
  hidden?: Record<string, string[]>; edits?: Record<string, Record<string, Record<string, unknown>>>; extraSkills?: { name: string; category: string }[];
};
export type Overview = {
  settings: Settings; completion: Completion; path: string; cvCount: number; letterCount: number; recentCvs: CvRow[]; recentLetters: { id: string; name: string; company: string; jobTitle: string; updatedAt: string }[];
  views: { total30: number; series: { day: string; views: number }[] }; storage: { files: number; bytes: number; maxBytes: number };
};
export type AtsCheck = { id: string; category: string; severity: "critical" | "important" | "optional"; status: "pass" | "warn" | "fail"; points: number; max: number; params: Record<string, unknown> };
export type AtsReport = {
  id?: string; score: number; level: "good" | "needs_work" | "poor"; pages: number; template: string; checks: AtsCheck[]; critical: string[]; warnings: string[]; suggestions: string[]; missingSections: string[];
  extraction: { chars: number; coverage: number; fontsEmbedded: boolean; selectable: boolean; readingOrderOk: boolean; sample: string };
  keywords: null | { percent: number; total: number; matched: { keyword: string; preferred: boolean }[]; missing: { keyword: string; preferred: boolean }[]; relevantSkills: string[]; experience: { requiredYears: number | null; cvYears: number; gap: boolean } };
};
export type Letter = {
  id: string; cvId: string | null; name: string; company: string; jobTitle: string; jobDescription: string; hiringManager: string; companyInfo: string; why: string; highlights: string; tone: string; lang: Lang; instructions: string; body: string; source: string; updatedAt: string;
};
export type FileRow = { id: string; kind: string; visibility: string; contentType: string; sizeBytes: number; originalName: string; title: string; version: number; superseded: boolean; groupId: string; createdAt: string };

/** One row of a repeating section as the API sends it (camelCase fields; arrays are string lists). */
export type Row = { id: string; lang: Lang; sort: number; [k: string]: unknown };
export type ProjectRow = Row & { name: string; description: string; role: string; technologies: string[]; client: string; demoUrl: string; repoUrl: string; achievements: string[]; featured: boolean; startDate: string | null; endDate: string | null; images: { id: string; caption: string }[] };

export type PublicProfile = {
  redirectTo?: string; username: string; lang: Lang; primaryLang: Lang; langs: Lang[]; field: string; accent: string | null; fullName: string; headline: string; intro: string; summary: string; objectives: string; preferredTitles: string[]; specialties: string[]; location: string;
  avatar: string | null; cover: string | null; og: string | null; contact: { email?: string; phone?: string; whatsapp?: string; website?: string }; links: { kind: string; url: string }[]; hasCv: boolean;
  sections: Record<string, Row[]>; order: string[]; seoTitle: string; seoDescription: string; publishedAt: string | null; updatedAt: string;
};
