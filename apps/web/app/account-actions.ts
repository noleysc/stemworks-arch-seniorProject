/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use server";

import type { SetAllCookies } from "@supabase/ssr";
import { cookies } from "next/headers";

import { changeAccountPassword, type PasswordChangeSurface } from "@/lib/auth/change-password";
import { getDemoSession } from "@/lib/auth/session";
import { messagingAuth } from "@/lib/experiences/messaging-auth";

export async function changePassword(surface: PasswordChangeSurface, form: FormData) {
  try {
    const current = messagingAuth();
    let pendingCookies: Parameters<SetAllCookies>[0] = [];
    // Publish the fresh session only after the password update succeeds.
    const fresh = messagingAuth((values) => { pendingCookies = values; });
    if (!current || !fresh) return { error: "Password changes are temporarily unavailable." };

    const result = await changeAccountPassword(form, current.auth, fresh.auth, {
      surface,
      staffEmail: getDemoSession().staffEmail,
    });
    if ("ok" in result) {
      const store = cookies();
      for (const { name, value, options } of pendingCookies) store.set(name, value, options);
    }
    return result;
  } catch {
    return { error: "Couldn’t change your password right now. Try again shortly." };
  }
}
