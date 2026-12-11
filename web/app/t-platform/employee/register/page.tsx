import { Suspense } from "react";
import { authMeta, authPage } from "../auth-page";
import { RegisterForm } from "../auth-forms";

export async function generateMetadata() { return { ...(await authMeta("auth.registerTitle", true)), alternates: { canonical: "/employee/register" } }; }
export default async function Page() { return authPage("auth.registerTitle", "auth.registerSub", <Suspense><RegisterForm /></Suspense>, { redirectIfSignedIn: true }); }
