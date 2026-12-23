import { z } from "zod";
import type { DemoSessionState } from "@/lib/auth/session";
import { prisma } from "@/lib/db";

export const customerContact = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(7).max(30).regex(/^[+()\d .-]+$/),
});

export type CustomerContact = z.infer<typeof customerContact> & { email: string };

export function customerId(session: DemoSessionState) {
  return session.signedIn && !session.preview && !session.appOwner && session.role === "customer"
    ? session.staffId : undefined;
}

export function simulateCheckout(session: DemoSessionState) {
  return Boolean(session.preview || (session.signedIn && session.role === "customer" && !customerId(session)));
}

export async function customerDetails(session: DemoSessionState): Promise<CustomerContact | undefined> {
  if (!session.signedIn || session.role !== "customer" || session.appOwner) return;
  const authId = customerId(session);
  if (!authId) return { fullName: "Alex Taylor", phone: "239-555-0123", email: "alex@example.com" };
  const profile = await prisma.customerProfile.findUnique({ where: { authId } });
  return { fullName: profile?.fullName ?? "", phone: profile?.phone ?? "", email: session.staffEmail ?? "" };
}
