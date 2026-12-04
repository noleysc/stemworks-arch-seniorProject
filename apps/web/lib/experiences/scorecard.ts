/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { prisma } from "@/lib/db";
import { getPrimaryEvent } from "@/lib/experiences/events";
import { occupiedStatuses } from "@/lib/experiences/ticket-availability";
import { eventVenture } from "@/lib/experiences/event-scope";
import { DEFAULT_EVENT_DESK, type EventDesk } from "@/lib/experiences/event-desks";
import { soldTicketsByTier, ticketRevenueByTier } from "@/lib/experiences/ticket-mix";

export type EventScorecard = {
  eventId: string;
  slug: string;
  title: string;
  startsOn: string;
  capacity: number;
  registrations: number;
  ticketsSold: number;
  attendance: number;
  checkInRate: number | null;
  ticketRevenueCents: number;
  potentialTicketCents: number;
  optInsByVendor: { businessKey: string; displayName: string; optIns: number }[];
  followUpQueued: number;
  followUpSent: number;
  consentAudits: number;
  sources: { source: string; views: number; registrations: number }[];
  feedback: { rating: number; text: string | null }[];
  tiers: { key: string; label: string; sold: number; remaining: number; revenueCents: number }[];
};

export async function eventScorecard(slug?: string, desk: EventDesk = DEFAULT_EVENT_DESK): Promise<EventScorecard | null> {
  const fallback = slug ? null : await getPrimaryEvent(desk);
  const lookup = slug ?? fallback?.slug;
  if (!lookup) return null;

  const event = await prisma.experienceEvent.findUnique({
    where: { slug: lookup, ventureId: (await eventVenture(desk)).id },
    include: {
      traffic: true,
      vendors: { orderBy: { sortOrder: "asc" } },
      tiers: { orderBy: { sortOrder: "asc" } },
      registrations: {
        include: { consents: true, tier: true },
      },
    },
  });
  if (!event) return null;

  const active = event.registrations.filter((reg) => occupiedStatuses.includes(reg.status));
  const attended = active.filter((reg) => reg.status === "attended");
  const ticketsSold = active.reduce((sum, reg) => sum + reg.ticketQuantity, 0);
  const ticketRevenueCents = event.registrations.reduce((sum, reg) => sum + reg.amountPaidCents - reg.refundedCents, 0);
  const general = event.tiers[0];
  const remainingSeats = Math.max(0, event.capacity - ticketsSold);
  const potentialTicketCents =
    ticketRevenueCents + remainingSeats * (general?.priceCents ?? event.ticketPriceCents);

  const optInsByVendor = event.vendors.map((vendor) => {
    const optIns = active.filter((reg) =>
      reg.consents.some((consent) => consent.vendorId === vendor.id && consent.granted && !consent.revokedAt),
    ).length;
    return {
      businessKey: vendor.businessKey,
      displayName: vendor.displayName,
      optIns,
    };
  });

  const crm = await prisma.businessCrmContact.findMany({
    where: { sourceEventId: event.id, status: "active" },
    select: { followUpStatus: true },
  });

  const consentAudits = await prisma.consentAudit.count({
    where: { guest: { eventDesk: desk }, businessKey: { in: event.vendors.map((vendor) => vendor.businessKey) } },
  });

  const soldByTier = soldTicketsByTier(active);
  const revenue = new Map<string, number>();
  for (const row of event.registrations) {
    for (const { tierId, amount } of ticketRevenueByTier(row)) revenue.set(tierId, (revenue.get(tierId) ?? 0) + amount);
  }
  const tiers = event.tiers.map((tier) => {
    const sold = soldByTier.get(tier.id) ?? 0;
    return {
      key: tier.key,
      label: tier.label,
      sold,
      remaining: Math.max(0, tier.quantityAvailable - sold),
      revenueCents: revenue.get(tier.id) ?? 0,
    };
  });
  const sources = new Map<string, { source: string; views: number; registrations: number }>();
  for (const visit of event.traffic) {
    const row = sources.get(visit.source) ?? { source: visit.source, views: 0, registrations: 0 };
    row.views += visit.views;
    sources.set(visit.source, row);
  }
  for (const registration of active) {
    const source = registration.referralSource ?? "direct";
    const row = sources.get(source) ?? { source, views: 0, registrations: 0 };
    row.registrations += 1;
    sources.set(source, row);
  }

  return {
    eventId: event.id,
    slug: event.slug,
    title: event.title,
    startsOn: event.startsOn,
    capacity: event.capacity,
    registrations: active.length,
    ticketsSold,
    attendance: attended.length,
    checkInRate: active.length === 0 ? null : attended.length / active.length,
    ticketRevenueCents,
    potentialTicketCents,
    optInsByVendor,
    followUpQueued: crm.filter((row) => row.followUpStatus === "queued").length,
    followUpSent: crm.filter((row) => row.followUpStatus === "sent" || row.followUpStatus === "replied").length,
    consentAudits,
    sources: Array.from(sources.values()).sort((a, b) => b.views - a.views || a.source.localeCompare(b.source)),
    feedback: event.registrations.flatMap((row) => row.feedbackRating === null ? [] : [{ rating: row.feedbackRating, text: row.feedbackText }]),
    tiers,
  };
}

export function projectExperienceCents(scorecard: EventScorecard) {
  return {
    confirmedCents: scorecard.ticketRevenueCents,
    potentialCents: Math.max(scorecard.potentialTicketCents, scorecard.ticketRevenueCents),
    openCount: scorecard.ticketsSold,
  };
}
