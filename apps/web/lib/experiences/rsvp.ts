/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { z } from "zod";
import { randomBytes } from "node:crypto";

import { prisma } from "@/lib/db";
import { wallFirstName } from "@/lib/experiences/catalog";
import { cardPaymentSchema, chargeTicketPayment, paymentMode } from "@/lib/experiences/payments";
import { eventDeskForVenture, eventStripeKey, eventVenture } from "@/lib/experiences/event-scope";
import { DEFAULT_EVENT_DESK, EVENT_DESKS, referralSource, type EventDesk } from "@/lib/experiences/event-desks";
import { PublicError } from "@/lib/experiences/errors";
import { registrationDetailsSchema, reminderPhone, SMS_REMINDER_DISCLOSURE } from "@/lib/experiences/checkout-input";
import { emailConfig, smsConfig } from "@/lib/experiences/messaging-config";
import { registrationNotice, sendTicketEmail, ticketEmail } from "@/lib/experiences/messaging-worker";
import { readRegistrationQuestions } from "@/lib/experiences/registration-questions";
import { EVENT_TIME_ZONE } from "@/lib/experiences/event-time";
import { reservedStatuses, saleStatus } from "@/lib/experiences/ticket-availability";
import { ticketTotal } from "@/lib/experiences/event-promo";

export const rsvpInputSchema = registrationDetailsSchema.safeExtend({
  /** Required when the ticket total is greater than $0. Omitted for free tickets. */
  payment: cardPaymentSchema.optional(),
  expectedTotalCents: z.number().int().nonnegative().optional(),
});

export async function submitRsvp(slug: string, raw: z.input<typeof rsvpInputSchema>) {
  const input = rsvpInputSchema.parse(raw);
  const event = await prisma.experienceEvent.findUnique({
    where: { slug },
    include: {
      vendors: true,
      tiers: true,
      venture: { select: { key: true } },
      registrations: {
        where: { status: { in: reservedStatuses } },
        select: { id: true, ticketQuantity: true, tierId: true },
      },
    },
  });
  if (!event) throw new PublicError("That event is not available. Check the link with the organizer.", 404);
  const desk = eventDeskForVenture(event.venture.key);
  const config = emailConfig(desk);
  const gmail = config?.provider === "gmail" ? config : null;
  const receipt = await purchaseTickets(event, input, desk, { queueTicketEmail: Boolean(gmail), smsEnabled: Boolean(config && smsConfig(desk)) });
  if (gmail && receipt.confirmationCode) {
    try {
      await sendTicketEmail(receipt.confirmationCode, gmail, desk);
    } catch {
      // The saved ticket and queued message are still available if dispatch could not start.
      console.warn("Ticket email dispatch could not finish. Check the outbound message queue.");
    }
  }
  return receipt;
}

