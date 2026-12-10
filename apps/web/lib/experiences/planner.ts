/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { Prisma } from "@prisma/client";
import { z } from "zod";

import { prisma } from "@/lib/db";
import {
  disclosureFor,
  DEFAULT_EVENT_LOCATION,
  DEFAULT_HOST_NAME,
  businessKeyFromName,
  slugifyTitle,
} from "@/lib/experiences/catalog";
import { itineraryDraftSchema, resolveItineraryDraft } from "@/lib/experiences/itinerary-draft";
import { eventVenture } from "@/lib/experiences/event-scope";
import { DEFAULT_EVENT_DESK, EVENT_DESKS, type EventDesk } from "@/lib/experiences/event-desks";
import { PublicError } from "@/lib/experiences/errors";
import { EVENT_TIME_ZONE, eventEnd, eventTimeInput, resolveEventStart } from "@/lib/experiences/event-time";
import { emailConfig, supportsTicketEmail } from "@/lib/experiences/messaging-config";
import { registrationQuestionsSchema } from "@/lib/experiences/registration-questions";
import { reservedStatuses, ticketAvailability, ticketAvailabilitySchema } from "@/lib/experiences/ticket-availability";
import { eventPromosSchema } from "@/lib/experiences/event-promo";
import { soldTicketsByTier, storedTicketLines } from "@/lib/experiences/ticket-mix";

const endFields = {
  endsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal("")).optional(),
  endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).or(z.literal("")).optional(),
};
const guestPageFields = {
  coverImageUrl: z.string().trim().max(500).regex(/^https:\/\/[^\s]+$/i, "Use an HTTPS cover image link.").or(z.literal("")).optional(),
  eventVisibility: z.enum(["public", "unlisted"]).optional(),
  confirmationMessage: z.string().trim().max(1200).optional(),
  pageTheme: z.enum(["", "ink", "warm", "light"]).optional(),
  publicSlug: z.string().trim().toLowerCase().regex(/^(?:[a-z0-9]+(?:-[a-z0-9]+)*)?$/, "Use letters, numbers, and single hyphens in the event URL.").max(64).optional(),
};

const dollarToCents = (value: string | number) => {
  const n = typeof value === "number" ? value : Number(String(value).replace(/[^0-9.]/g, ""));
  if (!Number.isFinite(n) || n < 0) throw new PublicError("Enter a valid ticket price of zero or more.");
  return Math.round(n * 100);
};

function validateTicketNames(tiers: { label: string }[], context: z.RefinementCtx) {
  const names = new Set<string>();
  tiers.forEach((tier, index) => {
    // Match key generation exactly, including case, punctuation, and truncation.
    const key = slugifyTitle(tier.label);
    if (names.has(key)) {
      context.addIssue({
        code: "custom",
        path: [index, "label"],
        message: "Ticket types must have different names. Rename the duplicate ticket type.",
      });
    }
    names.add(key);
  });
}

export const ownerEventSchema = z.object({
  title: z.string().trim().min(1, "Event title is required.").max(160),
  summary: z.string().trim().min(1, "Tell guests what this is.").max(800),
  location: z.string().trim().min(1, "Location is required.").max(200).default(DEFAULT_EVENT_LOCATION),
  startsOn: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a YYYY-MM-DD date."),
  startsAtLabel: z.string().trim().min(1, "Time is required.").max(80),
  timeZone: z.string().trim().max(80).default(EVENT_TIME_ZONE),
  ...endFields,
  ...guestPageFields,
  capacity: z.coerce.number().int().min(1).max(5000),
  hostDisplayName: z.string().trim().min(1).max(120).default(DEFAULT_HOST_NAME),
  publish: z.boolean().default(false),
  registrationQuestions: registrationQuestionsSchema.default([]),
  waitlistEnabled: z.boolean().default(false),
  promoCodes: eventPromosSchema.default([]),
  tiers: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(80),
        description: z.string().trim().max(160).optional().or(z.literal("")),
        price: z.union([z.string(), z.number()]),
        quantityAvailable: z.coerce.number().int().min(1).max(10_000),
      }).extend(ticketAvailabilitySchema.shape),
    )
    .min(1, "Add at least one ticket type.")
    .superRefine(validateTicketNames),
  vendors: z
    .array(
      z.object({
        displayName: z.string().trim().min(1).max(120),
        roleLabel: z.string().trim().max(80).optional().or(z.literal("")),
      }),
    )
    .default([]),
  itinerary: z.array(itineraryDraftSchema).default([]),
});

