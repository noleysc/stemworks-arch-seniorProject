import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import nodemailer from "nodemailer";

import { prisma } from "@/lib/db";
import { addComplimentaryGuest } from "@/lib/experiences/complimentary-ticket";
import { recordEventView, saveTicketFeedback } from "@/lib/experiences/event-insights";
import { queueEventMail } from "@/lib/experiences/event-mail";
import { checkInRegistration, getEventBySlug, getPublicEvent } from "@/lib/experiences/events";
import { cancelGuestTicket } from "@/lib/experiences/guest-ticket";
import { emailConfig } from "@/lib/experiences/messaging-config";
import { runMessagingJob } from "@/lib/experiences/messaging-worker";
import { cancelEvent, cloneOwnerEvent, createOwnerEvent, updateOwnerEvent } from "@/lib/experiences/planner";
import { reviewRegistration } from "@/lib/experiences/registration-review";
import { submitRsvp } from "@/lib/experiences/rsvp";
import { eventScorecard } from "@/lib/experiences/scorecard";

test("sellout waitlist releases and fills seats without confirming or charging the waiting guest early", async (t) => {
  const suffix = randomUUID();
  const emails = ["first", "wait", "comp"].map((name) => `${name}-${suffix}@example.com`);
  const input = {
    title: `Waitlist ${suffix}`, summary: "Local test", startsOn: "2048-05-12", startsAtLabel: "5:00 PM",
    capacity: 1, publish: true, waitlistEnabled: true,
    tiers: [{ label: "General", quantityAvailable: 1, price: 0 }],
  };
  const event = await createOwnerEvent(input);
  t.after(async () => {
    await prisma.consentAudit.deleteMany({ where: { guest: { email: { in: emails } } } });
    await prisma.experienceEvent.delete({ where: { id: event.id } });
    await prisma.guestProfile.deleteMany({ where: { email: { in: emails } } });
  });
  const tier = (await getEventBySlug(event.slug))!.tiers[0];
  const register = (email: string) =>
    submitRsvp(event.slug, { email, fullName: "Test guest", phone: "2395550100", tierKey: "general" });
  const first = await register(emails[0]);
  const waiting = await register(emails[1]);
  assert.equal(waiting.status, "waitlisted");
  assert.equal(waiting.confirmationCode, null);
  assert.equal((await eventScorecard(event.slug))?.ticketsSold, 1);
  await assert.rejects(reviewRegistration(waiting.registrationId, "approve", event.ventureId), /enough open spots/);
  await assert.rejects(checkInRegistration(waiting.registrationId), /Confirm this guest/);
  await assert.rejects(addComplimentaryGuest(event.slug, "pampered_soul", event.ventureId, {
    email: emails[2], fullName: "Comp guest", tierId: tier.id,
  }), /no open spots/);
  await cancelGuestTicket(first.managePath.split("/").pop()!);
  assert.equal((await getEventBySlug(event.slug))?.status, "open");
  assert.deepEqual(await reviewRegistration(waiting.registrationId, "approve", event.ventureId), { status: "confirmed" });
  await cancelEvent(event.slug);
  await assert.rejects(checkInRegistration(waiting.registrationId), /unavailable for this event/);
});

