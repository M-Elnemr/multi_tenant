"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { BizType } from "@/lib/get-started/example-content";
import { useMe } from "../../hooks";
import { useI18n } from "../../i18n-provider";
import { Alert, Button, ErrorText, Loading, PageHeader } from "../../ui";
import { useSection } from "../section";
import { SiteButton, StepShell, useL } from "./kit";
import { Stepper } from "./stepper";
import { stepsFor } from "./steps";
import { useOnboarding } from "./use-onboarding";
import type { StepCtx } from "./fields-step";

/**
 * «ابدأ موقعك»: the guided setup every new business lands on. A stepper over the data the public website needs (identity, pictures, contact, services or products, design) and, at the
 * end, the connections and auto-replies. Any step can be opened, skipped and returned to; «ادخل للرئيسية» dismisses it; the tab stays in the menu afterwards.
 */
export function GetStarted() {
  const { L } = useL();
  const router = useRouter();
  const { tenantType, siteName } = useI18n();
  const { can } = useMe();
  const type = (tenantType ?? "STORE") as BizType;
  const ob = useOnboarding();
  const steps = useMemo(() => stepsFor(type), [type]);
  const keys = steps.map((s) => s.key) as readonly string[];
  const [cur, go] = useSection(keys, keys[0]);
  const [err, setErr] = useState<unknown>(null);
  const idx = Math.max(0, keys.indexOf(cur));
  const step = steps[idx];
  const saved = ob.data?.steps ?? {};

  if (!can("settings.manage")) return <Alert tone="blue">{L("ابدأ موقعك متاح لصاحب النشاط فقط.", "Get started is for the owner of the business.")}</Alert>;
  if (!ob.data) return ob.error ? <ErrorText error={ob.error} /> : <Loading variant="detail" />;

  const ctx: StepCtx = { type, name: siteName, saved: saved[step.key], markDone: () => ob.setState(step.key, "done"), setDemo: (a, r) => ob.setDemo(step.key, a, r) };
  const pills = steps.map((s) => ({ key: s.key, title: L(s.title[0], s.title[1]), state: (saved[s.key]?.state ?? "todo") as "done" | "skipped" | "todo" }));
  const last = idx === steps.length - 1;
  const run = async (fn: () => Promise<unknown>) => { setErr(null); try { await fn(); } catch (e) { setErr(e); } };
  const leave = () => void run(async () => { await ob.dismiss(true); router.push("/dashboard"); });
  const finish = () => void run(async () => { await ob.complete(true); router.push("/dashboard"); });
  const skip = () => void run(async () => { if (saved[step.key]?.state !== "done") await ob.setState(step.key, "skipped"); if (!last) go(steps[idx + 1].key); });
  const demoLeft = Object.values(saved).reduce((n, s) => n + (s.demo?.length ?? 0), 0);

  return (
    <div className="space-y-5">
      <PageHeader eyebrow={<span className="inline-flex items-center gap-1.5 rounded-full bg-[linear-gradient(135deg,#f59e0b,#ef4444)] px-3 py-1 text-[11px] font-bold text-white">{L("الأهم دلوقتي", "Most important right now")}</span>} title={L("ابدأ موقعك", "Get your website started")}
        subtitle={L("خطوات بسيطة تخلّي موقعك جاهز يستقبل زوارك. تقدر تتخطى أي خطوة وترجع لها في أي وقت.", "A few simple steps to get your website ready for visitors. Skip any step and come back to it any time.")}
        actions={<div className="flex flex-wrap gap-2"><SiteButton /><Button variant="secondary" onClick={leave}>{L("ادخل للرئيسية", "Go to home")}</Button></div>} />
      <Stepper steps={pills} current={step.key} onPick={(k) => go(k)} />
      {demoLeft > 0 ? <Alert tone="amber">{L(`لسه فيه ${demoLeft} نص تجريبي على موقعك. افتح الخطوات اللي فيها «مثال» وعدّلها بكلامك.`, `${demoLeft} example text(s) are still on your website. Open the steps marked «Example» and rewrite them in your own words.`)}</Alert> : null}
      <StepShell title={L(step.title[0], step.title[1])} hint={L(step.hint[0], step.hint[1])} siteHref="/">{step.render(ctx)}</StepShell>
      <ErrorText error={err ?? ob.error} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="secondary" disabled={idx === 0} onClick={() => go(steps[idx - 1].key)}>{L("السابق", "Previous")}</Button>
        <div className="flex flex-wrap gap-2">
          {!last ? <Button variant="ghost" onClick={skip}>{L("تخطي", "Skip")}</Button> : null}
          {last ? <Button onClick={finish}>{L("إنهاء والذهاب للرئيسية", "Finish and go home")}</Button> : <Button onClick={() => go(steps[idx + 1].key)}>{L("التالي", "Next")}</Button>}
        </div>
      </div>
    </div>
  );
}
