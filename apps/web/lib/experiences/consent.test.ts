/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import assert from "node:assert/strict";
import test from "node:test";

import { prisma } from "@/lib/db";
import { listCrmContacts, vendorGuestView } from "@/lib/experiences/crm";
import { getEventBySlug } from "@/lib/experiences/events";
import { createOwnerEvent } from "@/lib/experiences/planner";
import { revokeVendorConsent, submitRsvp } from "@/lib/experiences/rsvp";
import { eventScorecard } from "@/lib/experiences/scorecard";

const demoPayment = {
  cardholderName: "Avery Guest",
  cardNumber: "4242424242424242",
  expMonth: 12,
  expYear: 2030,
  cvc: "123",
};

const TEST_EMAILS = ["avery@example.com", "declined@example.com", "blake@example.com"];

async function resetPilot() {
  const leftover = await prisma.experienceEvent.findMany({
    where: { slug: { startsWith: "consent-test-night" } },
    select: { id: true },
  });
  const eventIds = leftover.map((row) => row.id);
  if (eventIds.length > 0) {
    await prisma.vendorConsent.deleteMany({ where: { vendor: { eventId: { in: eventIds } } } });
    await prisma.eventRegistration.deleteMany({ where: { eventId: { in: eventIds } } });
    await prisma.experienceEvent.deleteMany({ where: { id: { in: eventIds } } });
  }
  await prisma.consentAudit.deleteMany({ where: { guest: { email: { in: TEST_EMAILS } } } });
  await prisma.businessCrmContact.deleteMany({
    where: {
      OR: [{ guest: { email: { in: TEST_EMAILS } } }, { businessKey: { in: ["jade_haven", "jade_flowers"] } }],
    },
  });
  await prisma.guestProfile.deleteMany({ where: { email: { in: TEST_EMAILS } } });

  return createOwnerEvent({
    title: "Consent test night",
    summary: "Ticketed evening used by architecture tests.",
    location: "16313 S Tamiami Trail, Fort Myers, FL 33908",
    startsOn: "2026-12-18",
    startsAtLabel: "5:00 PM",
    capacity: 40,
    hostDisplayName: "The Pampered Soul",
    publish: true,
    tiers: [
      { label: "Early bird", description: "", price: 45, quantityAvailable: 20 },
      { label: "General", description: "", price: 65, quantityAvailable: 40 },
    ],
    vendors: [
      { displayName: "Jade Haven", roleLabel: "Spa partner" },
      { displayName: "Jade Flowers", roleLabel: "Florals" },
    ],
    itinerary: [{ serviceKey: "swedish-50", startsAtLabel: "6:00 PM" }],
  });
}

test("ticket purchase charges card and grants marketing consent only for that vendor", async () => {
  const event = await resetPilot();

  const result = await submitRsvp(event.slug, {
    fullName: "Avery Guest",
    email: "avery@example.com",
    phone: "239-555-0100",
    tierKey: "general",
    ticketQuantity: 2,
    notes: "",
    guestNote: "Can't wait",
    showOnGuestWall: true,
    networkOptIn: true,
    vendorOptIns: {
      jade_haven: true,
      jade_flowers: false,
    },
    payment: demoPayment,
  });

  assert.equal(result.ticketQuantity, 2);
  assert.equal(result.amountPaidCents, 13000);
  assert.equal(result.paymentLast4, "4242");
  assert.ok(result.confirmationCode);
  assert.match(result.confirmationCode, /^PS-\d{4}-[A-Z0-9]+$/);

  const registration = await prisma.eventRegistration.findUniqueOrThrow({
    where: { id: result.registrationId },
  });
  assert.equal(registration.status, "confirmed");
  assert.equal(registration.paymentStatus, "paid");
  assert.ok(registration.paymentRef);

  const guest = await prisma.guestProfile.findUniqueOrThrow({ where: { id: result.guestId } });
  assert.equal(guest.email, "avery@example.com");
  assert.equal(guest.phone, "239-555-0100");

  const haven = await listCrmContacts("jade_haven");
  const flowers = await listCrmContacts("jade_flowers");
  assert.equal(haven.length, 1);
  assert.equal(haven[0].email, "avery@example.com");
  assert.equal(haven[0].phone, "239-555-0100");
  assert.ok(haven[0].businessName.length > 0);
  assert.notEqual(haven[0].businessName, haven[0].businessKey);
  assert.equal(flowers.length, 0);

  const vendorView = await vendorGuestView(event.id, "jade_flowers");
  assert.equal(vendorView[0].email, null);
  assert.equal(vendorView[0].marketingOptIn, false);

  const scorecard = await eventScorecard(event.slug);
  assert.ok(scorecard);
  assert.equal(scorecard.ticketsSold, 2);
  assert.equal(scorecard.ticketRevenueCents, 13000);
});

