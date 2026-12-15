import { z } from "zod";
import { prisma } from "@/lib/db";
import { configuredMessagingVendor } from "@/lib/experiences/messaging-auth";
import { getSupabaseServiceRoleKey } from "@/lib/supabase/env";
import { AccountError } from "./accounts";
import type { DemoSessionState } from "./session";
import type { VentureKey } from "./ventures";

export const vendorProfileInput = z.object({
  name: z.string().trim().min(1).max(120),
  services: z.string().trim().min(1).max(2000),
});
type Profile = z.infer<typeof vendorProfileInput> & { businessKey: string; memberId: string };

export async function vendorProfile(session: DemoSessionState) {
  if (!session.staffId || session.role !== "vendor" || session.appOwner) return null;
  const [profile] = await prisma.$queryRaw<Profile[]>`
    SELECT p.name, p.services, p.business_key AS "businessKey", p.member_id AS "memberId"
    FROM stemworks_accounts.vendor_profiles p JOIN stemworks_accounts.members m ON m.id = p.member_id
    WHERE m.auth_id = ${session.staffId}::uuid AND m.venture = ${session.activeVenture}
      AND m.status = 'active' AND m.role = 'vendor'`;
  return profile ?? null;
}

export async function saveVendorProfile(session: DemoSessionState, input: z.infer<typeof vendorProfileInput>) {
  if (!session.staffId || session.role !== "vendor" || session.appOwner) {
    throw new AccountError("Sign in with a vendor account.", 403);
  }
  const desk = session.activeVenture === "diaz_ventures" ? "jade" : "pampered_soul";
  const existingKey = session.activeVenture === "luminary" ? null : configuredMessagingVendor(session.staffId, desk)?.businessKey ?? null;
  const count = await prisma.$executeRaw`
    INSERT INTO stemworks_accounts.vendor_profiles (member_id, venture, business_key, name, services)
    SELECT m.id, m.venture, coalesce(${existingKey}::text, 'vendor_' || replace(m.id::text, '-', '')), ${input.name}, ${input.services}
    FROM stemworks_accounts.members m
    WHERE m.auth_id = ${session.staffId}::uuid AND m.venture = ${session.activeVenture}
      AND m.status = 'active' AND m.role = 'vendor'
    ON CONFLICT (member_id) DO UPDATE
    SET name = excluded.name, services = excluded.services, updated_at = now()`;
  if (!count) throw new AccountError("This vendor account no longer has access.", 403);
}

export async function listVendorProfiles(venture: VentureKey) {
  if (!getSupabaseServiceRoleKey()) return [];
  return prisma.$queryRaw<Profile[]>`
    SELECT p.name, p.services, p.business_key AS "businessKey", p.member_id AS "memberId"
    FROM stemworks_accounts.vendor_profiles p JOIN stemworks_accounts.members m ON m.id = p.member_id
    WHERE p.venture = ${venture} AND m.role = 'vendor' AND m.status = 'active'
    ORDER BY p.name`;
}
