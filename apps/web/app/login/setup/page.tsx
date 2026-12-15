import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { PasswordSetup } from "@/components/shell/password-setup";
import { readSetupProof, setupCookieName } from "@/lib/auth/accounts";

export const dynamic = "force-dynamic";

export default function PasswordSetupPage() {
  if (!readSetupProof(cookies().get(setupCookieName)?.value)) redirect("/login");
  return <main className="mx-auto max-w-md px-5 py-16"><PasswordSetup /></main>;
}
