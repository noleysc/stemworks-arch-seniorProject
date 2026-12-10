import { createHmac, timingSafeEqual } from "node:crypto";
import { PublicError } from "@/lib/experiences/errors";
import { z } from "zod";
import { DEFAULT_EVENT_DESK, type EventDesk } from "@/lib/experiences/event-desks";

const gmailMailbox = z.string().trim().toLowerCase().regex(/^[a-z0-9.]+@gmail\.com$/);
const gmailPassword = z.string().transform((value) => value.replace(/\s/g, "")).pipe(z.string().regex(/^[a-z0-9]{16}$/i));
const gmailSender = z.object({ from: gmailMailbox, appPassword: gmailPassword });

export function campaignDisplayName(businessName: string) {
  return `${businessName} via Stemworks`;
}

export function supportsTicketEmail(provider: string | undefined) {
  return provider === "gmail" || provider === "demo";
}

export function emailConfig(desk: EventDesk = DEFAULT_EVENT_DESK) {
  if (desk === "jade") {
    const { JADE_EVENTS_GMAIL_SMTP_USER: from, JADE_EVENTS_GMAIL_SMTP_APP_PASSWORD: appPassword,
      JADE_EVENTS_MESSAGING_JOB_SECRET: jobSecret, JADE_EVENTS_MESSAGING_UNSUBSCRIBE_SECRET: unsubscribeSecret,
      MESSAGING_PUBLIC_URL: url } = process.env;
    const sender = gmailSender.safeParse({ from, appPassword });
    const origin = publicOrigin(url);
    return sender.success && origin && jobSecret && unsubscribeSecret
      ? { origin, jobSecret, unsubscribeSecret, provider: "gmail" as const, ...sender.data } : null;
  }
  const { MESSAGING_EMAIL_PROVIDER: provider = "resend", RESEND_API_KEY: key, MESSAGING_FROM_EMAIL: from,
    GMAIL_SMTP_USER, GMAIL_SMTP_APP_PASSWORD, MESSAGING_PUBLIC_URL: url,
    MESSAGING_JOB_SECRET: jobSecret, MESSAGING_UNSUBSCRIBE_SECRET: unsubscribeSecret } = process.env;
  if (!url || !jobSecret || !unsubscribeSecret) return null;
    const origin = publicOrigin(url);
    if (!origin) return null;
    const common = { origin, jobSecret, unsubscribeSecret };
    // Hosted demo path: queue + worker run without SMTP. Swap to gmail/resend for live delivery.
    if (provider === "demo") {
      return {
        ...common,
        provider: "demo" as const,
        from: (from?.trim() || "demo@stemworks.local"),
      } as const;
    }
    if (provider === "gmail") {
      const sender = gmailSender.safeParse({ from: GMAIL_SMTP_USER, appPassword: GMAIL_SMTP_APP_PASSWORD });
      if (!sender.success) return null;
      return { ...common, provider, ...sender.data } as const;
    }
    if (provider === "resend" && key && from) return { ...common, provider, key, from } as const;
    return null;
}

function publicOrigin(url: string | undefined) {
  try {
    const parsed = new URL(url ?? "");
    return parsed.protocol === "https:" || (parsed.protocol === "http:" && parsed.hostname === "localhost") ? parsed.origin : null;
  } catch { return null; }
}

export function smsConfig(desk: EventDesk = DEFAULT_EVENT_DESK) {
  if (desk === "jade") {
    const { JADE_EVENTS_TWILIO_ACCOUNT_SID: account, JADE_EVENTS_TWILIO_AUTH_TOKEN: token, JADE_EVENTS_TWILIO_MESSAGING_SERVICE_SID: service } = process.env;
    return account && token && service ? { account, token, service } : null;
  }
  const { TWILIO_ACCOUNT_SID: account, TWILIO_AUTH_TOKEN: token, TWILIO_MESSAGING_SERVICE_SID: service } = process.env;
  return account && token && service ? { account, token, service } : null;
}

export function requireEmailConfig(desk: EventDesk = DEFAULT_EVENT_DESK) {
  const config = emailConfig(desk);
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

export function unsubscribeSecretFor(desk: EventDesk) {
  return desk === "jade" ? process.env.JADE_EVENTS_MESSAGING_UNSUBSCRIBE_SECRET : process.env.MESSAGING_UNSUBSCRIBE_SECRET;
}

export function verifyUnsubscribeToken(token: string, secret: string) {
  const [id] = token.split(".");
  return /^[a-z0-9]{10,50}$/.test(id) && secretMatches(token, unsubscribeToken(id, secret)) ? id : null;
}