export async function uniqueSlug(title: string) {
  const base = slugifyTitle(title);
  let slug = base;
  let n = 2;
  while (await prisma.experienceEvent.findFirst({ where: { OR: [{ slug }, { publicSlug: slug }] } })) {
    slug = `${base}-${n}`;
    n += 1;
  }
  return slug;
}

async function availablePublicSlug(value: string | undefined, eventId?: string) {
  if (!value) return value === "" ? null : undefined;
  if (["ticket", "calendar"].includes(value) || await prisma.experienceEvent.findFirst({
    where: { id: eventId ? { not: eventId } : undefined, OR: [{ slug: value }, { publicSlug: value }] },
    select: { id: true },
  })) throw new PublicError("That public event URL is already in use.", 409);
  return value;
}

export async function createOwnerEvent(raw: z.input<typeof ownerEventSchema>, desk: EventDesk = DEFAULT_EVENT_DESK) {
  const input = ownerEventSchema.parse({
    ...raw,
    hostDisplayName: raw?.hostDisplayName ?? EVENT_DESKS[desk].name,
    location: raw?.location ?? (EVENT_DESKS[desk].spa ? undefined : ""),
  });
  if (!EVENT_DESKS[desk].spa && input.itinerary.some((item) => item.serviceKey)) throw new PublicError("Spa services are available only in The Pampered Soul.");
  const startsAt = resolveEventStart(input.startsOn, input.startsAtLabel, input.timeZone);
  const venture = await eventVenture(desk);
  const slug = await uniqueSlug(desk === "jade" ? `jade-${input.title}` : input.title);
  const tiers = input.tiers.map((tier, index) => ({
    key: slugifyTitle(tier.label) || `tier-${index + 1}`,
    label: tier.label,
    description: tier.description?.trim() || "",
    priceCents: dollarToCents(tier.price),
    quantityAvailable: tier.quantityAvailable,
    sortOrder: index,
    isActive: true,
    ...ticketAvailability(tier),
  }));
  const ticketPriceCents = tiers[0]?.priceCents ?? 0;
  const usedKeys = new Set<string>();
  const uniqueBusinessKey = (name: string) => {
    const base = businessKeyFromName(name);
    let key = base;
    let n = 2;
    while (usedKeys.has(key)) {
      key = `${base}_${n}`;
      n += 1;
    }
    usedKeys.add(key);
    return key;
  };
  const hostVendors = [
    { displayName: input.hostDisplayName, roleLabel: "Host" },
    ...input.vendors.filter((vendor) => vendor.displayName.trim() !== input.hostDisplayName),
  ];

  return prisma.experienceEvent.create({
    data: {
      ventureId: venture.id,
      slug,
      publicSlug: input.publicSlug === slug ? null : await availablePublicSlug(input.publicSlug),
      title: input.title,
      summary: input.summary,
      location: input.location,
      startsOn: input.startsOn,
      ...eventEnd(startsAt, input.startsOn, input.endsOn, input.endTime, input.timeZone),
      startsAtLabel: input.startsAtLabel,
      startsAt,
      timeZone: input.timeZone,
      capacity: input.capacity,
      ticketPriceCents,
      status: input.publish ? "open" : "draft",
      disclosureText: disclosureFor(input.hostDisplayName),
      hostDisplayName: input.hostDisplayName,
      coverTone: "ink",
      registrationQuestions: JSON.stringify(input.registrationQuestions),
      waitlistEnabled: input.waitlistEnabled,
      promoCodes: JSON.stringify(input.promoCodes),
      coverImageUrl: input.coverImageUrl || null,
      eventVisibility: input.eventVisibility,
      confirmationMessage: input.confirmationMessage || null,
      pageTheme: input.pageTheme || null,
      vendors: {
        create: hostVendors.map((vendor, index) => ({
          businessKey: uniqueBusinessKey(vendor.displayName),
          displayName: vendor.displayName,
          roleLabel: vendor.roleLabel?.trim() || (index === 0 ? "Host" : "Vendor"),
          sortOrder: index,
        })),
      },
      tiers: { create: tiers },
      itineraryItems: {
        create: input.itinerary.map((item, index) => ({
          ...resolveItineraryDraft(item),
          sortOrder: index,
        })),
      },
    },
  });
}

