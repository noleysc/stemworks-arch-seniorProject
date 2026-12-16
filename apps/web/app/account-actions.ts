/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use server";

import type { SetAllCookies } from "@supabase/ssr";
import { cookies } from "next/headers";

import { changeAccountPassword, type PasswordChangeSurface } from "@/lib/auth/change-password";
import { managedAccountAccess } from "@/lib/auth/account-access";
import { getDemoSession, sessionCookieOptions } from "@/lib/auth/session";
import { messagingAuth } from "@/lib/experiences/messaging-auth";

export async function changePassword(surface: PasswordChangeSurface, form: FormData) {
  try {
    const current = messagingAuth();
    let pendingCookies: Parameters<SetAllCookies>[0] = [];
    // Publish the fresh session only after the password update succeeds.
    const fresh = messagingAuth((values) => { pendingCookies = values; });
    if (!current || !fresh) return { error: "Password changes are temporarily unavailable." };
    const { data: { user } } = await current.auth.getUser();
    if (!user?.email) return { error: "Sign in again to change your password." };
    const deskSession = getDemoSession();
    const access = await managedAccountAccess(user.email, user.id);
    if (access && (access.status !== "active" || access.auth_id !== user.id)) {
      return { error: "This account cannot change its password here. Use Stemworks sign-in." };
    }

    const result = await changeAccountPassword(form, current.auth, fresh.auth, {
      surface,
      staffEmail: deskSession.staffEmail,
    });
    if ("ok" in result) {
      const store = cookies();
      for (const { name, value, options } of pendingCookies) store.set(name, value, options);
      if (deskSession.signedIn && deskSession.staffEmail === user.email &&
          deskSession.staffId === user.id) {
        const refreshed = await managedAccountAccess(user.email, user.id);
        if (refreshed?.status === "active" && refreshed.auth_id === user.id) {
          const session = sessionCookieOptions({
            ...deskSession,
            sessionVersion: refreshed.session_version,
          });
          store.set(session.name, session.value, session);
        }
      }
    }
    return result;
  } catch {
    return { error: "Couldn’t change your password right now. Try again shortly." };
  }
}
