/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { eventStatusLabel, wallFirstName } from "@/lib/experiences/catalog";
import { prisma } from "@/lib/db";
import { eventDeskForVenture, eventVenture } from "@/lib/experiences/event-scope";
import type { EventDesk } from "@/lib/experiences/event-desks";
import { PublicError } from "@/lib/experiences/errors";
import { readRegistrationAnswers, readRegistrationQuestions, type RegistrationQuestion } from "@/lib/experiences/registration-questions";
import { occupiedStatuses } from "@/lib/experiences/ticket-availability";
import { soldTicketsByTier, storedTicketLines, ticketLabels } from "@/lib/experiences/ticket-mix";

export type TicketTierRecord = {
  id: string;
  key: string;
  label: string;
  description: string;
  priceCents: number;
  quantityAvailable: number;
  quantitySold: number;
  remaining: number;
  sortOrder: number;
  isActive: boolean;
  salesStart: string | null;
  salesEnd: string | null;
  requiresApproval: boolean;
  hidden: boolean;
};

export type ItineraryBlock = {
  id: string;
  startsAtLabel: string;
  title: string;
  detail: string | null;
  placeLabel: string | null;
  emoji: string | null;
  serviceKey: string | null;
  durationMinutes: number | null;
  menuPriceCents: number | null;
  category: string | null;
  sortOrder: number;
};

export type ExperienceEventRecord = {
  id: string;
  slug: string;
  publicSlug: string | null;
  title: string;
  summary: string;
  location: string;
  startsOn: string;
  endsOn: string | null;
  endsAtLabel: string | null;
  startsAtLabel: string | null;
  timeZone?: string | null;
  capacity: number;
  ticketPriceCents: number;
  status: string;
  statusLabel: string;
  desk: EventDesk;
  disclosureText: string;
  hostDisplayName: string;
  registrationQuestions: RegistrationQuestion[];
  waitlistEnabled: boolean;
  coverImageUrl: string | null;
  pageTheme: string | null;
  eventVisibility: string;
  confirmationMessage: string | null;
  registeredCount: number;
  ticketCount: number;
  attendedCount: number;
  goingCount: number;
  vendors: {
    id: string;
    businessKey: string;
    displayName: string;
    roleLabel: string;
    sortOrder: number;
  }[];
  tiers: TicketTierRecord[];
  itinerary: ItineraryBlock[];
};

export type GuestWallEntry = {
  wallName: string;
  guestNote: string | null;
  ticketQuantity: number;
};

const eventInclude = {
  venture: { select: { key: true } },
  vendors: { orderBy: { sortOrder: "asc" as const } },
  tiers: { orderBy: { sortOrder: "asc" as const } },
  itineraryItems: { orderBy: { sortOrder: "asc" as const } },
  registrations: {
    select: {
      status: true,
      ticketQuantity: true,
      ticketMix: true,
      amountPaidCents: true,
      tierId: true,
    },
  },
};

export async function getEventBySlug(slug: string, desk?: EventDesk): Promise<ExperienceEventRecord | null> {
  const row = await prisma.experienceEvent.findUnique({
    where: { slug, ventureId: desk ? (await eventVenture(desk)).id : undefined },
    include: eventInclude,
  });
  if (!row) return null;
  return toRecord(row);
}

export async function listExperienceEvents(desk?: EventDesk): Promise<ExperienceEventRecord[]> {
  const venture = await eventVenture(desk);
  const rows = await prisma.experienceEvent.findMany({
    where: { ventureId: venture.id },
    include: eventInclude,
    orderBy: [{ startsOn: "asc" }],
  });
  return rows.map(toRecord);
}

export async function getPublicEvent(slug: string): Promise<ExperienceEventRecord | null> {
  const row = await prisma.experienceEvent.findUnique({ where: { slug }, include: eventInclude })
    ?? await prisma.experienceEvent.findUnique({
    where: { publicSlug: slug },
    include: eventInclude,
  });
  return row && ["open", "full"].includes(row.status) ? toRecord(row) : null;
}

export async function getPrimaryEvent(desk?: EventDesk): Promise<ExperienceEventRecord | null> {
  const events = await listExperienceEvents(desk);
  return events.find((event) => event.status === "open" || event.status === "full") ?? events[0] ?? null;
}

export async function listGuestWall(eventId: string): Promise<GuestWallEntry[]> {
  const rows = await prisma.eventRegistration.findMany({
    where: {
      eventId,
      showOnGuestWall: true,
      status: { in: ["registered", "confirmed", "attended"] },
    },
    include: { guest: true },
    orderBy: [{ createdAt: "desc" }],
    take: 48,
  });
  return rows.map((row) => ({
    wallName: row.wallName || wallFirstName(row.guest.fullName),
    guestNote: row.guestNote,
    ticketQuantity: row.ticketQuantity,
  }));
}

export async function listRegistrations(eventId: string) {
  const rows = await prisma.eventRegistration.findMany({
    where: { eventId },
    include: {
      guest: true,
      tier: true,
      consents: { include: { vendor: true } },
      refunds: { where: { completedAt: null }, select: { amountCents: true }, take: 1 },
    },
    orderBy: [{ createdAt: "asc" }],
  });
  return rows.map((row) => ({
    id: row.id,
    status: row.status,
    partySize: row.partySize,
    ticketQuantity: row.ticketQuantity,
    amountPaidCents: row.amountPaidCents,
    refundedCents: row.refundedCents,
    pendingRefundCents: row.refunds[0]?.amountCents ?? null,
    confirmationCode: row.confirmationCode,
    notes: row.notes,
    checkedInAt: row.checkedInAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    tierId: row.tierId,
    tierIds: storedTicketLines(row).map(({ tierId }) => tierId),
    tierLabel: ticketLabels(row, row.tier?.label ?? null),
    mixedTickets: Boolean(row.ticketMix),
    answers: readRegistrationAnswers(row.registrationAnswers),
    guest: {
      id: row.guest.id,
      fullName: row.guest.fullName,
      email: row.guest.email,
      phone: row.guest.phone,
    },
    consents: row.consents.map((consent) => ({
      vendorId: consent.vendorId,
      businessKey: consent.vendor.businessKey,
      displayName: consent.vendor.displayName,
      granted: consent.granted && !consent.revokedAt,
      channelScope: consent.channelScope,
    })),
  }));
}

