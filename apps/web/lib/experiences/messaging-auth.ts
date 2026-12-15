import { createServerClient, type SetAllCookies } from "@supabase/ssr";
import { cookies } from "next/headers";
import { z } from "zod";
import { MESSAGING_AUTH_COOKIE } from "@/lib/auth/session";
import { managedAccountAccess } from "@/lib/auth/account-access";
import { PublicError } from "@/lib/experiences/errors";
import { getSupabaseAnonKey, getSupabaseUrl } from "@/lib/supabase/env";
import { DEFAULT_EVENT_DESK, type EventDesk } from "@/lib/experiences/event-desks";

const vendorSchema = z.object({
  businessKey: z.string().regex(/^[a-z0-9_]+$/),
  senderName: z.string().trim().min(1).max(120).regex(/^[^\r\n<>"\\]+$/),
  replyTo: z.string().email(),
  mailingAddress: z.string().trim().min(1).max(400),
});

export function messagingAuth(setAll?: SetAllCookies) {
  const url = getSupabaseUrl();
  const key = getSupabaseAnonKey();
  if (!url || !key) return null;
  const store = cookies();
  return createServerClient(url, key, {
    cookieOptions: { name: MESSAGING_AUTH_COOKIE, httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" },
    cookies: {
      getAll: () => store.getAll(),
      setAll: setAll ?? ((values) => {
        try { values.forEach(({ name, value, options }) => store.set(name, value, options)); }
        catch { /* Server components are read-only. Actions and route handlers can refresh cookies. */ }
      }),
    },
  });
}

export function configuredMessagingVendor(id: string, desk: EventDesk) {
  const prefix = desk === "jade" ? "JADE_EVENTS_" : "";
  const members = JSON.parse(process.env[`${prefix}MESSAGING_VENDOR_MEMBERSHIPS`] || "{}");
  const vendor = vendorSchema.safeParse(Object.hasOwn(members, id) ? members[id] : null);
  return vendor.success ? vendor.data : null;
}

export async function messagingIdentity(desk: EventDesk = DEFAULT_EVENT_DESK) {
  const auth = messagingAuth();
  if (!auth) return null;
  const { data: { user } } = await auth.auth.getUser();
  if (!user?.email_confirmed_at) return null;
  const email = user.email?.trim().toLowerCase();
  const access = await managedAccountAccess(email ?? "", user.id);
  if (access && (access.status !== "active" || access.auth_id !== user.id)) return null;
  const prefix = desk === "jade" ? "JADE_EVENTS_" : "";
  const ownerEmail = process.env[`${prefix}MESSAGING_OWNER_EMAIL`]?.trim().toLowerCase();
  const owner = Boolean(email && email === ownerEmail);
  const operator = owner ||
    (process.env[`${prefix}MESSAGING_OPERATOR_IDS`] || "").split(",").map((id) => id.trim()).includes(user.id);
  return { owner, operator, email, vendor: configuredMessagingVendor(user.id, desk) };
}

export function liveMessagingAuthRequired(desk: EventDesk = DEFAULT_EVENT_DESK) {
  if (desk === "jade") return Boolean(process.env.JADE_EVENTS_MESSAGING_REQUIRE_AUTH === "true" ||
    process.env.JADE_EVENTS_GMAIL_SMTP_APP_PASSWORD || process.env.JADE_EVENTS_STRIPE_SECRET_KEY);
  return Boolean(process.env.MESSAGING_REQUIRE_AUTH === "true" || process.env.RESEND_API_KEY ||
    process.env.GMAIL_SMTP_APP_PASSWORD || process.env.TWILIO_AUTH_TOKEN);
}

export async function requireEventOperator() {
  if (liveMessagingAuthRequired() && !(await messagingIdentity())?.operator) {
    throw new PublicError("Sign in to Messaging with a Pampered Soul staff account first.", 403);
  }
}

export async function requireVendorBusiness(requested: string, desk: EventDesk = DEFAULT_EVENT_DESK) {
  // Demo mode preserves operational roster access, but never exposes contacts.
  if (!liveMessagingAuthRequired(desk)) return { businessKey: requested, includeEmail: false };
  const identity = await messagingIdentity(desk);
  if (identity?.operator) return { businessKey: requested, includeEmail: true };
  if (!identity?.vendor || identity.vendor.businessKey !== requested) {
    throw new PublicError("Sign in to Messaging with an account for this vendor.", 403);
  }
  return { businessKey: identity.vendor.businessKey, includeEmail: true };
}
