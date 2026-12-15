"use server";

import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import type { SetAllCookies } from "@supabase/ssr";
import { managedAccountAccess } from "@/lib/auth/account-access";
import { campaignSchema, queueCampaign } from "@/lib/experiences/marketing";
import { messagingAuth } from "@/lib/experiences/messaging-auth";
import { PublicError } from "@/lib/experiences/errors";
import { messagingPage, type EventDesk } from "@/lib/experiences/event-desks";

export async function signInMessaging(form: FormData) {
  const desk = form.get("desk") === "jade" ? "jade" : "pampered_soul";
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const before = await managedAccountAccess(email);
  if (before && before.status !== "active") redirect(messagingPage(desk, "invalid"));
  let freshCookies: Parameters<SetAllCookies>[0] = [];
  const auth = messagingAuth((values) => { freshCookies = values; });
  if (!auth) redirect(messagingPage(desk, "unavailable"));
  const { data, error } = await auth.auth.signInWithPassword({
    email, password: String(form.get("password") ?? ""),
  });
  if (error || !data.user) redirect(messagingPage(desk, "invalid"));
  const after = await managedAccountAccess(email, data.user.id);
  if (after && (after.status !== "active" || after.auth_id !== data.user.id)) {
    await auth.auth.signOut({ scope: "local" });
    redirect(messagingPage(desk, "invalid"));
  }
  for (const { name, value, options } of freshCookies) cookies().set(name, value, options);
  redirect(messagingPage(desk));
}

export async function signOutMessaging(form: FormData) {
  await messagingAuth()?.auth.signOut({ scope: "local" });
  redirect(messagingPage(form.get("desk") === "jade" ? "jade" : "pampered_soul"));
}

export async function sendCampaign(raw: unknown, workspace?: EventDesk) {
  const desk = workspace === "jade" ? "jade" : "pampered_soul";
  const input = campaignSchema.safeParse(raw);
  if (!input.success) return { error: "Check your subject and message before sending." };
  try {
    await queueCampaign(input.data, desk);
  } catch (error) {
    return { error: error instanceof PublicError ? error.message : "We couldn’t queue that email. Try again." };
  }
  redirect(messagingPage(desk, "queued"));
}
