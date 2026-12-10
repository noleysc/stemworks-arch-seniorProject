import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import { POST as clone } from "@/app/api/experiences/events/[slug]/clone/route";
import { POST as scan } from "@/app/api/experiences/events/[slug]/scan/route";
import { prisma } from "@/lib/db";
import { listCalendarItems } from "@/lib/experiences/calendar";
import { listCrmContacts } from "@/lib/experiences/crm";
import { refundEventTicket } from "@/lib/experiences/event-refunds";
import { getEventBySlug } from "@/lib/experiences/events";
import { createOwnerEvent } from "@/lib/experiences/planner";
import { reviewRegistration } from "@/lib/experiences/registration-review";
import { submitRsvp } from "@/lib/experiences/rsvp";
import { eventScorecard } from "@/lib/experiences/scorecard";
import { queueEventMail } from "@/lib/experiences/event-mail";
import { cancelGuestTicket, getGuestTicket } from "@/lib/experiences/guest-ticket";

test("Jade and Pampered Soul keep the same email, ticket, payment, and staff operations isolated", async (t) => {
  const id = randomUUID();
  const email = `${id}@example.com`;
  const question = randomUUID();
  const title = `Desk isolation ${id}`;
  const input = {
    title, summary: "Two separate event desks", location: "Local studio", startsOn: "2048-02-12",
    startsAtLabel: "5:00 PM", endTime: "18:30", capacity: 1, publish: true, waitlistEnabled: true,
    tiers: [{ label: "General", price: 20, quantityAvailable: 1, requiresApproval: true }],
    registrationQuestions: [{ id: question, label: "Any accessibility requests?", options: ["None"], required: true }],
    promoCodes: [{ code: "SAVE", percent: 50 }],
    vendors: [{ displayName: `Partner ${id}` }],
  };
  const pampered = await createOwnerEvent(input);
  const jade = await createOwnerEvent(input, "jade");
  t.after(async () => {
    await prisma.businessCrmContact.deleteMany({ where: { guest: { email } } });
    await prisma.consentAudit.deleteMany({ where: { guest: { email } } });
    await prisma.experienceEvent.deleteMany({ where: { id: { in: [jade.id, pampered.id] } } });
    await prisma.guestProfile.deleteMany({ where: { email } });
  });
  const vendor = (await getEventBySlug(jade.slug, "jade"))!.vendors[1].businessKey;
  const checkout = {
    tierKey: "general", fullName: "Shared email guest", email, phone: "2395550100", promoCode: "SAVE",
    expectedTotalCents: 1000, vendorOptIns: { [vendor]: true },
    payment: { cardholderName: "Shared email guest", cardNumber: "4242424242424242", expMonth: 12, expYear: 2099, cvc: "123" },
  };
  await assert.rejects(submitRsvp(jade.slug, checkout), /accessibility requests/);
  const jadeRsvp = await submitRsvp(jade.slug, { ...checkout, answers: { [question]: "None" } });
  const pamperedRsvp = await submitRsvp(pampered.slug, { ...checkout, answers: { [question]: "None" } });
  assert.equal(jadeRsvp.status, "pending");
  assert.equal(jadeRsvp.amountPaidCents, 0);
  assert.equal(jadeRsvp.confirmationCode, null);
  assert.notEqual(jadeRsvp.guestId, pamperedRsvp.guestId);
  assert.notEqual(jadeRsvp.paymentRef, pamperedRsvp.paymentRef);
  assert.equal(await getEventBySlug(jade.slug, "pampered_soul"), null);
  assert.equal(await eventScorecard(jade.slug), null);

  const request = (body: unknown, desk: "jade" | "pampered_soul", role: "jade" | "pampered_soul") => new Request(
    `http://localhost/api/test?desk=${desk}`, {
      method: "POST",
      headers: {
        cookie: `stemworks_session=${encodeURIComponent(JSON.stringify({
          signedIn: true, role: "owner", activeVenture: role === "jade" ? "diaz_ventures" : "pampered_soul",
        }))}`,
      },
      body: JSON.stringify(body),
    },
  );
  assert.equal((await clone(request({}, "jade", "pampered_soul"), { params: { slug: jade.slug } })).status, 403);
  assert.equal((await clone(request({}, "pampered_soul", "pampered_soul"), { params: { slug: jade.slug } })).status, 404);
  await assert.rejects(reviewRegistration(jadeRsvp.registrationId, "approve", pampered.ventureId), /not be found/);
  await reviewRegistration(jadeRsvp.registrationId, "approve", jade.ventureId, "", "jade");
  const issued = await prisma.eventRegistration.findUniqueOrThrow({ where: { id: jadeRsvp.registrationId } });
  assert.match(issued.confirmationCode ?? "", /^JE-/);
  assert.equal(issued.amountPaidCents, 1000);
  assert.equal((await scan(request({ code: issued.confirmationCode }, "pampered_soul", "pampered_soul"), { params: { slug: pampered.slug } })).status, 404);
  assert.equal((await scan(request({ code: issued.confirmationCode }, "jade", "jade"), { params: { slug: jade.slug } })).status, 200);
  assert.equal((await eventScorecard(jade.slug, "jade"))?.ticketRevenueCents, 1000);
  const jadeCalendar = await listCalendarItems("2048-02-01", "2048-02-29", "jade");
  assert.ok(jadeCalendar.some(({ id }) => id === `event-${jade.id}`));
  assert.ok(jadeCalendar.every(({ id, kind }) => id !== `event-${pampered.id}` && kind !== "appointment"));
  assert.equal((await listCrmContacts(vendor, "jade"))[0]?.sourceEventId, jade.id);
  assert.equal((await listCrmContacts(vendor))[0]?.sourceEventId, pampered.id);
  await assert.rejects(refundEventTicket(jadeRsvp.registrationId, pampered.ventureId, randomUUID(), 500), /not be found/);
  const refund = randomUUID();
  await refundEventTicket(jadeRsvp.registrationId, jade.ventureId, refund, 500, "");
  await refundEventTicket(jadeRsvp.registrationId, jade.ventureId, refund, 500, "");
  assert.equal((await eventScorecard(jade.slug, "jade"))?.ticketRevenueCents, 500);
  await refundEventTicket(jadeRsvp.registrationId, jade.ventureId, randomUUID(), 500, "");
  assert.equal((await getEventBySlug(jade.slug, "jade"))?.status, "open");
  assert.equal((await eventScorecard(jade.slug, "jade"))?.ticketsSold, 0);

  assert.equal((await getGuestTicket(jadeRsvp.managePath.split("/").pop()!))?.status, "cancelled");
  await cancelGuestTicket(pamperedRsvp.managePath.split("/").pop()!);
  assert.equal((await getGuestTicket(pamperedRsvp.managePath.split("/").pop()!))?.status, "declined");
  const invite = {
    requestId: randomUUID(), kind: "invite" as const, subject: "Join us", body: "An invitation",
    inviteEmails: `Name,Email\nGuest,${email}\nGuest,${email.toUpperCase()}`,
  };
  await assert.rejects(queueEventMail(jade.slug, pampered.ventureId, invite), /Publish the event/);
  assert.deepEqual(await queueEventMail(jade.slug, jade.ventureId, invite), { queued: 1 });
  assert.deepEqual(await queueEventMail(jade.slug, jade.ventureId, invite), { queued: 1 });
});

