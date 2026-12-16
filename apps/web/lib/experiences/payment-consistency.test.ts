import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { type TestContext } from "node:test";

import { prisma } from "@/lib/db";
import { cancelGuestTicket } from "@/lib/experiences/guest-ticket";
import { createOwnerEvent } from "@/lib/experiences/planner";
import { reviewRegistration } from "@/lib/experiences/registration-review";
import { submitRsvp } from "@/lib/experiences/rsvp";

const demoCard = {
  cardholderName: "Payment Retry Guest",
  cardNumber: "4242424242424242",
  expMonth: 12,
  expYear: 2099,
  cvc: "123",
};

async function paidEvent(t: TestContext, requiresApproval = false) {
  const suffix = randomUUID();
  const email = `payment-consistency-${suffix}@example.com`;
  const event = await createOwnerEvent({
    title: `Payment consistency ${suffix}`,
    summary: "Regression coverage for recoverable payments.",
    startsOn: "2048-06-20",
    startsAtLabel: "6:00 PM",
    capacity: 4,
    publish: true,
    tiers: [{ label: "General", price: 25, quantityAvailable: 4, requiresApproval }],
  });
  t.after(async () => {
    await prisma.consentAudit.deleteMany({ where: { guest: { email } } });
    await prisma.experienceEvent.deleteMany({ where: { id: event.id } });
    await prisma.guestProfile.deleteMany({ where: { email } });
  });
  return { event, email };
}

test("paid guest cancellation refunds once and reconciles registration payment fields", async (t) => {
  const { event, email } = await paidEvent(t);
  const paymentRequestId = randomUUID();
  const checkout = {
    fullName: demoCard.cardholderName,
    email,
    phone: "2395550100",
    tierKey: "general",
    payment: demoCard,
    paymentRequestId,
  };
  const receipt = await submitRsvp(event.slug, checkout);

  const token = receipt.managePath.split("/").pop()!;
  await cancelGuestTicket(token);
  await cancelGuestTicket(token);

  const registration = await prisma.eventRegistration.findUniqueOrThrow({
    where: { id: receipt.registrationId },
    include: { refunds: true },
  });
  assert.equal(registration.status, "cancelled");
  assert.equal(registration.paymentStatus, "refunded");
  assert.equal(registration.amountPaidCents, 2500);
  assert.equal(registration.refundedCents, 2500);
  assert.equal(registration.refunds.length, 1);
  assert.ok(registration.refunds[0].completedAt);
});

test("approval retries recover an approving authorization and remain idempotent", async (t) => {
  const { event, email } = await paidEvent(t, true);
  const receipt = await submitRsvp(event.slug, {
    fullName: demoCard.cardholderName,
    email,
    phone: "2395550100",
    tierKey: "general",
    payment: demoCard,
    paymentRequestId: randomUUID(),
  });
  assert.equal(receipt.status, "pending");

  // Simulate a worker stopping after it claimed approval but before local finalization.
  await prisma.eventRegistration.update({
    where: { id: receipt.registrationId },
    data: { status: "approving" },
  });

  assert.deepEqual(await reviewRegistration(receipt.registrationId, "approve", event.ventureId), { status: "confirmed" });
  assert.deepEqual(await reviewRegistration(receipt.registrationId, "approve", event.ventureId), { status: "confirmed" });
  const registration = await prisma.eventRegistration.findUniqueOrThrow({ where: { id: receipt.registrationId } });
  assert.equal(registration.paymentStatus, "paid");
  assert.equal(registration.amountPaidCents, 2500);
  assert.ok(registration.confirmationCode);
});

test("only the original checkout can resume a processing payment", async (t) => {
  const { event, email } = await paidEvent(t);
  const originalRequestId = randomUUID();
  const checkout = {
    fullName: demoCard.cardholderName,
    email,
    phone: "2395550100",
    tierKey: "general",
    payment: demoCard,
    paymentRequestId: originalRequestId,
  };
  const receipt = await submitRsvp(event.slug, checkout);
  await prisma.eventRegistration.update({
    where: { id: receipt.registrationId },
    data: {
      status: "payment_processing",
      paymentStatus: "processing",
      paymentRef: `request:${originalRequestId}`,
    },
  });

  await assert.rejects(
    submitRsvp(event.slug, { ...checkout, paymentRequestId: randomUUID() }),
    /Retry from the original checkout/,
  );
});
