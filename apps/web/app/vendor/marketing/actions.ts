"use server";

import { redirect } from "next/navigation";
import { campaignSchema, queueCampaign } from "@/lib/experiences/marketing";
import { messagingAuth } from "@/lib/experiences/messaging-auth";
import { PublicError } from "@/lib/experiences/errors";

export async function signInMessaging(form: FormData) {
  const auth = messagingAuth();
  if (!auth) redirect("/vendor/marketing?status=unavailable");
  const { error } = await auth.auth.signInWithPassword({
    email: String(form.get("email") ?? "").trim(), password: String(form.get("password") ?? ""),
  });
  redirect(error ? "/vendor/marketing?status=invalid" : "/vendor/marketing");
}

export async function signOutMessaging() {
  await messagingAuth()?.auth.signOut({ scope: "local" });
  redirect("/vendor/marketing");
}

export async function sendCampaign(raw: unknown) {
  const input = campaignSchema.safeParse(raw);
  if (!input.success) return { error: "Check your subject and message before sending." };
  try {
    await queueCampaign(input.data);
  } catch (error) {
    return { error: error instanceof PublicError ? error.message : "We couldn’t queue that email. Try again." };
  }
  redirect("/vendor/marketing?status=queued");
}