async function purchaseTickets(
  event: {
    id: string;
    ventureId: string;
    slug: string;
    title: string;
    capacity: number;
    status: string;
    disclosureText: string;
    registrationQuestions: string | null;
    timeZone: string | null;
    waitlistEnabled: boolean;
    promoCodes: string | null;
    vendors: { id: string; businessKey: string; displayName: string }[];
    tiers: {
      id: string;
      key: string;
      priceCents: number;
      quantityAvailable: number;
      isActive: boolean;
      label: string;
      salesStart: string | null;
      salesEnd: string | null;
      requiresApproval: boolean;
      unlockCode: string | null;
    }[];
    registrations: { id: string; ticketQuantity: number; tierId: string | null }[];
  },
  input: z.infer<typeof rsvpInputSchema>,
  desk: EventDesk,
  messaging: { queueTicketEmail: boolean; smsEnabled: boolean },
) {
  if (!["open", "full"].includes(event.status)) throw new PublicError("Tickets are sold out or closed for this event.", 409);
  const answers = readRegistrationQuestions(event.registrationQuestions).flatMap(({ id, label, required, options }) => {
    const answer = input.answers[id];
    if (!answer && required) throw new PublicError(`Please answer “${label}”.`);
    if (answer && options.length && !options.includes(answer)) throw new PublicError(`Choose an option for “${label}”.`);
    return answer ? [{ id, label, answer }] : [];
  });

  const tier = event.tiers.find((item) => item.key === input.tierKey && item.isActive);
  if (!tier || (tier.unlockCode && tier.unlockCode !== input.unlockCode)) throw new PublicError("That ticket type is no longer available. Choose another ticket type.", 409);
  const amountDueCents = ticketTotal(tier.priceCents * input.ticketQuantity, event.promoCodes, input.promoCode);
  if (input.expectedTotalCents !== undefined && input.expectedTotalCents !== amountDueCents) {
    throw new PublicError("The ticket price changed. Review your total before trying again.", 409);
  }
  const saleClosed = saleStatus(tier, event.timeZone ?? EVENT_TIME_ZONE);
  if (saleClosed) throw new PublicError(`${saleClosed} for this ticket type.`, 409);

  const ticketsSold = event.registrations.reduce((sum, reg) => sum + reg.ticketQuantity, 0);
  const soldInTier = event.registrations
    .filter((reg) => reg.tierId === tier.id)
    .reduce((sum, reg) => sum + reg.ticketQuantity, 0);
  const soldOut = ticketsSold + input.ticketQuantity > event.capacity || soldInTier + input.ticketQuantity > tier.quantityAvailable;
  if (input.ticketQuantity > Math.min(event.capacity, tier.quantityAvailable)) {
    throw new PublicError("Choose fewer tickets for this ticket type.", 409);
  }
  if (soldOut && !event.waitlistEnabled) {
    throw new PublicError("There aren’t enough tickets left for that quantity. Choose fewer tickets.", 409);
  }
  const status = soldOut ? "waitlisted" : tier.requiresApproval ? "pending" : "confirmed";

  const email = input.email.toLowerCase();
  const phone = input.phone.trim();
  const smsReminderPhone = input.smsReminder && messaging.smsEnabled ? reminderPhone(phone) : null;

  const guest = await prisma.guestProfile.upsert({
    where: { eventDesk_email: { eventDesk: desk, email } },
    update: {
      fullName: input.fullName,
      phone,
      networkOptIn: input.networkOptIn,
    },
    create: {
      email,
      eventDesk: desk,
      fullName: input.fullName,
      phone,
      networkOptIn: input.networkOptIn,
    },
  });

  const existing = await prisma.eventRegistration.findUnique({
    where: { eventId_guestId: { eventId: event.id, guestId: guest.id } },
  });
  if (existing && !["cancelled", "declined"].includes(existing.status)) {
    throw new PublicError("You already have tickets for this event. Contact the organizer if you need help.", 409);
  }
  if (existing && existing.amountPaidCents > existing.refundedCents) {
    throw new PublicError("Contact the organizer about your previous ticket payment before booking again.", 409);
  }

  if (amountDueCents > 0 && !input.payment) {
    throw new PublicError("Payment is required for paid tickets. Enter your card details.");
  }

  const charge = status === "confirmed" || amountDueCents > 0 ? await chargeTicketPayment({
    amountCents: amountDueCents,
    email,
    phone,
    fullName: input.fullName,
    description: `${event.title} · ${tier.label} × ${input.ticketQuantity}`,
    card: amountDueCents > 0 ? input.payment : null,
    authorizeOnly: status !== "confirmed",
    stripeKey: eventStripeKey(desk),
  }) : null;

  const registration = await saveRegistrationWithUniqueCode({
    existingId: existing?.id ?? null,
    eventId: event.id,
    desk,
    guestId: guest.id,
    queueTicketEmail: messaging.queueTicketEmail,
    build: (confirmationCode) => ({
      status,
      partySize: input.ticketQuantity,
      ticketQuantity: input.ticketQuantity,
      amountDueCents,
      amountPaidCents: status === "confirmed" ? charge?.amountCents ?? 0 : 0,
      refundedCents: 0,
      confirmationCode: status === "confirmed" ? confirmationCode : null,
      manageToken: randomBytes(24).toString("base64url"),
      paymentRef: charge?.paymentRef ?? null,
      paymentStatus: status !== "confirmed" ? (charge ? "authorized" : "unpaid") : amountDueCents === 0 ? "comped" : "paid",
      paymentBrand: charge?.last4 ? charge.brand : null,
      paymentLast4: charge?.last4 || null,
      paidAt: status === "confirmed" ? charge?.paidAt ?? null : null,
      tierId: tier.id,
      showOnGuestWall: input.showOnGuestWall,
      wallName: wallFirstName(input.fullName),
      guestNote: emptyToNull(input.guestNote),
      notes: emptyToNull(input.notes),
      checkedInAt: null,
      registrationAnswers: JSON.stringify(answers),
      promoCode: input.promoCode || null,
      referralSource: referralSource(input.referralSource),
      feedbackRating: null,
      feedbackText: null,
      smsReminderPhone,
      smsReminderConsentAt: smsReminderPhone ? new Date() : null,
      smsReminderDisclosure: smsReminderPhone ? SMS_REMINDER_DISCLOSURE : null,
    }),
  });
  const confirmationCode = registration.confirmationCode;

  for (const vendor of event.vendors) {
    const granted = Boolean(input.vendorOptIns[vendor.businessKey]);
    await prisma.vendorConsent.upsert({
      where: { registrationId_vendorId: { registrationId: registration.id, vendorId: vendor.id } },
      update: {
        granted,
        revokedAt: granted ? null : new Date(),
        source: "rsvp",
        guestId: guest.id,
        channelScope: "email",
      },
      create: {
        registrationId: registration.id,
        vendorId: vendor.id,
        guestId: guest.id,
        granted,
        channelScope: "email",
        source: "rsvp",
      },
    });

    await prisma.consentAudit.create({
      data: {
        guestId: guest.id,
        businessKey: vendor.businessKey,
        action: granted ? "grant_marketing" : "decline_marketing",
        channelScope: "email",
        source: "rsvp",
        disclosure: event.disclosureText.replace(" (email and SMS)", " (email)"),
      },
    });

    if (granted) {
      await upsertCrmContact({
        ventureId: event.ventureId,
        businessKey: vendor.businessKey,
        guestId: guest.id,
        fullName: input.fullName,
        email,
        phone,
        sourceEventId: event.id,
        sourceVendorId: vendor.id,
      });
    }
  }

  if (status === "confirmed" && ticketsSold + input.ticketQuantity >= event.capacity) {
    await prisma.experienceEvent.update({ where: { id: event.id }, data: { status: "full" } });
  }

  return {
    registrationId: registration.id,
    guestId: guest.id,
    eventSlug: event.slug,
    status,
    confirmationCode,
    managePath: `/e/ticket/${registration.manageToken}`,
    amountPaidCents: status === "confirmed" ? charge?.amountCents ?? 0 : 0,
    ticketQuantity: input.ticketQuantity,
    tierLabel: tier.label,
    paymentRef: charge?.paymentRef ?? null,
    paymentBrand: charge?.last4 ? charge.brand : null,
    paymentLast4: charge?.last4 || null,
    paymentMode: charge?.mode ?? paymentMode(eventStripeKey(desk)),
  };
}

