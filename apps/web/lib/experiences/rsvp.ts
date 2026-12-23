/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { z } from "zod";
import { randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";

import { prisma } from "@/lib/db";
import { wallFirstName } from "@/lib/experiences/catalog";
import { cardPaymentSchema, chargeTicketPayment, paymentMode, type ChargeResult } from "@/lib/experiences/payments";
import { eventDeskForVenture, eventStripeKey, eventVenture } from "@/lib/experiences/event-scope";
import { DEFAULT_EVENT_DESK, EVENT_DESKS, referralSource, type EventDesk } from "@/lib/experiences/event-desks";
import { PublicError } from "@/lib/experiences/errors";
import { registrationDetailsSchema, reminderPhone, SMS_REMINDER_DISCLOSURE } from "@/lib/experiences/checkout-input";
import { emailConfig, smsConfig, supportsTicketEmail } from "@/lib/experiences/messaging-config";
import { registrationNotice, sendTicketEmail, ticketEmail } from "@/lib/experiences/messaging-worker";
import { readRegistrationQuestions } from "@/lib/experiences/registration-questions";
import { EVENT_TIME_ZONE } from "@/lib/experiences/event-time";
import { reservedStatuses, saleStatus } from "@/lib/experiences/ticket-availability";
import { ticketTotal } from "@/lib/experiences/event-promo";
import { soldTicketsByTier, ticketLabels, ticketOrder } from "@/lib/experiences/ticket-mix";

export const rsvpInputSchema = registrationDetailsSchema.safeExtend({
  /** Required when the ticket total is greater than $0. Omitted for free tickets. */
  payment: cardPaymentSchema.optional(),
  paymentRequestId: z.string().uuid().optional(),
  expectedTotalCents: z.number().int().nonnegative().optional(),
});

export async function submitRsvp(slug: string, raw: z.input<typeof rsvpInputSchema>, customerAuthId?: string) {
  const input = rsvpInputSchema.parse(raw);
  const prepared = await prisma.$transaction(async (tx) => {
    // Reserve capacity and persist a recoverable payment request before contacting Stripe.
    await tx.$queryRaw`SELECT "id" FROM "ExperienceEvent" WHERE "slug" = ${slug} FOR UPDATE`;
    const event = await tx.experienceEvent.findUnique({
      where: { slug },
      include: {
        vendors: true,
        tiers: true,
        venture: { select: { key: true } },
        registrations: {
          where: { status: { in: reservedStatuses } },
          select: { id: true, guestId: true, ticketQuantity: true, tierId: true, ticketMix: true },
        },
      },
    });
    if (!event) throw new PublicError("That event is not available. Check the link with the organizer.", 404);
    const desk = eventDeskForVenture(event.venture.key);
    const config = emailConfig(desk);
    const purchase = await purchaseTickets(tx, event, input, desk, {
      queueTicketEmail: supportsTicketEmail(config?.provider), smsEnabled: Boolean(config && smsConfig(desk)),
    }, customerAuthId);
    return { desk, config, eventTitle: event.title, ...purchase };
  }, { timeout: 30_000 });

  let charge;
  try {
    const stripeKey = eventStripeKey(prepared.desk);
    charge = await chargeTicketPayment({
      amountCents: prepared.amountDueCents,
      email: prepared.email,
      phone: prepared.phone,
      fullName: prepared.fullName,
      description: `${prepared.eventTitle} · ${prepared.ticketQuantity} tickets`,
      card: prepared.amountDueCents > 0 ? prepared.payment : null,
      authorizeOnly: prepared.targetStatus !== "confirmed",
      stripeKey,
      idempotencyKey: prepared.paymentRequestId ? `event-registration-${prepared.paymentRequestId}` : undefined,
      securePaymentMethodOnly: Boolean(stripeKey),
    });
  } catch (error) {
    // A public payment error is definitive (for example, a decline). Unknown transport
    // failures stay "processing" so a retry reconciles with the same idempotency key.
    if (error instanceof PublicError) {
      await prisma.eventRegistration.updateMany({
        where: { id: prepared.registrationId, paymentStatus: "processing" },
        data: { status: "cancelled", paymentStatus: "failed" },
      });
    }
    throw error;
  }

  const receipt = await finalizeRsvp(prepared, charge);
  if (prepared.config?.provider === "gmail" && receipt.confirmationCode) {
    try {
      await sendTicketEmail(receipt.confirmationCode, prepared.config, prepared.desk);
    } catch {
      // The saved ticket and queued message are still available if dispatch could not start.
      console.warn("Ticket email dispatch could not finish. Check the outbound message queue.");
    }
  }
  return receipt;
}

async function purchaseTickets(
  tx: Prisma.TransactionClient,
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
    registrations: { id: string; guestId: string; ticketQuantity: number; tierId: string | null; ticketMix: string | null }[];
  },
  input: z.infer<typeof rsvpInputSchema>,
  desk: EventDesk,
  messaging: { queueTicketEmail: boolean; smsEnabled: boolean },
  customerAuthId?: string,
) {
  if (!["open", "full"].includes(event.status)) throw new PublicError("Tickets are sold out or closed for this event.", 409);
  const answers = readRegistrationQuestions(event.registrationQuestions).flatMap(({ id, label, required, options }) => {
    const answer = input.answers[id];
    if (!answer && required) throw new PublicError(`Please answer “${label}”.`);
    if (answer && options.length && !options.includes(answer)) throw new PublicError(`Choose an option for “${label}”.`);
    return answer ? [{ id, label, answer }] : [];
  });

  const order = ticketOrder(event.tiers, input.tierKey, input.ticketQuantity, input.additionalTickets, input.unlockCode);
  const tier = order.lines[0].tier;
  const mix = order.lines.length > 1 ? JSON.stringify(order.lines.map(({ tier, quantity }) => ({
    tierId: tier.id, label: tier.label, quantity, unitCents: tier.priceCents,
  }))) : null;
  const amountDueCents = ticketTotal(order.subtotalCents, event.promoCodes, input.promoCode);
  if (input.expectedTotalCents !== undefined && input.expectedTotalCents !== amountDueCents) {
    throw new PublicError("The ticket price changed. Review your total before trying again.", 409);
  }
  for (const { tier } of order.lines) {
    const saleClosed = saleStatus(tier, event.timeZone ?? EVENT_TIME_ZONE);
    if (saleClosed) throw new PublicError(`${saleClosed} for ${tier.label}.`, 409);
  }

  const priorGuest = await tx.guestProfile.findUnique({
    where: { eventDesk_email: { eventDesk: desk, email: input.email.toLowerCase() } },
    select: { id: true },
  });
  const otherRegistrations = event.registrations.filter(({ guestId }) => guestId !== priorGuest?.id);
  const ticketsSold = otherRegistrations.reduce((sum, reg) => sum + reg.ticketQuantity, 0);
  const soldByTier = soldTicketsByTier(otherRegistrations);
  const soldOut = ticketsSold + order.quantity > event.capacity ||
    order.lines.some(({ tier, quantity }) => (soldByTier.get(tier.id) ?? 0) + quantity > tier.quantityAvailable);
  if (order.quantity > event.capacity || order.lines.some(({ tier, quantity }) => quantity > tier.quantityAvailable)) {
    throw new PublicError("Choose fewer tickets for this ticket type.", 409);
  }
  if (soldOut && !event.waitlistEnabled) {
    throw new PublicError("There aren’t enough tickets left for that quantity. Choose fewer tickets.", 409);
  }
  const status: "confirmed" | "pending" | "waitlisted" =
    soldOut ? "waitlisted" : order.lines.some(({ tier }) => tier.requiresApproval) ? "pending" : "confirmed";

  const email = input.email.toLowerCase();
  const phone = input.phone.trim();
  const smsReminderPhone = input.smsReminder && messaging.smsEnabled ? reminderPhone(phone) : null;

  const guest = await tx.guestProfile.upsert({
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

  const existing = await tx.eventRegistration.findUnique({
    where: { eventId_guestId: { eventId: event.id, guestId: guest.id } },
  });
  const resuming = existing?.paymentStatus === "processing";
  if (existing && !resuming && !["cancelled", "declined"].includes(existing.status)) {
    throw new PublicError("You already have tickets for this event. Contact the organizer if you need help.", 409);
  }
  if (existing && !resuming && existing.amountPaidCents > existing.refundedCents) {
    throw new PublicError("Contact the organizer about your previous ticket payment before booking again.", 409);
  }

  if (amountDueCents > 0 && !input.payment) {
    throw new PublicError("Payment is required for paid tickets. Enter your card details.");
  }
  const requestedPaymentId = input.paymentRequestId ??
    (input.payment && "cardNumber" in input.payment ? randomBytes(16).toString("hex") : null);
  if (amountDueCents > 0 && !requestedPaymentId) {
    throw new PublicError("Refresh the checkout and try the payment again.");
  }
  const storedRequest = parsePendingPaymentRef(existing?.paymentRef);
  if (resuming && (!input.paymentRequestId || input.paymentRequestId !== storedRequest?.requestId)) {
    throw new PublicError(
      "A payment is already processing for this registration. Retry from the original checkout or contact the organizer.",
      409,
    );
  }
  const paymentRequestId = resuming ? storedRequest?.requestId ?? null : requestedPaymentId;
  const payment = resuming && storedRequest?.paymentMethodId
    ? { paymentMethodId: storedRequest.paymentMethodId }
    : input.payment;
  if (resuming && (
    existing.amountDueCents !== amountDueCents ||
    existing.ticketQuantity !== order.quantity ||
    existing.tierId !== tier.id
  )) {
    throw new PublicError("A payment is already processing for a different ticket order. Contact the organizer before retrying.", 409);
  }
  if (resuming && input.payment && "paymentMethodId" in input.payment && !storedRequest?.paymentMethodId) {
    throw new PublicError("The original secure payment method is unavailable. Contact the organizer before retrying.", 409);
  }

  const manageToken = randomBytes(24).toString("base64url");
  const data = {
    customerAuthId: resuming ? existing.customerAuthId : customerAuthId ?? null,
    status: status === "confirmed" ? "payment_processing" : status,
    partySize: order.quantity,
    ticketQuantity: order.quantity,
    ticketMix: mix,
    amountDueCents,
    amountPaidCents: 0,
    refundedCents: 0,
    confirmationCode: null,
    manageToken,
    paymentRef: paymentRequestId ? pendingPaymentRef(paymentRequestId, payment) : null,
    paymentStatus: "processing",
    paymentBrand: null,
    paymentLast4: null,
    paidAt: null,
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
  };
  const registration = resuming
    ? existing
    : existing
    ? await tx.eventRegistration.update({ where: { id: existing.id }, data })
    : await tx.eventRegistration.create({ data: { ...data, eventId: event.id, guestId: guest.id } });

  if (!resuming) for (const vendor of event.vendors) {
    const granted = Boolean(input.vendorOptIns[vendor.businessKey]);
    await tx.vendorConsent.upsert({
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

    await tx.consentAudit.create({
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
      await upsertCrmContact(tx, {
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

  return {
    registrationId: registration.id,
    eventSlug: event.slug,
    eventId: event.id,
    targetStatus: status,
    email,
    phone,
    fullName: input.fullName,
    amountDueCents,
    paymentRequestId,
    payment,
    queueTicketEmail: messaging.queueTicketEmail,
    ticketQuantity: order.quantity,
    tierLabel: tier.label,
    fallbackTicketSummary: `${order.quantity} × ${tier.label}`,
  };
}

export function pendingPaymentRef(
  requestId: string,
  payment: z.infer<typeof cardPaymentSchema> | null | undefined,
) {
  const paymentMethodId = payment && "paymentMethodId" in payment ? payment.paymentMethodId : "";
  return `request:${requestId}${paymentMethodId ? `:${paymentMethodId}` : ""}`;
}

export function parsePendingPaymentRef(ref: string | null | undefined) {
  if (!ref?.startsWith("request:")) return null;
  const [requestId, paymentMethodId] = ref.slice("request:".length).split(":", 2);
  if (!requestId) return null;
  return { requestId, paymentMethodId: paymentMethodId?.startsWith("pm_") ? paymentMethodId : null };
}

async function finalizeRsvp(prepared: {
  registrationId: string;
  eventId: string;
  eventSlug: string;
  targetStatus: "confirmed" | "pending" | "waitlisted";
  amountDueCents: number;
  queueTicketEmail: boolean;
  tierLabel: string;
  fallbackTicketSummary: string;
  desk: EventDesk;
}, charge: ChargeResult) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "EventRegistration" WHERE "id" = ${prepared.registrationId} FOR UPDATE`;
    const current = await tx.eventRegistration.findUniqueOrThrow({ where: { id: prepared.registrationId } });
    if (current.paymentStatus !== "processing") {
      if (["paid", "authorized", "comped"].includes(current.paymentStatus)) {
        return registrationReceipt(current, prepared.eventSlug, prepared.tierLabel, eventStripeKey(prepared.desk));
      }
      throw new PublicError("This payment request can no longer be completed. Refresh and try again.", 409);
    }

    const confirmed = prepared.targetStatus === "confirmed";
    const confirmationCode = confirmed ? await nextConfirmationCode(tx, prepared.desk) : null;
    const message = confirmed
      ? ticketEmail(confirmationCode!)
      : registrationNotice(
        current.manageToken!,
        prepared.targetStatus === "pending" ? "pending" : "waitlisted",
      );
    const registration = await tx.eventRegistration.update({
      where: { id: current.id },
      data: {
        status: prepared.targetStatus,
        confirmationCode,
        amountPaidCents: confirmed ? charge.amountCents : 0,
        paymentRef: charge.paymentRef,
        paymentStatus: confirmed ? (prepared.amountDueCents > 0 ? "paid" : "comped")
          : prepared.amountDueCents > 0 ? "authorized" : "unpaid",
        paymentBrand: charge.last4 ? charge.brand : null,
        paymentLast4: charge.last4 || null,
        paidAt: confirmed ? charge.paidAt : null,
        messages: prepared.queueTicketEmail ? { create: message } : undefined,
      },
    });
    if (confirmed) {
      const reserved = await tx.eventRegistration.aggregate({
        where: { eventId: prepared.eventId, status: { in: reservedStatuses } },
        _sum: { ticketQuantity: true },
      });
      const event = await tx.experienceEvent.findUniqueOrThrow({
        where: { id: prepared.eventId }, select: { capacity: true },
      });
      if ((reserved._sum.ticketQuantity ?? 0) >= event.capacity) {
        await tx.experienceEvent.updateMany({
          where: { id: prepared.eventId, status: "open" }, data: { status: "full" },
        });
      }
    }
    return registrationReceipt(registration, prepared.eventSlug, prepared.tierLabel, eventStripeKey(prepared.desk));
  });
}

function registrationReceipt(registration: {
  id: string;
  guestId: string;
  status: string;
  confirmationCode: string | null;
  manageToken: string | null;
  amountPaidCents: number;
  ticketQuantity: number;
  ticketMix: string | null;
  paymentRef: string | null;
  paymentBrand: string | null;
  paymentLast4: string | null;
}, eventSlug: string, tierLabel: string, stripeKey: string) {
  return {
    registrationId: registration.id,
    guestId: registration.guestId,
    eventSlug,
    status: registration.status,
    confirmationCode: registration.confirmationCode,
    managePath: `/e/ticket/${registration.manageToken}`,
    amountPaidCents: registration.amountPaidCents,
    ticketQuantity: registration.ticketQuantity,
    tierLabel,
    ticketSummary: ticketLabels(registration, `${registration.ticketQuantity} × ${tierLabel}`),
    paymentRef: registration.paymentRef,
    paymentBrand: registration.paymentLast4 ? registration.paymentBrand : null,
    paymentLast4: registration.paymentLast4,
    paymentMode: paymentMode(stripeKey),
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

async function upsertCrmContact(tx: Prisma.TransactionClient, input: {
  ventureId: string;
  businessKey: string;
  guestId: string;
  fullName: string;
  email: string;
  phone: string;
  sourceEventId: string;
  sourceVendorId: string;
}) {
  return tx.businessCrmContact.upsert({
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

/** Allocate and persist the code in the same transaction across all events for this desk. */
export async function nextConfirmationCode(client: Prisma.TransactionClient, desk: EventDesk) {
  const year = new Date().getUTCFullYear();
  const prefix = `${EVENT_DESKS[desk].code}-${year}`;
  await client.$queryRaw`
    SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${`stemworks-ticket-code:${prefix}`}, 0))
  `;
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

function emptyToNull(value: string | undefined) {
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}
