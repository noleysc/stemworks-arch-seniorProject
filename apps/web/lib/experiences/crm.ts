/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { z } from "zod";

import { FOLLOW_UP_STATUSES, businessNameFromKey, followUpStatusLabel } from "@/lib/experiences/catalog";
import { prisma } from "@/lib/db";
import { eventVenture } from "@/lib/experiences/event-scope";
import type { EventDesk } from "@/lib/experiences/event-desks";
import { PublicError } from "@/lib/experiences/errors";
import { occupiedStatuses } from "@/lib/experiences/ticket-availability";

const followUpKeys = FOLLOW_UP_STATUSES.map((item) => item.key) as [string, ...string[]];

export const followUpInputSchema = z.object({
  followUpStatus: z.enum(followUpKeys),
  lastInteraction: z.string().trim().max(500).optional().or(z.literal("")),
});

export type CrmContactRecord = {
  id: string;
  businessKey: string;
  businessName: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  status: string;
  followUpStatus: string;
  followUpLabel: string;
  lastInteraction: string | null;
  sourceEventId: string | null;
  createdAt: string;
};

export async function listCrmContacts(businessKey?: string, desk?: EventDesk): Promise<CrmContactRecord[]> {
  const venture = await eventVenture(desk);
  const rows = await prisma.businessCrmContact.findMany({
    where: {
      status: "active", ventureId: venture.id,
      ...(businessKey ? { businessKey } : {}),
    },
    orderBy: [{ createdAt: "desc" }],
  });
  const vendors = await prisma.eventVendor.findMany({
    where: { event: { ventureId: venture.id }, businessKey: { in: Array.from(new Set(rows.map((row) => row.businessKey))) } },
    select: { businessKey: true, displayName: true },
  });
  const names = new Map(vendors.map((vendor) => [vendor.businessKey, vendor.displayName]));
  return rows.map((row) => ({
    id: row.id,
    businessKey: row.businessKey,
    businessName: names.get(row.businessKey) ?? businessNameFromKey(row.businessKey),
    fullName: row.fullName,
    email: row.email,
    phone: row.phone,
    status: row.status,
    followUpStatus: row.followUpStatus,
    followUpLabel: followUpStatusLabel(row.followUpStatus),
    lastInteraction: row.lastInteraction,
    sourceEventId: row.sourceEventId,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function updateFollowUp(id: string, raw: z.infer<typeof followUpInputSchema>, desk?: EventDesk) {
  const input = followUpInputSchema.parse(raw);
  const existing = await prisma.businessCrmContact.findUnique({ where: { id, ventureId: (await eventVenture(desk)).id } });
  if (!existing || existing.status !== "active") throw new PublicError("That contact is no longer available. Refresh the contact list and try again.", 404);
  return prisma.businessCrmContact.update({
    where: { id },
    data: {
      followUpStatus: input.followUpStatus,
      lastInteraction: input.lastInteraction?.trim() || existing.lastInteraction,
    },
  });
}

/**
 * Vendor-scoped guest visibility for an event.
 * Operational presence for everyone registered; contact channels only when opted in.
 */
export async function vendorGuestView(eventId: string, businessKey: string, access?: { includeEmail: boolean }) {
  const vendor = await prisma.eventVendor.findFirst({
    where: { eventId, businessKey },
  });
  if (!vendor) throw new PublicError("That business is not part of this event. Choose a participating business.");

  const registrations = await prisma.eventRegistration.findMany({
    where: { eventId, status: { in: occupiedStatuses } },
    include: {
      guest: true,
      consents: { where: { vendorId: vendor.id } },
    },
    orderBy: [{ guest: { fullName: "asc" } }],
  });

  return registrations.map((row) => {
    const consent = row.consents[0];
    const optedIn = Boolean(consent?.granted && !consent.revokedAt);
    return {
      registrationId: row.id,
      status: row.status,
      partySize: row.partySize,
      checkedInAt: row.checkedInAt?.toISOString() ?? null,
      guestName: row.guest.fullName,
      email: optedIn && access?.includeEmail !== false ? row.guest.email : null,
      phone: optedIn && !access ? row.guest.phone : null,
      marketingOptIn: optedIn,
    };
  });
}
