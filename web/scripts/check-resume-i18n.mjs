// Fails when the Arabic and English texts of Elmanassa Resume drift apart, or when a key used in its source is missing.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const grab = (file, name) => {
  const src = readFileSync(join(root, "lib/resume", file), "utf8");
  const start = src.indexOf(`export const ${name}`);
  const body = src.slice(start, src.indexOf("\n};", start));
  return new Set([...body.matchAll(/"([^"\n]+)":\s*"/g)].map((m) => m[1]));
};
const en = new Set([...grab("strings-app.ts", "appEn"), ...grab("strings-landing.ts", "landingEn")]);
const ar = new Set([...grab("strings-app.ts", "appAr"), ...grab("strings-landing.ts", "landingAr")]);
const used = new Set(), prefixes = new Set();
const walk = (dir) => {
  for (const f of readdirSync(dir)) {
    if (["node_modules", ".next", "scripts"].includes(f)) continue;
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.tsx?$/.test(f) && (p.includes("/resume") || p.includes("employee"))) {
      const text = readFileSync(p, "utf8");
      for (const m of text.matchAll(/\btr\(\s*"([^"]+)"/g)) used.add(m[1]);
      for (const m of text.matchAll(/\btr\(\s*`([^`$]+)\$\{/g)) prefixes.add(m[1]);
    }
  }
};
walk(root);
const problems = [];
for (const k of used) { if (!en.has(k)) problems.push(`missing in en: ${k}`); if (!ar.has(k)) problems.push(`missing in ar: ${k}`); }
for (const k of en) if (!ar.has(k)) problems.push(`en-only key: ${k}`);
for (const k of ar) if (!en.has(k)) problems.push(`ar-only key: ${k}`);
for (const p of prefixes) if (![...en].some((k) => k.startsWith(p))) problems.push(`no keys under dynamic prefix: ${p}`);
if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
console.log(`resume i18n ok: ${used.size} keys used, ${en.size} defined in each language`);