export async function checkInRegistration(registrationId: string, desk?: EventDesk) {
  const row = await prisma.eventRegistration.findUnique({
    where: { id: registrationId, event: { ventureId: (await eventVenture(desk)).id } },
    include: { event: { select: { status: true } } },
  });
  if (!row) throw new PublicError("That guest registration could not be found. Refresh the guest list and try again.", 404);
  if (row.status === "cancelled") throw new PublicError("This registration was cancelled and cannot be checked in.");
  if (!["open", "full", "completed"].includes(row.event.status)) throw new PublicError("Check-in is unavailable for this event.", 409);
  if (!occupiedStatuses.includes(row.status)) throw new PublicError("Confirm this guest’s ticket before checking them in.");
  if (row.status === "attended") return row;
  return prisma.eventRegistration.update({
    where: { id: registrationId, status: row.status, event: { status: { in: ["open", "full", "completed"] } } },
    data: { status: "attended", checkedInAt: new Date() },
  });
}

function toRecord(row: {
  venture: { key: string };
  id: string;
  slug: string;
  publicSlug: string | null;
  title: string;
  summary: string;
  location: string;
  startsOn: string;
  endsOn: string | null;
  endsAtLabel: string | null;
  startsAtLabel: string | null;
  timeZone?: string | null;
  capacity: number;
  ticketPriceCents: number;
  status: string;
  disclosureText: string;
  hostDisplayName: string;
  registrationQuestions: string | null;
  waitlistEnabled: boolean;
  coverImageUrl: string | null;
  pageTheme: string | null;
  eventVisibility: string;
  confirmationMessage: string | null;
  vendors: { id: string; businessKey: string; displayName: string; roleLabel: string; sortOrder: number }[];
  tiers: {
    id: string;
    key: string;
    label: string;
    description: string;
    priceCents: number;
    quantityAvailable: number;
    sortOrder: number;
    isActive: boolean;
    salesStart: string | null;
    salesEnd: string | null;
    requiresApproval: boolean;
    unlockCode: string | null;
  }[];
  itineraryItems?: {
    id: string;
    startsAtLabel: string;
    title: string;
    detail: string | null;
    placeLabel: string | null;
    emoji: string | null;
    serviceKey: string | null;
    durationMinutes: number | null;
    menuPriceCents: number | null;
    category: string | null;
    sortOrder: number;
  }[];
  registrations: {
    status: string;
    ticketQuantity: number;
    amountPaidCents: number;
    tierId: string | null;
    ticketMix: string | null;
  }[];
}): ExperienceEventRecord {
  const active = row.registrations.filter((reg) => occupiedStatuses.includes(reg.status));
  const attended = row.registrations.filter((reg) => reg.status === "attended");
  const ticketCount = active.reduce((sum, reg) => sum + reg.ticketQuantity, 0);
  const soldByTier = soldTicketsByTier(active);

  return {
    id: row.id,
    slug: row.slug,
    publicSlug: row.publicSlug,
    title: row.title,
    summary: row.summary,
    location: row.location,
    startsOn: row.startsOn,
    endsOn: row.endsOn,
    endsAtLabel: row.endsAtLabel,
    startsAtLabel: row.startsAtLabel,
    timeZone: row.timeZone,
    capacity: row.capacity,
    ticketPriceCents: row.ticketPriceCents,
    status: row.status,
    statusLabel: eventStatusLabel(row.status),
    desk: eventDeskForVenture(row.venture.key),
    disclosureText: row.disclosureText,
    hostDisplayName: row.hostDisplayName,
    registrationQuestions: readRegistrationQuestions(row.registrationQuestions),
    waitlistEnabled: row.waitlistEnabled,
    coverImageUrl: row.coverImageUrl,
    pageTheme: row.pageTheme,
    eventVisibility: row.eventVisibility,
    confirmationMessage: row.confirmationMessage,
    registeredCount: active.length,
    ticketCount,
    attendedCount: attended.length,
    goingCount: active.length,
    vendors: row.vendors,
    itinerary: (row.itineraryItems ?? []).map((item) => ({
      id: item.id,
      startsAtLabel: item.startsAtLabel,
      title: item.title,
      detail: item.detail,
      placeLabel: item.placeLabel,
      emoji: item.emoji,
      serviceKey: item.serviceKey,
      durationMinutes: item.durationMinutes,
      menuPriceCents: item.menuPriceCents,
      category: item.category,
      sortOrder: item.sortOrder,
    })),
    tiers: row.tiers.map((tier) => {
      const quantitySold = soldByTier.get(tier.id) ?? 0;
      return {
        id: tier.id,
        key: tier.key,
        label: tier.label,
        description: tier.description,
        priceCents: tier.priceCents,
        quantityAvailable: tier.quantityAvailable,
        quantitySold,
        remaining: Math.max(0, tier.quantityAvailable - quantitySold),
        sortOrder: tier.sortOrder,
        isActive: tier.isActive,
        salesStart: tier.salesStart,
        salesEnd: tier.salesEnd,
        requiresApproval: tier.requiresApproval,
        hidden: Boolean(tier.unlockCode),
      };
    }),
  };
}
