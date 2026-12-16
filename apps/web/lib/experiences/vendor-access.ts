import type { DemoSessionState } from "@/lib/auth/session";
import { vendorProfile } from "@/lib/auth/vendor-profiles";
import type { EventDesk } from "./event-desks";
import { PublicError } from "./errors";
import { configuredMessagingVendor, messagingIdentity, requireVendorBusiness } from "./messaging-auth";

export async function vendorEventAccess(session: DemoSessionState, desk: EventDesk, requested: string) {
  if (!session.staffId || session.role !== "vendor") return requireVendorBusiness(requested, desk);
  const profile = await vendorProfile(session);
  const legacy = configuredMessagingVendor(session.staffId, desk);
  if (requested !== (profile?.businessKey ?? legacy?.businessKey)) {
    throw new PublicError("Choose an event assigned to your vendor business.", 403);
  }
  const identity = legacy && await messagingIdentity(desk);
  return {
    businessKey: requested,
    includeEmail: Boolean(identity && identity.email === session.staffEmail && identity.vendor?.businessKey === requested),
  };
}
