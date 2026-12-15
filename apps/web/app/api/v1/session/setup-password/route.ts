import { cookies } from "next/headers";
import { z } from "zod";
import { completeInvitation, readSetupProof, setupCookieName, AccountError } from "@/lib/auth/accounts";
import { accountError, accountJson, requireSameOrigin } from "@/lib/auth/account-response";
import { validateNewPassword } from "@/lib/auth/change-password";
import { createSupabaseServerClient, createSupabaseServiceClient } from "@/lib/supabase/server";

const input = z.object({ newPassword: z.string().max(1024), confirmation: z.string().max(1024) });

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const store = cookies();
    const authId = readSetupProof(store.get(setupCookieName)?.value);
    if (!authId) throw new AccountError("Password setup expired. Sign in again with your temporary password.", 401);
    const { newPassword, confirmation } = input.parse(await request.json());
    await completeInvitation(authId, async ({ id, email, password }) => {
      const validation = validateNewPassword(newPassword, confirmation, password);
      if ("error" in validation) throw new AccountError(validation.error);
      const auth = createSupabaseServerClient().auth;
      const { data, error } = await auth.signInWithPassword({ email, password });
      if (error?.status === 429) throw new AccountError("Too many attempts. Wait a moment and try again.", 429);
      if (error || !data.session || data.user?.id !== authId) {
        throw new AccountError("This setup session is no longer valid. Sign in again.", 403);
      }
      try {
        const result = await createSupabaseServiceClient().auth.admin.updateUserById(authId, {
          password: validation.password,
          app_metadata: { stemworks_setup_completed: id },
        });
        if (result.error?.code === "same_password") throw new AccountError("Choose a different password.");
        if (result.error?.code === "weak_password" || result.error?.code === "validation_failed") {
          throw new AccountError("The new password doesn’t meet the account’s password requirements.");
        }
        if (result.error) throw new AccountError("Couldn’t set the password. Try signing in again.", 503);
      } finally {
        await auth.signOut({ scope: "local" }).catch(() => undefined);
      }
    });
    store.delete(setupCookieName);
    return accountJson({ homeHref: "/login?password=created" });
  } catch (error) {
    return accountError(error);
  }
}
