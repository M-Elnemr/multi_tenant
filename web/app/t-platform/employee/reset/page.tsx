import { Suspense } from "react";
import { authMeta, authPage } from "../auth-page";
import { ResetForm } from "../auth-forms";

export async function generateMetadata() { return authMeta("auth.resetTitle"); }
export default async function Page() { return authPage("auth.resetTitle", "auth.forgotSub", <Suspense><ResetForm /></Suspense>); }
