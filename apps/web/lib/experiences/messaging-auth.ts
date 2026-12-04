import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { z } from "zod";
import { PublicError } from "@/lib/experiences/errors";
import { getSupabaseAnonKey, getSupabaseUrl } from "@/lib/supabase/env";

const vendorSchema = z.object({
  businessKey: z.string().regex(/^[a-z0-9_]+$/),
  senderName: z.string().trim().min(1).max(120).regex(/^[^\r\n<>"\\]+$/),
  replyTo: z.string().email(),
  mailingAddress: z.string().trim().min(1).max(400),
});

export function messagingAuth() {
  const url = getSupabaseUrl();
  const key = getSupabaseAnonKey();
  if (!url || !key) return null;
  const store = cookies();
  return createServerClient(url, key, {
    cookieOptions: { name: "stemworks-messaging-auth", httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" },
    cookies: {
      getAll: () => store.getAll(),
      setAll: (values) => {
        try { values.forEach(({ name, value, options }) => store.set(name, value, options)); }
        catch { /* Server components are read-only. Actions and route handlers can refresh cookies. */ }
      },
    },
  });
}

export async function messagingIdentity() {
  const auth = messagingAuth();
  if (!auth) return null;
  const { data: { user } } = await auth.auth.getUser();
  if (!user?.email_confirmed_at) return null;
  const members = JSON.parse(process.env.MESSAGING_VENDOR_MEMBERSHIPS || "{}");
  const vendor = vendorSchema.safeParse(Object.hasOwn(members, user.id) ? members[user.id] : null);
  const email = user.email?.trim().toLowerCase();
  const ownerEmail = process.env.MESSAGING_OWNER_EMAIL?.trim().toLowerCase();
  const owner = Boolean(email && email === ownerEmail);
  const operator = owner ||
    (process.env.MESSAGING_OPERATOR_IDS || "").split(",").map((id) => id.trim()).includes(user.id);
  return { owner, operator, email, vendor: vendor.success ? vendor.data : null };
}

export function liveMessagingAuthRequired() {
  return Boolean(process.env.MESSAGING_REQUIRE_AUTH === "true" || process.env.RESEND_API_KEY ||
    process.env.GMAIL_SMTP_APP_PASSWORD || process.env.TWILIO_AUTH_TOKEN);
}

export async function requireEventOperator() {
  if (liveMessagingAuthRequired() && !(await messagingIdentity())?.operator) {
    throw new PublicError("Sign in to Messaging with a Pampered Soul staff account first.", 403);
  }
}

export async function requireVendorBusiness(requested: string) {
  // Demo mode preserves operational roster access, but never exposes contacts.
  if (!liveMessagingAuthRequired()) return { businessKey: requested, includeEmail: false };
  const identity = await messagingIdentity();
  if (identity?.operator) return { businessKey: requested, includeEmail: true };
  if (!identity?.vendor || identity.vendor.businessKey !== requested) {
    throw new PublicError("Sign in to Messaging with an account for this vendor.", 403);
  }
  return { businessKey: identity.vendor.businessKey, includeEmail: true };
}
