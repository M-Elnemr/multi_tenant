import { nameForms } from "@/lib/seo/lawyer";
import type { LawyerSite } from "@/app/t-lawyer/(site)/types";

/**
 * One visible line at the bottom of every page of a law office's website with the ways people search for the lawyer
 * («المستشار أحمد الحسيني · المحامي أحمد الحسيني يوسف · محامٍ بالزقازيق · القضايا الجنائية…»). Plain text from the office's own data.
 */
export function LawyerNameLine({ p, locale }: { p: LawyerSite; locale: string }) {
  const where = (locale === "ar" ? p.place?.nameAr : p.place?.nameEn) || p.officeCity || "";
  const f = nameForms(p, where);
  const ar = locale === "ar";
  const parts = ar
    ? [f.honor && f.honor !== "المحامي" ? `${f.honor} ${f.short}` : "", `المحامي ${f.full}`, where ? `محامٍ ب${where}` : "", ...p.practiceAreas.slice(0, 3).map((a) => a.title)]
    : [`${f.honor ? f.honor + " " : ""}${f.full}`, where ? `Lawyer in ${where}` : "", ...p.practiceAreas.slice(0, 3).map((a) => a.title)];
  return (
    <p className="mx-auto max-w-5xl px-4 py-3 text-center text-[12px] leading-relaxed opacity-70" style={{ color: "inherit" }}>
      {parts.filter(Boolean).join(" · ")}
    </p>
  );
}