test("Jade Gmail sends confirmations, calendar revisions, targeted announcements and feedback through its own queue", async (t) => {
  const env = {
    JADE_EVENTS_GMAIL_SMTP_USER: "jade@gmail.com",
    JADE_EVENTS_GMAIL_SMTP_APP_PASSWORD: "fakepasswordabcd",
    JADE_EVENTS_MESSAGING_JOB_SECRET: "jade-job-test",
    JADE_EVENTS_MESSAGING_UNSUBSCRIBE_SECRET: "jade-unsubscribe-test",
    MESSAGING_PUBLIC_URL: "https://example.com",
  };
  for (const [key, value] of Object.entries(env)) {
    const previous = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
  }
  type Mail = {
    from: { name: string; address: string }; to: { address: string }[]; subject: string; text: string;
    icalEvent?: { content: string; method: string }; attachments?: { content: Buffer }[];
  };
  const delivered: Mail[] = [];
  t.mock.method(nodemailer, "createTransport", () => ({
    async sendMail(mail: Mail) {
      delivered.push(mail);
      return { accepted: mail.to.map(({ address }) => address), messageId: `jade-mail-${delivered.length}` };
    },
  }));
  const id = randomUUID();
  const email = `${id}@example.com`;
  const alias = `mail-test-${id}`;
  const input = {
    title: "Jade mail workflow", summary: "Guest updates", location: "Studio A", startsOn: "2048-05-12",
    startsAtLabel: "5:00 PM", endTime: "20:00", timeZone: "America/New_York", capacity: 5,
    hostDisplayName: "Jade Experiences", confirmationMessage: "Bring your notebook.", publicSlug: alias,
    publish: true, tiers: [{ label: "General", quantityAvailable: 4, price: 0 }],
  };
  const event = await createOwnerEvent(input, "jade");
  const clone = await cloneOwnerEvent(event.slug, "jade");
  t.after(async () => {
    await prisma.consentAudit.deleteMany({ where: { guest: { email } } });
    await prisma.experienceEvent.deleteMany({ where: { ventureId: event.ventureId, slug: { in: [event.slug, clone.slug] } } });
    await prisma.guestProfile.deleteMany({ where: { email } });
  });
  assert.equal((await getPublicEvent(alias))?.slug, event.slug);
  assert.equal((await getEventBySlug(clone.slug, "jade"))?.publicSlug, null);
  await recordEventView(event.id, "NewsLetter");
  const receipt = await submitRsvp(event.slug, {
    fullName: "Mail guest", email, phone: "2395550100", tierKey: "general", referralSource: "newsletter",
  });
  assert.deepEqual((await eventScorecard(event.slug, "jade"))?.sources, [{ source: "newsletter", views: 1, registrations: 1 }]);
  assert.equal(delivered.length, 1);
  assert.deepEqual(delivered[0].from, { name: "Jade Experiences", address: env.JADE_EVENTS_GMAIL_SMTP_USER });
  assert.ok(delivered[0].text.includes(receipt.managePath) && delivered[0].text.includes(input.confirmationMessage));
  assert.match(delivered[0].icalEvent?.content ?? "", /DTEND:20480513T000000Z/);
  assert.equal(delivered[0].attachments?.[0].content.subarray(1, 4).toString(), "PNG");
  const uid = delivered[0].icalEvent!.content.match(/^UID:.*$/m)?.[0];
  assert.ok(uid);

  const tier = (await getEventBySlug(event.slug, "jade"))!.tiers[0];
  await updateOwnerEvent(event.slug, { ...input, location: "Studio B", tiers: [{ ...input.tiers[0], id: tier.id }] }, "jade");
  const afterUpdate = new Date(Date.now() + 60_000);
  const config = emailConfig("jade");
  assert.ok(config);
  await runMessagingJob(config, () => afterUpdate);
  assert.equal(delivered.length, 1);
  await runMessagingJob(config, () => afterUpdate, "jade");
  assert.equal(delivered.length, 2);
  assert.match(delivered[1].subject, /^Event details updated:/);
  assert.ok(delivered[1].icalEvent?.content.includes(uid));
  assert.match(delivered[1].icalEvent?.content ?? "", /SEQUENCE:1\r\n.*\r\nSUMMARY:.*\r\nLOCATION:Studio B/);

  const sendAt = new Date(Date.now() + 10 * 60_000);
  const { queued } = await queueEventMail(event.slug, event.ventureId, {
    requestId: randomUUID(), subject: "Guest announcement", body: "Bring a notebook",
    kind: "announcement", audience: "confirmed", tierId: tier.id, sendAt: sendAt.toISOString(),
  });
  assert.equal(queued, 1);
  await runMessagingJob(config, () => afterUpdate, "jade");
  assert.equal(delivered.length, 2);
  await runMessagingJob(config, () => sendAt, "jade");
  assert.equal(delivered.at(-1)?.subject, "Guest announcement");
  await assert.rejects(saveTicketFeedback(receipt.managePath.split("/").pop()!, { rating: 5 }), /isn’t open/);
  const scheduledFeedback = new Date(+event.endsAt! + 60_000);
  await queueEventMail(event.slug, event.ventureId, {
    requestId: randomUUID(), subject: "After the rescheduled event", body: "Tell us what you thought",
    kind: "feedback", sendAt: scheduledFeedback.toISOString(),
  });
  const newEnd = new Date(+scheduledFeedback + 60 * 60_000);
  await prisma.experienceEvent.update({ where: { id: event.id }, data: { endsAt: newEnd } });
  await runMessagingJob(config, () => scheduledFeedback, "jade");
  assert.ok(!delivered.some(({ subject }) => subject === "After the rescheduled event"));
  await runMessagingJob(config, () => newEnd, "jade");
  assert.ok(delivered.some(({ subject }) => subject === "After the rescheduled event"));
  await prisma.experienceEvent.update({ where: { id: event.id }, data: { status: "completed" } });
  await queueEventMail(event.slug, event.ventureId, {
    requestId: randomUUID(), subject: "How was the event?", body: "Tell us what you thought", kind: "feedback",
  });
  await runMessagingJob(config, () => sendAt, "jade");
  assert.ok(delivered.at(-1)?.text.includes(receipt.managePath));
  await saveTicketFeedback(receipt.managePath.split("/").pop()!, { rating: 5, text: "Loved it" });
  assert.deepEqual((await eventScorecard(event.slug, "jade"))?.feedback, [{ rating: 5, text: "Loved it" }]);
  await prisma.experienceEvent.update({ where: { id: event.id }, data: { status: "open" } });
  await cancelEvent(event.slug, "jade");
  await runMessagingJob(config, () => sendAt, "jade");
  assert.equal(delivered.at(-1)?.icalEvent?.method, "CANCEL");
  assert.ok(delivered.at(-1)?.icalEvent?.content.includes(uid));
});
