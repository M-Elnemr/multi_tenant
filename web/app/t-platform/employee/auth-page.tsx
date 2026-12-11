import { redirect } from "next/navigation";
import { getT } from "@/lib/i18n-server";
import { makeTr } from "@/lib/resume/strings";
import { resumeJson, resumeToken } from "@/lib/resume/session";
import { AuthShell } from "./auth-forms";

/** Shared frame of the sign-in family of pages; a person who is already signed in goes straight to the dashboard (the token is checked, not just present). */
export async function authPage(titleKey: string, subKey: string, body: React.ReactNode, opts: { redirectIfSignedIn?: boolean } = {}) {
  const { locale } = await getT();
  const tr = makeTr(locale);
  if (opts.redirectIfSignedIn) {
    const token = await resumeToken();
    if (token && (await resumeJson("me", { token }))) redirect("/employee/dashboard");
  }
  return <AuthShell title={tr(titleKey)} sub={tr(subKey)}>{body}</AuthShell>;
}

export async function authMeta(titleKey: string, index = false) {
  const { locale } = await getT();
  return { title: makeTr(locale)(titleKey), robots: { index, follow: index } };
}