test("concurrent checkouts cannot both claim the last ticket", async (t) => {
  const key = randomUUID();
  const emails = [`a-${key}@example.com`, `b-${key}@example.com`];
  const event = await createOwnerEvent({
    title: `Last ticket ${key}`, summary: "Capacity check", startsOn: "2048-06-01", startsAtLabel: "5:00 PM",
    capacity: 1, publish: true, tiers: [{ label: "General", quantityAvailable: 1, price: 0 }],
  });
  t.after(async () => {
    await prisma.consentAudit.deleteMany({ where: { guest: { email: { in: emails } } } });
    await prisma.experienceEvent.delete({ where: { id: event.id } });
    await prisma.guestProfile.deleteMany({ where: { email: { in: emails } } });
  });
  const results = await Promise.allSettled(emails.map((email) => submitRsvp(event.slug, {
    fullName: "Last ticket guest", email, phone: "2395550100", tierKey: "general",
  })));
  assert.equal(results.filter(({ status }) => status === "fulfilled").length, 1);
  assert.equal((await getEventBySlug(event.slug))?.ticketCount, 1);
});

test("concurrent checkouts for different events get distinct confirmation codes", async (t) => {
  const eventIds: string[] = [];
  const checkouts: { slug: string; email: string }[] = [];
  const key = randomUUID();
  t.after(async () => {
    const emails = checkouts.map(({ email }) => email);
    await prisma.consentAudit.deleteMany({ where: { guest: { email: { in: emails } } } });
    await prisma.experienceEvent.deleteMany({ where: { id: { in: eventIds } } });
    await prisma.guestProfile.deleteMany({ where: { email: { in: emails } } });
  });
  for (const index of [1, 2, 3, 4]) {
    const event = await createOwnerEvent({
      title: `Concurrent checkout ${key} ${index}`, summary: "Confirmation code check",
      startsOn: "2048-06-01", startsAtLabel: "5:00 PM", capacity: 1, publish: true,
      tiers: [{ label: "General", quantityAvailable: 1, price: 0 }],
    });
    eventIds.push(event.id);
    checkouts.push({ slug: event.slug, email: `${key}-${index}@example.com` });
  }
  const results = await Promise.allSettled(checkouts.map(({ slug, email }) => submitRsvp(slug, {
    fullName: "Concurrent checkout guest", email, phone: "2395550100", tierKey: "general",
  })));
  const codes = results.map((result) => {
    if (result.status === "rejected") throw result.reason;
    assert.ok(result.value.confirmationCode);
    return result.value.confirmationCode;
  });
  assert.equal(new Set(codes).size, checkouts.length);
});

