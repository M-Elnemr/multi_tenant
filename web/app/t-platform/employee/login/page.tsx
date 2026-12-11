import { Suspense } from "react";
import { authMeta, authPage } from "../auth-page";
import { LoginForm } from "../auth-forms";

export async function generateMetadata() { return authMeta("auth.loginTitle"); }
export default async function Page() { return authPage("auth.loginTitle", "auth.loginSub", <Suspense><LoginForm /></Suspense>, { redirectIfSignedIn: true }); }
