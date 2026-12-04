import { createHmac, timingSafeEqual } from "node:crypto";
import { PublicError } from "@/lib/experiences/errors";
import { z } from "zod";

const gmailMailbox = z.string().trim().toLowerCase().regex(/^[a-z0-9.]+@gmail\.com$/);
const gmailPassword = z.string().transform((value) => value.replace(/\s/g, "")).pipe(z.string().regex(/^[a-z0-9]{16}$/i));
const gmailSender = z.object({ from: gmailMailbox, appPassword: gmailPassword });

export function campaignDisplayName(businessName: string) {
  return `${businessName} via Stemworks`;
}

export function emailConfig() {
  const { MESSAGING_EMAIL_PROVIDER: provider = "resend", RESEND_API_KEY: key, MESSAGING_FROM_EMAIL: from,
    GMAIL_SMTP_USER, GMAIL_SMTP_APP_PASSWORD, MESSAGING_PUBLIC_URL: url,
    MESSAGING_JOB_SECRET: jobSecret, MESSAGING_UNSUBSCRIBE_SECRET: unsubscribeSecret } = process.env;
  if (!url || !jobSecret || !unsubscribeSecret) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && parsed.hostname === "localhost")) return null;
    const common = { origin: parsed.origin, jobSecret, unsubscribeSecret };
    if (provider === "gmail") {
      const sender = gmailSender.safeParse({ from: GMAIL_SMTP_USER, appPassword: GMAIL_SMTP_APP_PASSWORD });
      if (!sender.success) return null;
      return { ...common, provider, ...sender.data } as const;
    }
    if (provider === "resend" && key && from) return { ...common, provider, key, from } as const;
    return null;
  } catch {
    return null;
  }
}

export function smsConfig() {
  const { TWILIO_ACCOUNT_SID: account, TWILIO_AUTH_TOKEN: token, TWILIO_MESSAGING_SERVICE_SID: service } = process.env;
  return account && token && service ? { account, token, service } : null;
}

export function requireEmailConfig() {
  const config = emailConfig();
  if (!config) throw new PublicError("Messaging is not configured yet.", 503);
  return config;
}

export function secretMatches(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function unsubscribeToken(contactId: string, secret: string) {
  return `${contactId}.${createHmac("sha256", secret).update(`marketing:${contactId}`).digest("base64url")}`;
}

export function verifyUnsubscribeToken(token: string, secret: string) {
  const [id] = token.split(".");
  return /^[a-z0-9]{10,50}$/.test(id) && secretMatches(token, unsubscribeToken(id, secret)) ? id : null;
}