export async function revokeVendorConsent(input: {
  guestEmail: string;
  businessKey: string;
  source?: string;
}, desk: EventDesk = DEFAULT_EVENT_DESK) {
  const venture = await eventVenture(desk);
  const guest = await prisma.guestProfile.findUnique({
    where: { eventDesk_email: { eventDesk: desk, email: input.guestEmail.toLowerCase() } },
  });
  if (!guest) throw new PublicError("No guest was found with that email address. Check the address and try again.", 404);

  const consents = await prisma.vendorConsent.findMany({
    where: {
      guestId: guest.id,
      vendor: { businessKey: input.businessKey, event: { ventureId: venture.id } },
      granted: true,
      revokedAt: null,
    },
    include: { vendor: true },
  });

  for (const consent of consents) {
    await prisma.vendorConsent.update({
      where: { id: consent.id },
      data: { granted: false, revokedAt: new Date() },
    });
  }

  const contacts = await prisma.businessCrmContact.findMany({
    where: { ventureId: venture.id, guestId: guest.id, businessKey: input.businessKey, status: "active" },
  });
  for (const contact of contacts) {
    await prisma.businessCrmContact.update({
      where: { id: contact.id },
      data: {
        status: "revoked",
        email: null,
        phone: null,
        followUpStatus: "none",
        lastInteraction: "Marketing consent revoked by guest",
      },
    });
  }

  await prisma.consentAudit.create({
    data: {
      guestId: guest.id,
      businessKey: input.businessKey,
      action: "revoke_marketing",
      channelScope: "marketing",
      source: input.source ?? "preference_center",
    },
  });

  return { revokedConsents: consents.length, archivedContacts: contacts.length };
}