test("declined demo card does not create tickets", async () => {
  const event = await resetPilot();

  await assert.rejects(
    () =>
      submitRsvp(event.slug, {
        fullName: "Declined Guest",
        email: "declined@example.com",
        phone: "239-555-0199",
        tierKey: "early-bird",
        ticketQuantity: 1,
        vendorOptIns: {},
        payment: {
          ...demoPayment,
          cardholderName: "Declined Guest",
          cardNumber: "4000000000000002",
        },
      }),
    /declined/i,
  );

  const registrations = await prisma.eventRegistration.findMany({
    where: { eventId: event.id },
    select: { status: true, paymentStatus: true, confirmationCode: true },
  });
  assert.deepEqual(registrations, [{ status: "cancelled", paymentStatus: "failed", confirmationCode: null }]);

  const updatedEvent = await getEventBySlug(event.slug);
  const tier = updatedEvent?.tiers.find(({ key }) => key === "early-bird");
  assert.ok(tier);
  assert.equal(tier.remaining, tier.quantityAvailable);
});

test("revoking marketing consent strips contact channels from that business CRM only", async () => {
  const event = await resetPilot();

  await submitRsvp(event.slug, {
    fullName: "Blake Guest",
    email: "blake@example.com",
    phone: "239-555-0111",
    tierKey: "early-bird",
    ticketQuantity: 1,
    networkOptIn: false,
    showOnGuestWall: false,
    vendorOptIns: {
      jade_haven: true,
      jade_flowers: true,
    },
    payment: { ...demoPayment, cardholderName: "Blake Guest" },
  });

  assert.equal((await listCrmContacts("jade_flowers")).length, 1);

  await revokeVendorConsent({ guestEmail: "blake@example.com", businessKey: "jade_flowers" });

  const flowers = await prisma.businessCrmContact.findMany({
    where: { businessKey: "jade_flowers" },
  });
  assert.equal(flowers[0].status, "revoked");
  assert.equal(flowers[0].email, null);
  assert.equal(flowers[0].phone, null);

  const haven = await listCrmContacts("jade_haven");
  assert.equal(haven.length, 1);
  assert.equal(haven[0].email, "blake@example.com");
  assert.equal(haven[0].phone, "239-555-0111");
});

test("confirmation codes stay unique across events", async () => {
  const first = await createOwnerEvent({
    title: "Code uniqueness night A",
    summary: "First event.",
    location: "16313 S Tamiami Trail, Fort Myers, FL 33908",
    startsOn: "2026-12-19",
    startsAtLabel: "5:00 PM",
    capacity: 10,
    publish: true,
    tiers: [{ label: "General", price: 40, quantityAvailable: 10 }],
  });
  const second = await createOwnerEvent({
    title: "Code uniqueness night B",
    summary: "Second event.",
    location: "16313 S Tamiami Trail, Fort Myers, FL 33908",
    startsOn: "2026-12-20",
    startsAtLabel: "5:00 PM",
    capacity: 10,
    publish: true,
    tiers: [{ label: "General", price: 40, quantityAvailable: 10 }],
  });

  const a = await submitRsvp(first.slug, {
    fullName: "Guest A",
    email: "code-a@example.com",
    phone: "239-555-0200",
    tierKey: "general",
    ticketQuantity: 1,
    showOnGuestWall: false,
    networkOptIn: false,
    vendorOptIns: {},
    payment: { ...demoPayment, cardholderName: "Guest A" },
  });
  const b = await submitRsvp(second.slug, {
    fullName: "Guest B",
    email: "code-b@example.com",
    phone: "239-555-0201",
    tierKey: "general",
    ticketQuantity: 1,
    showOnGuestWall: false,
    networkOptIn: false,
    vendorOptIns: {},
    payment: { ...demoPayment, cardholderName: "Guest B" },
  });

  assert.notEqual(a.confirmationCode, b.confirmationCode);

  const emails = ["code-a@example.com", "code-b@example.com"];
  await prisma.vendorConsent.deleteMany({
    where: { vendor: { eventId: { in: [first.id, second.id] } } },
  });
  await prisma.consentAudit.deleteMany({ where: { guest: { email: { in: emails } } } });
  await prisma.businessCrmContact.deleteMany({ where: { guest: { email: { in: emails } } } });
  await prisma.eventRegistration.deleteMany({ where: { eventId: { in: [first.id, second.id] } } });
  await prisma.ticketTier.deleteMany({ where: { eventId: { in: [first.id, second.id] } } });
  await prisma.eventVendor.deleteMany({ where: { eventId: { in: [first.id, second.id] } } });
  await prisma.experienceEvent.deleteMany({ where: { id: { in: [first.id, second.id] } } });
  await prisma.guestProfile.deleteMany({ where: { email: { in: emails } } });
});

