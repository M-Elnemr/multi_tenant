"use client";

import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import type { BizType } from "@/lib/get-started/example-content";
import { useMe } from "../../hooks";
import { useI18n } from "../../i18n-provider";
import { Alert, Button, ErrorText, Loading, PageHeader } from "../../ui";
import { useSection } from "../section";
import { SiteButton, StepShell, useL } from "./kit";
import { Stepper } from "./stepper";
import { stepProgress } from "@/lib/get-started/step-keys";
import { stepsFor } from "./steps";
import { useOnboarding } from "./use-onboarding";
import type { SaveResult, StepCtx } from "./fields-step";

/**
 * «ابدأ موقعك»: the guided setup every new business lands on. A stepper over the data the public website needs (identity, pictures, contact, services or products, design) and, at the
 * end, the connections and auto-replies. Any step can be opened, skipped and returned to; «ادخل للرئيسية» dismisses it; the tab stays in the menu afterwards.
 */
export function GetStarted() {
  const { L } = useL();
  const router = useRouter();
  const { tenantType, siteName, t } = useI18n();
  const { can } = useMe();
  const type = (tenantType ?? "STORE") as BizType;
  const ob = useOnboarding();
  const steps = useMemo(() => stepsFor(type), [type]);
  const keys = steps.map((s) => s.key) as readonly string[];
  const [cur, go] = useSection(keys, keys[0]);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [saver, setSaver] = useState<{ fn: () => Promise<SaveResult> } | null>(null);
  const registerSave = useCallback((fn: (() => Promise<SaveResult>) | null) => { setSaver(fn ? { fn } : null); }, []);
  const idx = Math.max(0, keys.indexOf(cur));
  const step = steps[idx];
  const saved = ob.data?.steps ?? {};

  if (!can("settings.manage") && !can("legal.start.read") && !can("legal.start.manage")) return <Alert tone="blue">{L("ابدأ موقعك متاح لصاحب النشاط فقط.", "Get started is for the owner of the business.")}</Alert>;
  if (!ob.data) return ob.error ? <ErrorText error={ob.error} /> : <Loading variant="detail" />;

  const ctx: StepCtx = { type, name: siteName, saved: saved[step.key], markDone: () => ob.setState(step.key, "done"), setDemo: (a, r) => ob.setDemo(step.key, a, r), registerSave };
  const pills = steps.map((s) => ({ key: s.key, title: L(s.title[0], s.title[1]), state: (saved[s.key]?.state ?? "todo") as "done" | "skipped" | "todo" }));
  const last = idx === steps.length - 1;
  const run = async (fn: () => Promise<unknown>) => { setErr(null); try { await fn(); } catch (e) { setErr(e); } };
  const leave = () => void run(async () => { await ob.dismiss(true); router.push("/dashboard"); });
  /** «حفظ والتالي»: the step's own save first (a step that saves by itself has none), marking it done when it is complete; stays on the step if saving failed. */
  const saveStep = async (): Promise<boolean> => {
    // a step whose example content is fine as it is counts as done too: «حفظ والتالي» is the owner saying so; only a failed save or a missing must-have keeps it open
    const r = saver ? await saver.fn() : true;
    if (r === false) return false;
    if (r !== "partial" && saved[step.key]?.state !== "done") await ob.setState(step.key, "done");
    return true;
  };
  const saveNext = () => { setBusy(true); void run(async () => { if (await saveStep()) go(steps[idx + 1].key); }).finally(() => setBusy(false)); };
  const finish = () => { setBusy(true); void run(async () => { if (!(await saveStep())) return; await ob.complete(true); router.push("/dashboard"); }).finally(() => setBusy(false)); };
  const toDemo = () => (document.querySelector("span[data-demo-anchor]") ?? document.querySelector("[data-demo-anchor]"))?.scrollIntoView({ behavior: "smooth", block: "center" });
  const showDemo = () => {
    const first = steps.find((x) => (saved[x.key]?.demo?.length ?? 0) > 0);
    if (!first) return;
    if (first.key !== step.key) go(first.key);
    setTimeout(toDemo, 450);   // after the step has rendered and loaded its saved values
  };
  const progress = stepProgress(type, saved);
  const demoLeft = Object.values(saved).reduce((n, s) => n + (s.demo?.length ?? 0), 0);

  return (
    <div className="space-y-5">
      <PageHeader eyebrow={<span className="inline-flex items-center gap-1.5 rounded-full bg-[linear-gradient(135deg,#f59e0b,#ef4444)] px-3 py-1 text-[11px] font-bold text-white">{L("الأهم دلوقتي", "Most important right now")}</span>} title={L("أهم إعدادات الموقع", "Key site settings")}
        subtitle={L("خطوات بسيطة تخلّي موقعك جاهز يستقبل زوارك. تقدر تتخطى أي خطوة وترجع لها في أي وقت.", "A few simple steps to get your website ready for visitors. Skip any step and come back to it any time.")}
        actions={<div className="flex flex-wrap gap-2"><SiteButton /><Button variant="ink" size="lg" onClick={leave}>{L("ادخل للرئيسية", "Go to home")}</Button></div>} />
      <div className="rounded-[16px] bg-surface p-4 shadow-card ring-1 ring-line">
        <div className="mb-2 flex items-center justify-between gap-3 text-sm font-bold text-ink"><span>{t("gs.progress", { done: progress.done, total: progress.total })}</span>{progress.left > 0 ? <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs text-amber-900">{t("gs.left", { n: progress.left })}</span> : null}</div>
        <div className="h-2.5 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done}><div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${(progress.done / progress.total) * 100}%` }} /></div>
      </div>
      <Stepper steps={pills} current={step.key} onPick={(k) => go(k)} />
      {demoLeft > 0 ? (
        <button type="button" onClick={showDemo} className="flex w-full items-center justify-between gap-3 rounded-[14px] bg-amber-50 px-4 py-3 text-start text-sm font-semibold text-amber-900 ring-1 ring-amber-300 transition hover:bg-amber-100">
          <span>{L(`لسه فيه ${demoLeft} نص تجريبي على موقعك. اضغط هنا وهوديك لأول نص تجريبي تعدله بكلامك.`, `${demoLeft} example text(s) are still on your website. Tap here and I will take you to the first one to rewrite.`)}</span>
          <span className="shrink-0 rounded-full bg-amber-200 px-3 py-1 text-xs font-bold">{L("روح له", "Go to it")}</span>
        </button>
      ) : null}
      <StepShell title={L(step.title[0], step.title[1])} hint={L(step.hint[0], step.hint[1])} siteHref={typeof step.siteHref === "function" ? step.siteHref(ctx, {}) : (step.siteHref ?? "/")}>{step.render(ctx)}</StepShell>
      <ErrorText error={err ?? ob.error} />
      <div className="sticky bottom-[calc(var(--tabbar-h,4rem)+0.5rem)] z-20 flex items-center justify-between gap-3 rounded-[18px] bg-surface/95 p-3 shadow-[0_10px_30px_-10px_rgba(16,18,24,.35)] ring-1 ring-line-strong backdrop-blur lg:bottom-4">
        <Button variant="secondary" size="lg" disabled={idx === 0} onClick={() => go(steps[idx - 1].key)}>{L("السابق", "Previous")}</Button>
        <div className="flex items-center gap-2">
          {last ? <Button size="lg" loading={busy} onClick={finish}>{L("حفظ والذهاب للرئيسية", "Save and go home")}</Button> : <Button size="lg" loading={busy} onClick={saveNext}>{L("حفظ والتالي", "Save and next")}</Button>}
        </div>
      </div>
    </div>
  );
}