async function upsertCrmContact(input: {
  ventureId: string;
  businessKey: string;
  guestId: string;
  fullName: string;
  email: string;
  phone: string;
  sourceEventId: string;
  sourceVendorId: string;
}) {
  return prisma.businessCrmContact.upsert({
    where: {
      ventureId_businessKey_guestId: {
        ventureId: input.ventureId,
        businessKey: input.businessKey,
        guestId: input.guestId,
      },
    },
    update: {
      fullName: input.fullName,
      email: input.email,
      phone: input.phone,
      status: "active",
      sourceEventId: input.sourceEventId,
      sourceVendorId: input.sourceVendorId,
      lastInteraction: "Granted marketing consent at ticket purchase",
    },
    create: {
      ventureId: input.ventureId,
      businessKey: input.businessKey,
      guestId: input.guestId,
      fullName: input.fullName,
      email: input.email,
      phone: input.phone,
      status: "active",
      followUpStatus: "queued",
      sourceEventId: input.sourceEventId,
      sourceVendorId: input.sourceVendorId,
      lastInteraction: "Granted marketing consent at ticket purchase",
    },
  });
}

/** Globally unique. confirmationCode is unique across all events, not per event. */
export async function nextConfirmationCode(client: Pick<typeof prisma, "eventRegistration"> = prisma, desk: EventDesk = DEFAULT_EVENT_DESK) {
  const year = new Date().getUTCFullYear();
  const prefix = `${EVENT_DESKS[desk].code}-${year}`;
  const total = await client.eventRegistration.count({ where: { confirmationCode: { startsWith: prefix } } });

  for (let offset = 0; offset < 32; offset += 1) {
    const seq = String(total + 1 + offset).padStart(4, "0");
    const code = `${prefix}-${seq}`;
    const taken = await client.eventRegistration.findUnique({ where: { confirmationCode: code } });
    if (!taken) return code;
  }

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const suffix = Math.floor(Math.random() * 1_000_000)
      .toString()
      .padStart(6, "0");
    const code = `${prefix}-${suffix}`;
    const taken = await client.eventRegistration.findUnique({ where: { confirmationCode: code } });
    if (!taken) return code;
  }

  return `${prefix}-${Date.now().toString(36).toUpperCase()}`;
}

async function saveRegistrationWithUniqueCode(input: {
  existingId: string | null;
  eventId: string;
  desk: EventDesk;
  guestId: string;
  queueTicketEmail: boolean;
  build: (confirmationCode: string) => {
    status: "confirmed" | "pending" | "waitlisted";
    partySize: number;
    ticketQuantity: number;
    amountDueCents: number;
    amountPaidCents: number;
    confirmationCode: string | null;
    manageToken: string;
    paymentRef: string | null;
    paymentStatus: string;
    paymentBrand: string | null;
    paymentLast4: string | null;
    paidAt: Date | null;
    tierId: string;
    showOnGuestWall: boolean;
    wallName: string;
    guestNote: string | null;
    notes: string | null;
    checkedInAt: null;
  };
}) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const confirmationCode = await nextConfirmationCode(prisma, input.desk);
    const registration = input.build(confirmationCode);
    const message = registration.status === "confirmed" ? ticketEmail(confirmationCode)
      : registrationNotice(registration.manageToken, registration.status);
    const data = { ...registration, messages: input.queueTicketEmail ? { create: message } : undefined };
    try {
      if (input.existingId) {
        return await prisma.eventRegistration.update({
          where: { id: input.existingId },
          data,
        });
      }
      return await prisma.eventRegistration.create({
        data: {
          eventId: input.eventId,
          guestId: input.guestId,
          ...data,
        },
      });
    } catch (error) {
      lastError = error;
      const code =
        error && typeof error === "object" && "code" in error
          ? String((error as { code?: string }).code)
          : "";
      if (code !== "P2002") throw error;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("Could not assign a unique confirmation code.");
}

function emptyToNull(value: string | undefined) {
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}
