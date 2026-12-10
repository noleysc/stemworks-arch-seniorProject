"use server";

import { redirect } from "next/navigation";
import { campaignSchema, queueCampaign } from "@/lib/experiences/marketing";
import { messagingAuth } from "@/lib/experiences/messaging-auth";
import { PublicError } from "@/lib/experiences/errors";
import { messagingPage, type EventDesk } from "@/lib/experiences/event-desks";

export async function signInMessaging(form: FormData) {
  const desk = form.get("desk") === "jade" ? "jade" : "pampered_soul";
  const auth = messagingAuth();
  if (!auth) redirect(messagingPage(desk, "unavailable"));
  const { error } = await auth.auth.signInWithPassword({
    email: String(form.get("email") ?? "").trim(), password: String(form.get("password") ?? ""),
  });
  redirect(messagingPage(desk, error ? "invalid" : undefined));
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
