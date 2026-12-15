/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import type { SupabaseClient } from "@supabase/supabase-js";

type AuthClient = SupabaseClient["auth"];

export type PasswordChangeSurface = "desk" | "messaging";

export function validateNewPassword(newPassword: unknown, confirmation: unknown, currentPassword: string): { error: string } | { password: string } {
  if (typeof newPassword !== "string" || !newPassword || typeof confirmation !== "string" || !confirmation) {
    return { error: "Enter and confirm your new password." };
  }
  if (newPassword !== confirmation) return { error: "The new passwords don’t match." };
  if (newPassword === currentPassword) return { error: "Choose a password different from your current one." };
  return { password: newPassword };
}

export async function changeAccountPassword(
  form: FormData,
  currentAuth: Pick<AuthClient, "getUser">,
  freshAuth: Pick<AuthClient, "signInWithPassword" | "updateUser" | "signOut">,
  account: { surface: PasswordChangeSurface; staffEmail?: string },
): Promise<{ ok: true } | { error: string }> {
  const currentPassword = form.get("currentPassword");
  const newPassword = form.get("newPassword");
  const confirmation = form.get("confirmation");

  if (typeof currentPassword !== "string" || !currentPassword ||
      typeof newPassword !== "string" || !newPassword ||
      typeof confirmation !== "string" || !confirmation) {
    return { error: "Enter all three password fields." };
  }
  const validation = validateNewPassword(newPassword, confirmation, currentPassword);
  if ("error" in validation) return { error: validation.error };

  const signInAgain = { error: "Sign in again to change your password." };
  const unavailable = { error: "Couldn’t change your password right now. Try again shortly." };
  if (account.surface === "desk" && !account.staffEmail) return signInAgain;
  const { data: { user }, error: sessionError } = await currentAuth.getUser();
  if (sessionError && (sessionError.status ?? 0) >= 500) return unavailable;
  const email = user?.email?.trim().toLowerCase();
  if (sessionError || !user || !email || !(user.email_confirmed_at || user.confirmed_at)) return signInAgain;
  if (account.surface !== "messaging" && account.staffEmail !== email) return signInAgain;

  const { data, error } = await freshAuth.signInWithPassword({ email, password: currentPassword });
  const incorrectPassword = { error: "The current password is incorrect." };
  const rateLimited = { error: "Too many attempts. Wait a moment and try again." };
  if (error?.code === "invalid_credentials") return incorrectPassword;
  if (error?.status === 429) return rateLimited;
  if (error || !data.session) return unavailable;

  let updated = false;
  try {
    if (data.user?.id !== user.id) return signInAgain;

    const { error: updateError } = await freshAuth.updateUser({
      password: newPassword,
      current_password: currentPassword,
    });
    if (!updateError) {
      updated = true;
      return { ok: true };
    }
    if (updateError.code === "weak_password" || updateError.code === "validation_failed") {
      return { error: "The new password doesn’t meet the account’s password requirements." };
    }
    if (updateError.code === "same_password") {
      return { error: "Choose a password different from your current one." };
    }
    if (updateError.code === "current_password_mismatch") return incorrectPassword;
    if (updateError.status === 429) return rateLimited;
    return unavailable;
  } finally {
    if (!updated) {
      // Revoke the temporary session without signing out the original browser session.
      await freshAuth.signOut({ scope: "local" }).catch(() => undefined);
    }
  }
}