export async function cloneOwnerEvent(slug: string, desk?: EventDesk) {
  const venture = await eventVenture(desk);
  const source = await prisma.experienceEvent.findUnique({
    where: { slug, ventureId: venture.id },
    select: {
      title: true,
      summary: true,
      location: true,
      startsOn: true,
      endsOn: true,
      endsAt: true,
      endsAtLabel: true,
      startsAtLabel: true,
      startsAt: true,
      timeZone: true,
      capacity: true,
      ticketPriceCents: true,
      disclosureText: true,
      hostDisplayName: true,
      coverTone: true,
      registrationQuestions: true,
      waitlistEnabled: true,
      promoCodes: true,
      coverImageUrl: true,
      eventVisibility: true,
      confirmationMessage: true,
      pageTheme: true,
      vendors: { select: { businessKey: true, displayName: true, roleLabel: true, sortOrder: true } },
      tiers: {
        select: { key: true, label: true, description: true, priceCents: true, quantityAvailable: true, sortOrder: true, isActive: true, salesStart: true, salesEnd: true, requiresApproval: true, unlockCode: true },
      },
      itineraryItems: {
        select: {
          startsAtLabel: true, title: true, detail: true, placeLabel: true, emoji: true, serviceKey: true,
          durationMinutes: true, menuPriceCents: true, category: true, sortOrder: true,
        },
      },
    },
  });
  if (!source) throw new PublicError("That event could not be found. Refresh the event list and try again.", 404);

  const { title, vendors, tiers, itineraryItems, ...details } = source;
  const copyTitle = `${title.slice(0, 153).trimEnd()} (copy)`;
  // Use the source slug so even a long title has a recognizable copy URL.
  const slugTitle = `${slug.slice(0, 55).replace(/-+$/, "")}-copy`;
  for (let attempt = 0; ; attempt += 1) {
    const copySlug = await uniqueSlug(slugTitle);
    try {
      return await prisma.experienceEvent.create({
        data: {
          ...details,
          ventureId: venture.id,
          title: copyTitle,
          slug: copySlug,
          status: "draft",
          vendors: { create: vendors },
          tiers: { create: tiers },
          itineraryItems: { create: itineraryItems },
        },
        select: { slug: true },
      });
    } catch (error) {
      if (
        attempt >= 2 || !(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002"
        || !Array.isArray(error.meta?.target) || !error.meta.target.includes("slug")
      ) throw error;
    }
  }
}

export async function publishEvent(slug: string, desk?: EventDesk) {
  const event = await prisma.experienceEvent.findUnique({
    where: { slug, ventureId: (await eventVenture(desk)).id },
    include: { tiers: true },
  });
  if (!event) throw new PublicError("That event could not be found. Refresh the event list and try again.", 404);
  if (event.tiers.length === 0) throw new PublicError("Add a ticket type before publishing.");
  if (event.status === "cancelled") throw new PublicError("Cancelled events cannot be published.");
  return prisma.experienceEvent.update({
    where: { id: event.id },
    data: { status: "open" },
  });
}

export async function unpublishEvent(slug: string, desk?: EventDesk) {
  const event = await prisma.experienceEvent.findUnique({ where: { slug, ventureId: (await eventVenture(desk)).id } });
  if (!event) throw new PublicError("That event could not be found. Refresh the event list and try again.", 404);
  if (event.status !== "open" && event.status !== "full") {
    throw new PublicError("Only a published event can be unpublished.");
  }
  return prisma.experienceEvent.update({
    where: { id: event.id },
    data: { status: "draft" },
  });
}

export async function cancelEvent(slug: string, desk?: EventDesk) {
  const event = await prisma.experienceEvent.findUnique({ where: { slug, ventureId: (await eventVenture(desk)).id } });
  if (!event) throw new PublicError("That event could not be found. Refresh the event list and try again.", 404);
  if (event.status === "cancelled") return event;
  return prisma.$transaction(async (tx) => {
    const cancelled = await tx.experienceEvent.update({
      where: { id: event.id }, data: { status: "cancelled", calendarRevision: { increment: 1 } },
    });
    if (["open", "full"].includes(event.status) && supportsTicketEmail(emailConfig(desk)?.provider)) {
      const guests = await tx.eventRegistration.findMany({ where: { eventId: event.id, status: "confirmed" }, select: { id: true } });
      await tx.outboundMessage.createMany({ data: guests.map(({ id }) => ({
        registrationId: id, kind: "event_update", dedupeKey: `event-update:${id}:${cancelled.calendarRevision}`,
      })) });
    }
    return cancelled;
  });
}

export const updateOwnerEventSchema = z.object({
  title: z.string().trim().min(1, "Event title is required.").max(160),
  summary: z.string().trim().min(1, "Tell guests what this is.").max(800),
  location: z.string().trim().min(1, "Location is required.").max(200),
  startsOn: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a YYYY-MM-DD date."),
  startsAtLabel: z.string().trim().min(1, "Time is required.").max(80),
  timeZone: z.string().trim().max(80).optional(),
  ...endFields,
  ...guestPageFields,
  capacity: z.coerce.number().int().min(1).max(5000),
  hostDisplayName: z.string().trim().min(1).max(120),
  registrationQuestions: registrationQuestionsSchema.optional(),
  waitlistEnabled: z.boolean().optional(),
  promoCodes: eventPromosSchema.optional(),
  tiers: z
    .array(
      z.object({
        id: z.string().optional(),
        label: z.string().trim().min(1).max(80),
        description: z.string().trim().max(160).optional().or(z.literal("")),
        price: z.union([z.string(), z.number()]),
        quantityAvailable: z.coerce.number().int().min(1).max(10_000),
      }).extend(ticketAvailabilitySchema.shape),
    )
    .min(1, "Add at least one ticket type.")
    .superRefine(validateTicketNames),
});

export async function updateOwnerEvent(slug: string, raw: z.input<typeof updateOwnerEventSchema>, desk?: EventDesk) {
  const input = updateOwnerEventSchema.parse(raw);
  const event = await prisma.experienceEvent.findUnique({
    where: { slug, ventureId: (await eventVenture(desk)).id },
    include: {
      tiers: true,
      registrations: { select: { tierId: true, ticketQuantity: true, ticketMix: true, status: true } },
    },
  });
  if (!event) throw new PublicError("That event could not be found. Refresh the event list and try again.", 404);
  if (event.status === "cancelled") throw new PublicError("Cancelled events cannot be edited.");
  const publicSlug = input.publicSlug === event.slug ? null : await availablePublicSlug(input.publicSlug, event.id);
  const timeZone = input.timeZone ?? event.timeZone ?? EVENT_TIME_ZONE;
  const startsAt = resolveEventStart(input.startsOn, input.startsAtLabel, timeZone);
  const end = eventEnd(
    startsAt, input.startsOn, input.endsOn ?? (event.endsAtLabel ? event.endsOn ?? undefined : undefined),
    input.endTime ?? eventTimeInput(event.endsAtLabel), timeZone,
  );
  const calendarChanged = event.title !== input.title || event.location !== input.location ||
    event.startsAt?.getTime() !== startsAt.getTime() || event.endsAt?.getTime() !== end.endsAt?.getTime();

  const soldByTier = soldTicketsByTier(event.registrations.filter(({ status }) => reservedStatuses.includes(status)));

  const incomingIds = new Set(input.tiers.map((tier) => tier.id).filter(Boolean));
  if (input.tiers.some(({ id }) => id && !event.tiers.some((tier) => tier.id === id)) ||
      incomingIds.size !== input.tiers.filter(({ id }) => id).length) throw new PublicError("Choose ticket types from this event.");
  for (const existing of event.tiers) {
    const sold = soldByTier.get(existing.id) ?? 0;
    if (!incomingIds.has(existing.id) && sold > 0) {
      throw new PublicError(`Cannot remove “${existing.label}” — ${sold} ticket(s) already sold.`);
    }
    if (!incomingIds.has(existing.id) && event.registrations.some((row) =>
      ["pending", "waitlisted", "declining"].includes(row.status) && storedTicketLines(row).some(({ tierId }) => tierId === existing.id),
    )) throw new PublicError(`Resolve pending requests for “${existing.label}” before removing it.`);
  }
  const occupied = event.registrations.filter((row) => reservedStatuses.includes(row.status))
    .reduce((count, row) => count + row.ticketQuantity, 0);
  if (input.capacity < occupied) throw new PublicError(`Event capacity must be at least ${occupied}.`);

  const usedKeys = new Set(
    event.tiers.filter((tier) => incomingIds.has(tier.id)).map((tier) => tier.key),
  );
  const uniqueTierKey = (label: string) => {
    const base = slugifyTitle(label) || "tier";
    let key = base;
    let n = 2;
    while (usedKeys.has(key)) {
      key = `${base}-${n}`;
      n += 1;
    }
    usedKeys.add(key);
    return key;
  };

  const tiersPayload = input.tiers.map((tier, index) => {
    const previous = event.tiers.find(({ id }) => id === tier.id);
    const priceCents = dollarToCents(tier.price);
    const sold = tier.id ? soldByTier.get(tier.id) ?? 0 : 0;
    if (tier.quantityAvailable < sold) {
      throw new PublicError(
        `“${tier.label}” quantity must be at least ${sold} (already sold).`,
      );
    }
    return {
      id: tier.id,
      key: tier.id
        ? event.tiers.find((row) => row.id === tier.id)?.key ?? uniqueTierKey(tier.label)
        : uniqueTierKey(tier.label),
      label: tier.label,
      description: tier.description?.trim() || "",
      priceCents,
      quantityAvailable: tier.quantityAvailable,
      sortOrder: index,
      isActive: true,
      ...ticketAvailability({
        salesStart: tier.salesStart ?? previous?.salesStart ?? undefined,
        salesEnd: tier.salesEnd ?? previous?.salesEnd ?? undefined,
        requiresApproval: tier.requiresApproval ?? previous?.requiresApproval,
        unlockCode: tier.unlockCode ?? previous?.unlockCode ?? undefined,
      }),
    };
  });

  const removeIds = event.tiers
    .filter((tier) => !incomingIds.has(tier.id))
    .map((tier) => tier.id);

  await prisma.$transaction(async (tx) => {
    const updated = await tx.experienceEvent.update({
      where: { id: event.id },
      data: {
        title: input.title,
        summary: input.summary,
        location: input.location,
        startsOn: input.startsOn,
        ...end,
        startsAtLabel: input.startsAtLabel,
        startsAt,
        timeZone,
        capacity: input.capacity,
        status: ["open", "full"].includes(event.status) ? (occupied >= input.capacity ? "full" : "open") : undefined,
        hostDisplayName: input.hostDisplayName,
        registrationQuestions: input.registrationQuestions ? JSON.stringify(input.registrationQuestions) : undefined,
        waitlistEnabled: input.waitlistEnabled,
        promoCodes: input.promoCodes ? JSON.stringify(input.promoCodes) : undefined,
        coverImageUrl: input.coverImageUrl === undefined ? undefined : input.coverImageUrl || null,
        eventVisibility: input.eventVisibility,
        confirmationMessage: input.confirmationMessage === undefined ? undefined : input.confirmationMessage || null,
        pageTheme: input.pageTheme === undefined ? undefined : input.pageTheme || null,
        publicSlug,
        calendarRevision: calendarChanged ? { increment: 1 } : undefined,
        ticketPriceCents: tiersPayload[0]?.priceCents ?? event.ticketPriceCents,
      },
    });

    if (calendarChanged && ["open", "full"].includes(updated.status) && supportsTicketEmail(emailConfig(desk)?.provider)) {
      const recipients = await tx.eventRegistration.findMany({
        where: { eventId: event.id, status: "confirmed" }, select: { id: true },
      });
      await tx.outboundMessage.createMany({ data: recipients.map(({ id }) => ({
        registrationId: id, kind: "event_update", dedupeKey: `event-update:${id}:${updated.calendarRevision}`,
      })) });
    }

    if (event.startsAt?.getTime() !== startsAt.getTime()) {
      await tx.outboundMessage.updateMany({
        where: { registration: { eventId: event.id }, status: "queued", attempts: 0 },
        data: { nextAttemptAt: new Date() },
      });
    }

    if (removeIds.length > 0) {
      await tx.ticketTier.deleteMany({ where: { id: { in: removeIds }, eventId: event.id } });
    }

    for (const tier of tiersPayload) {
      if (tier.id) {
        await tx.ticketTier.update({
          where: { id: tier.id },
          data: {
            label: tier.label,
            description: tier.description,
            priceCents: tier.priceCents,
            quantityAvailable: tier.quantityAvailable,
            sortOrder: tier.sortOrder,
            isActive: true,
            salesStart: tier.salesStart,
            salesEnd: tier.salesEnd,
            requiresApproval: tier.requiresApproval,
            unlockCode: tier.unlockCode,
          },
        });
      } else {
        await tx.ticketTier.create({
          data: {
            eventId: event.id,
            key: tier.key,
            label: tier.label,
            description: tier.description,
            priceCents: tier.priceCents,
            quantityAvailable: tier.quantityAvailable,
            sortOrder: tier.sortOrder,
            isActive: true,
            salesStart: tier.salesStart,
            salesEnd: tier.salesEnd,
            requiresApproval: tier.requiresApproval,
            unlockCode: tier.unlockCode,
          },
        });
      }
    }
  });

  return prisma.experienceEvent.findUniqueOrThrow({ where: { id: event.id } });
}
