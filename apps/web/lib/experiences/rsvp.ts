/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { z } from "zod";

import { prisma } from "@/lib/db";
import { wallFirstName } from "@/lib/experiences/catalog";
import { cardPaymentSchema, chargeTicketPayment, paymentMode } from "@/lib/experiences/payments";
import { ensurePamperedEvents } from "@/lib/tenancy";
import { PublicError } from "@/lib/experiences/errors";
import { registrationDetailsSchema, reminderPhone, SMS_REMINDER_DISCLOSURE } from "@/lib/experiences/checkout-input";
import { emailConfig, smsConfig } from "@/lib/experiences/messaging-config";
import { sendTicketEmail, ticketEmail } from "@/lib/experiences/messaging-worker";

export const rsvpInputSchema = registrationDetailsSchema.safeExtend({
  /** Required when the ticket total is greater than $0. Omitted for free tickets. */
  payment: cardPaymentSchema.optional(),
});

export async function submitRsvp(slug: string, raw: z.input<typeof rsvpInputSchema>) {
  const input = rsvpInputSchema.parse(raw);
  const event = await prisma.experienceEvent.findUnique({
    where: { slug },
    include: {
      vendors: true,
      tiers: true,
      registrations: {
        where: { status: { not: "cancelled" } },
        select: { id: true, ticketQuantity: true, tierId: true },
      },
    },
  });
  if (!event) throw new PublicError("That event is not available. Check the link with the organizer.", 404);
  const config = emailConfig();
  const gmail = config?.provider === "gmail" ? config : null;
  const receipt = await purchaseTickets(event, input, { queueTicketEmail: Boolean(gmail), smsEnabled: Boolean(config && smsConfig()) });
  if (gmail) {
    try {
      await sendTicketEmail(receipt.confirmationCode, gmail);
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
    slug: string;
    title: string;
    capacity: number;
    status: string;
    disclosureText: string;
    vendors: { id: string; businessKey: string; displayName: string }[];
    tiers: {
      id: string;
      key: string;
      priceCents: number;
      quantityAvailable: number;
      isActive: boolean;
      label: string;
    }[];
    registrations: { id: string; ticketQuantity: number; tierId: string | null }[];
  },
  input: z.infer<typeof rsvpInputSchema>,
  messaging: { queueTicketEmail: boolean; smsEnabled: boolean },
) {
  if (event.status !== "open") throw new PublicError("Tickets are sold out or closed for this event.", 409);

  const tier = event.tiers.find((item) => item.key === input.tierKey && item.isActive);
  if (!tier) throw new PublicError("That ticket type is no longer available. Choose another ticket type.", 409);

  const ticketsSold = event.registrations.reduce((sum, reg) => sum + reg.ticketQuantity, 0);
  if (ticketsSold + input.ticketQuantity > event.capacity) {
    throw new PublicError("There aren’t enough tickets left for that quantity. Choose fewer tickets.", 409);
  }

  const soldInTier = event.registrations
    .filter((reg) => reg.tierId === tier.id)
    .reduce((sum, reg) => sum + reg.ticketQuantity, 0);
  if (soldInTier + input.ticketQuantity > tier.quantityAvailable) {
    throw new PublicError("There aren’t enough tickets left in that ticket type. Choose fewer tickets or another type.", 409);
  }

  const email = input.email.toLowerCase();
  const phone = input.phone.trim();
  const smsReminderPhone = input.smsReminder && messaging.smsEnabled ? reminderPhone(phone) : null;
  const amountDueCents = tier.priceCents * input.ticketQuantity;

  const guest = await prisma.guestProfile.upsert({
    where: { email },
    update: {
      fullName: input.fullName,
      phone,
      networkOptIn: input.networkOptIn,
    },
    create: {
      email,
      fullName: input.fullName,
      phone,
      networkOptIn: input.networkOptIn,
    },
  });

  const existing = await prisma.eventRegistration.findUnique({
    where: { eventId_guestId: { eventId: event.id, guestId: guest.id } },
  });
  if (existing && existing.status !== "cancelled") {
    throw new PublicError("You already have tickets for this event. Contact the organizer if you need help.", 409);
  }

  if (amountDueCents > 0 && !input.payment) {
    throw new PublicError("Payment is required for paid tickets. Enter your card details.");
  }

  const charge = await chargeTicketPayment({
    amountCents: amountDueCents,
    email,
    phone,
    fullName: input.fullName,
    description: `${event.title} · ${tier.label} × ${input.ticketQuantity}`,
    card: amountDueCents > 0 ? input.payment : null,
  });

  const registration = await saveRegistrationWithUniqueCode({
    existingId: existing?.id ?? null,
    eventId: event.id,
    guestId: guest.id,
    queueTicketEmail: messaging.queueTicketEmail,
    build: (confirmationCode) => ({
      status: "confirmed" as const,
      partySize: input.ticketQuantity,
      ticketQuantity: input.ticketQuantity,
      amountDueCents,
      amountPaidCents: charge.amountCents,
      confirmationCode,
      paymentRef: charge.paymentRef,
      paymentStatus: amountDueCents === 0 ? "comped" : "paid",
      paymentBrand: charge.last4 ? charge.brand : null,
      paymentLast4: charge.last4 || null,
      paidAt: charge.paidAt,
      tierId: tier.id,
      showOnGuestWall: input.showOnGuestWall,
      wallName: wallFirstName(input.fullName),
      guestNote: emptyToNull(input.guestNote),
      notes: emptyToNull(input.notes),
      checkedInAt: null,
      smsReminderPhone,
      smsReminderConsentAt: smsReminderPhone ? new Date() : null,
      smsReminderDisclosure: smsReminderPhone ? SMS_REMINDER_DISCLOSURE : null,
    }),
  });
  const confirmationCode = registration.confirmationCode!;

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

  if (ticketsSold + input.ticketQuantity >= event.capacity) {
    await prisma.experienceEvent.update({ where: { id: event.id }, data: { status: "full" } });
  }

  return {
    registrationId: registration.id,
    guestId: guest.id,
    eventSlug: event.slug,
    confirmationCode,
    amountPaidCents: charge.amountCents,
    ticketQuantity: input.ticketQuantity,
    tierLabel: tier.label,
    paymentRef: charge.paymentRef,
    paymentBrand: charge.last4 ? charge.brand : null,
    paymentLast4: charge.last4 || null,
    paymentMode: charge.mode || paymentMode(),
  };
}

export async function revokeVendorConsent(input: {
  guestEmail: string;
  businessKey: string;
  source?: string;
}) {
  const guest = await prisma.guestProfile.findUnique({
    where: { email: input.guestEmail.toLowerCase() },
  });
  if (!guest) throw new PublicError("No guest was found with that email address. Check the address and try again.", 404);

  const consents = await prisma.vendorConsent.findMany({
    where: {
      guestId: guest.id,
      vendor: { businessKey: input.businessKey },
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
    where: { guestId: guest.id, businessKey: input.businessKey, status: "active" },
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
  businessKey: string;
  guestId: string;
  fullName: string;
  email: string;
  phone: string;
  sourceEventId: string;
  sourceVendorId: string;
}) {
  const venture = await ensurePamperedEvents();

  return prisma.businessCrmContact.upsert({
    where: {
      ventureId_businessKey_guestId: {
        ventureId: venture.id,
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
      ventureId: venture.id,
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
async function nextConfirmationCode() {
  const year = new Date().getUTCFullYear();
  const total = await prisma.eventRegistration.count();

  for (let offset = 0; offset < 32; offset += 1) {
    const seq = String(total + 1 + offset).padStart(4, "0");
    const code = `PS-${year}-${seq}`;
    const taken = await prisma.eventRegistration.findUnique({ where: { confirmationCode: code } });
    if (!taken) return code;
  }

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const suffix = Math.floor(Math.random() * 1_000_000)
      .toString()
      .padStart(6, "0");
    const code = `PS-${year}-${suffix}`;
    const taken = await prisma.eventRegistration.findUnique({ where: { confirmationCode: code } });
    if (!taken) return code;
  }

  return `PS-${year}-${Date.now().toString(36).toUpperCase()}`;
}

async function saveRegistrationWithUniqueCode(input: {
  existingId: string | null;
  eventId: string;
  guestId: string;
  queueTicketEmail: boolean;
  build: (confirmationCode: string) => {
    status: "confirmed";
    partySize: number;
    ticketQuantity: number;
    amountDueCents: number;
    amountPaidCents: number;
    confirmationCode: string;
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
    const confirmationCode = await nextConfirmationCode();
    const data = {
      ...input.build(confirmationCode),
      messages: input.queueTicketEmail ? { create: ticketEmail(confirmationCode) } : undefined,
    };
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
