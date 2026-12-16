"use client";

import { DomainsScreen } from "../domains";
import { useL } from "./kit";
import { Alert } from "../../ui";
import type { StepCtx } from "./fields-step";

/**
 * First step of «أهم إعدادات الموقع»: the website's address. The free name before the dot (name.elmanassa.shop / name.elmustashar.net) can be renamed with a live availability check,
 * and the owner can buy a domain (GoDaddy link and the in-dashboard purchase when it is open) or connect one they already own: the same screen as «النطاقات», embedded.
 */
export function AddressStep({ ctx }: { ctx: StepCtx }) {
  const { L } = useL();
  return (
    <div className="space-y-4">
      <Alert tone="amber"><b>{L("اختار عنوان موقعك الأول: اسم مجاني، أو نطاقك الخاص. تقدر تغيّره بعدين.", "Choose your website's address first: a free name, or your own domain. You can change it later.")}</b></Alert>
      <DomainsScreen embedded />
      <p className="text-xs text-muted">{L("لو العنوان الحالي مناسب، اضغط «حفظ والتالي».", "If the current address suits you, press «Save and next».")}{ctx.saved?.state === "done" ? " ✓" : ""}</p>
    </div>
  );
}