test("a mixed order respects each ticket tier, quotes one total, and reports both tiers", async (t) => {
  const key = randomUUID();
  const email = `${key}@example.com`;
  const event = await createOwnerEvent({
    title: `Mixed tickets ${key}`, summary: "Mixed order", location: "Jade studio", startsOn: "2048-06-10",
    startsAtLabel: "5:00 PM", capacity: 4, publish: true,
    tiers: [{ label: "General", quantityAvailable: 2, price: 10 }, { label: "VIP", quantityAvailable: 1, price: 20, unlockCode: "VIP" }],
  }, "jade");
  t.after(async () => {
    await prisma.consentAudit.deleteMany({ where: { guest: { email } } });
    await prisma.experienceEvent.delete({ where: { id: event.id } });
    await prisma.guestProfile.deleteMany({ where: { email } });
  });
  const order = {
    tierKey: "general", ticketQuantity: 2, additionalTickets: [{ tierKey: "vip", quantity: 1 }],
    fullName: "Mixed ticket guest", email, phone: "2395550100", expectedTotalCents: 4000,
    payment: { cardholderName: "Mixed ticket guest", cardNumber: "4242424242424242", expMonth: 12, expYear: 2099, cvc: "123" },
  };
  await assert.rejects(submitRsvp(event.slug, order), /ticket type is no longer available/);
  const rsvp = await submitRsvp(event.slug, { ...order, unlockCode: "VIP" });
  assert.equal(rsvp.amountPaidCents, 4000);
  assert.equal(rsvp.ticketSummary, "2 × General, 1 × VIP");
  const score = await eventScorecard(event.slug, "jade");
  assert.deepEqual(score?.tiers.map(({ sold, remaining, revenueCents }) => [sold, remaining, revenueCents]), [[2, 0, 2000], [1, 0, 2000]]);
});
