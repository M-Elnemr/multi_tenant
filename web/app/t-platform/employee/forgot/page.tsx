import { authMeta, authPage } from "../auth-page";
import { ForgotForm } from "../auth-forms";

export async function generateMetadata() { return authMeta("auth.forgotTitle"); }
export default async function Page() { return authPage("auth.forgotTitle", "auth.forgotSub", <ForgotForm />); }
