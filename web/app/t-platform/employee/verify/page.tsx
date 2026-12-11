import { Suspense } from "react";
import { authMeta, authPage } from "../auth-page";
import { VerifyView } from "../auth-forms";

export async function generateMetadata() { return authMeta("auth.verifyTitle"); }
export default async function Page() { return authPage("auth.verifyTitle", "auth.verifyTitle", <Suspense><VerifyView /></Suspense>); }