test("free tickets confirm without payment information", async () => {
  const event = await createOwnerEvent({
    title: "Complimentary open house",
    summary: "Free ticketed night.",
    location: "16313 S Tamiami Trail, Fort Myers, FL 33908",
    startsOn: "2026-12-21",
    startsAtLabel: "4:00 PM",
    capacity: 20,
    publish: true,
    tiers: [{ label: "Guest pass", price: 0, quantityAvailable: 20 }],
  });

  const result = await submitRsvp(event.slug, {
    fullName: "Free Guest",
    email: "free-guest@example.com",
    phone: "239-555-0400",
    tierKey: "guest-pass",
    ticketQuantity: 2,
    showOnGuestWall: false,
    networkOptIn: false,
    vendorOptIns: {},
  });

  assert.equal(result.amountPaidCents, 0);
  assert.equal(result.paymentLast4, null);
  assert.ok(result.confirmationCode);
  assert.match(result.confirmationCode, /^PS-\d{4}-/);

  const registration = await prisma.eventRegistration.findUniqueOrThrow({
    where: { id: result.registrationId },
  });
  assert.equal(registration.paymentStatus, "comped");
  assert.equal(registration.amountPaidCents, 0);
  assert.equal(registration.paymentLast4, null);

  // Paid tier still requires a card even on an event that also has free options.
  const paidEvent = await createOwnerEvent({
    title: "Mixed price night",
    summary: "Free and paid tiers.",
    location: "16313 S Tamiami Trail, Fort Myers, FL 33908",
    startsOn: "2026-12-22",
    startsAtLabel: "6:00 PM",
    capacity: 20,
    publish: true,
    tiers: [
      { label: "Comp", price: 0, quantityAvailable: 10 },
      { label: "General", price: 35, quantityAvailable: 10 },
    ],
  });
  await assert.rejects(
    () =>
      submitRsvp(paidEvent.slug, {
        fullName: "Needs Card",
        email: "needs-card@example.com",
        phone: "239-555-0401",
        tierKey: "general",
        ticketQuantity: 1,
        showOnGuestWall: false,
        networkOptIn: false,
        vendorOptIns: {},
      }),
    /payment is required/i,
  );

  const emails = ["free-guest@example.com", "needs-card@example.com"];
  await prisma.vendorConsent.deleteMany({
    where: { vendor: { eventId: { in: [event.id, paidEvent.id] } } },
  });
  await prisma.consentAudit.deleteMany({ where: { guest: { email: { in: emails } } } });
  await prisma.businessCrmContact.deleteMany({ where: { guest: { email: { in: emails } } } });
  await prisma.eventRegistration.deleteMany({ where: { eventId: { in: [event.id, paidEvent.id] } } });
  await prisma.ticketTier.deleteMany({ where: { eventId: { in: [event.id, paidEvent.id] } } });
  await prisma.eventVendor.deleteMany({ where: { eventId: { in: [event.id, paidEvent.id] } } });
  await prisma.eventItineraryItem.deleteMany({ where: { eventId: { in: [event.id, paidEvent.id] } } });
  await prisma.experienceEvent.deleteMany({ where: { id: { in: [event.id, paidEvent.id] } } });
  await prisma.guestProfile.deleteMany({ where: { email: { in: emails } } });
});
