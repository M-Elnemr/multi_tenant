"use client";

import { useState } from "react";
import { useI18n } from "@/components/i18n-provider";
import { ExpensesSection } from "@/components/lawyer/expenses";
import { Eyebrow } from "@/components/lawyer/kit";
import { PageHeader } from "@/components/ui";

/** An office lawyer's own expenses: they record what they spent (transport, court fees...) and see only their own. */
export default function MyExpenses() {
  const { t } = useI18n();
  const [, setTick] = useState(0);
  return (
    <div className="space-y-5">
      <PageHeader eyebrow={<Eyebrow>{t("lw.eb.cases")}</Eyebrow>} title={t("lw.nav.expenses")} subtitle={t("lw.exp.mySub")} />
      <ExpensesSection query="" write onChange={() => setTick((n) => n + 1)} />
    </div>
  );
}
