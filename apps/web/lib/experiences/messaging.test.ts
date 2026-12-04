import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import nodemailer from "nodemailer";
import { prisma } from "@/lib/db";
import { resolveEventStart } from "@/lib/experiences/event-time";
import { createOwnerEvent } from "@/lib/experiences/planner";
import { submitRsvp } from "@/lib/experiences/rsvp";
import { marketingAudience, runMessagingJob } from "@/lib/experiences/messaging-worker";
import { emailConfig, unsubscribeToken } from "@/lib/experiences/messaging-config";
import { resolveCampaignSender, unsubscribeMarketing } from "@/lib/experiences/marketing";
import { PAMPERED_SOUL_BUSINESS_KEY } from "@/lib/experiences/catalog";
import { POST as checkout } from "@/app/api/experiences/events/[slug]/rsvp/route";

test("event times account for daylight saving and reject impossible or ambiguous times", () => {
  const zone = "America/New_York";
  assert.equal(resolveEventStart("2026-07-18", "5:00 PM", zone).toISOString(), "2026-07-18T21:00:00.000Z");
  assert.equal(resolveEventStart("2026-12-18", "5:00 PM", zone).toISOString(), "2026-12-18T22:00:00.000Z");
  assert.throws(() => resolveEventStart("2026-03-08", "2:30 AM", zone));
  assert.throws(() => resolveEventStart("2026-11-01", "1:30 AM", zone));
  assert.throws(() => resolveEventStart("2026-02-30", "5:00 PM", zone));
});

test("Gmail sends the ticket from checkout without a worker run or marketing consent", async (t) => {
  const env = {
    MESSAGING_EMAIL_PROVIDER: "gmail",
    GMAIL_SMTP_USER: "tickets@gmail.com",
    GMAIL_SMTP_APP_PASSWORD: "fakepasswordabcd",
    MESSAGING_PUBLIC_URL: "https://example.com",
    MESSAGING_JOB_SECRET: "test-job-secret",
    MESSAGING_UNSUBSCRIBE_SECRET: "test-unsubscribe-secret",
    STRIPE_SECRET_KEY: "",
  };
  for (const [key, value] of Object.entries(env)) {
    const previous = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
  }
  const config = emailConfig();
  assert.equal(config?.provider, "gmail");
  assert.ok(config);

  const id = randomUUID().slice(0, 8);
  const free = `free-${id}@example.com`;
  const paid = `paid-${id}@example.com`;
  const declined = `declined-${id}@example.com`;
  const unavailable = `smtp-failure-${id}@example.com`;
  const late = `late-${id}@example.com`;
  const event = await createOwnerEvent({
    title: `Automatic ticket test ${id}`, summary: "Messaging test", startsOn: "2045-08-06",
    startsAtLabel: "5:00 PM", location: "Main lobby", capacity: 12, publish: true,
    tiers: [
      { label: "General", quantityAvailable: 6, price: 0 },
      { label: "VIP", quantityAvailable: 6, price: 20 },
    ],
  });
  t.after(async () => {
    await prisma.experienceEvent.delete({ where: { id: event.id } });
    const guest = { email: { in: [free, paid, declined, unavailable, late] } };
    await prisma.consentAudit.deleteMany({ where: { guest } });
    await prisma.guestProfile.deleteMany({ where: guest });
  });

  const sent: { to: { address: string }[]; subject: string; text: string }[] = [];
  t.mock.method(nodemailer, "createTransport", () => ({
    async sendMail(message: (typeof sent)[number]) {
      if (message.to[0].address === unavailable) throw new Error("SMTP unavailable");
      sent.push(message);
      return { accepted: message.to.map(({ address }) => address), messageId: `ticket-${sent.length}` };
    },
  }));
  const payment = {
    cardholderName: "Test Guest", cardNumber: "4242424242424242", expMonth: 12, expYear: 2099, cvc: "123",
  };
  const register = (email: string, card?: typeof payment) => checkout(new Request("http://localhost", {
    method: "POST",
    body: JSON.stringify({ fullName: "Test Guest", email, phone: "2395550100", ticketQuantity: 2,
      tierKey: card ? "vip" : "general", payment: card }),
  }), { params: { slug: event.slug } });

  for (const [email, card, label] of [[free, undefined, "General"], [paid, payment, "VIP"]] as const) {
    const response = await register(email, card);
    assert.equal(response.status, 201);
    const receipt = await response.json();
    const message = sent.at(-1);
    assert.ok(message);
    assert.equal(message.to[0].address, email);
    assert.match(message.subject, /^Tickets confirmed:/);
    assert.ok(message.text.includes(`Tickets: 2 × ${label}`));
    assert.ok(message.text.includes(receipt.confirmationCode));
    assert.ok(message.text.includes("Main lobby"));
  }
  assert.equal((await register(free)).status, 409);
  assert.equal((await register(declined, { ...payment, cardNumber: "4000000000000002" })).status, 400);
  const failedDelivery = await register(unavailable);
  assert.equal(failedDelivery.status, 201);
  const { registrationId } = await failedDelivery.json();
  assert.ok(await prisma.outboundMessage.findFirst({
    where: { registrationId, kind: "ticket_email", status: "failed", lastError: "gmail_send_failed" },
  }));
  assert.equal(sent.length, 2);

  const reminderDue = new Date(+event.startsAt! - 86_400_000);
  await runMessagingJob(config, () => reminderDue);
  assert.equal(sent.length, 4);
  assert.ok(sent.slice(2).every(({ subject }) => subject.startsWith("Event reminder:")));

  await prisma.experienceEvent.update({
    where: { id: event.id },
    data: { startsAt: new Date(Date.now() + 12 * 60 * 60 * 1000) },
  });
  assert.equal((await register(late)).status, 201);
  assert.equal(sent.length, 5);
  await runMessagingJob(config);
  assert.equal(sent.length, 5);
});

for (const provider of ["resend", "gmail"] as const) test(`${provider}: worker sends once, honors campaign unsubscribe, and leaves operational reminders intact`, async (t) => {
  const id = randomUUID().slice(0, 8);
  const secret = "test-unsubscribe-secret";
  const oldSecret = process.env.MESSAGING_UNSUBSCRIBE_SECRET;
  process.env.MESSAGING_UNSUBSCRIBE_SECRET = secret;
  t.after(() => {
    if (oldSecret === undefined) delete process.env.MESSAGING_UNSUBSCRIBE_SECRET;
    else process.env.MESSAGING_UNSUBSCRIBE_SECRET = oldSecret;
  });
  const event = await createOwnerEvent({
    title: `Messaging test ${id}`, summary: "Messaging test", startsOn: "2045-08-06", startsAtLabel: "5:00 PM",
    location: "Main lobby", capacity: 10, publish: true,
    vendors: [{ displayName: `Vendor ${id}` }, { displayName: `Other ${id}` }],
    tiers: [{ label: "General", quantityAvailable: 10, price: 0 }],
  });
  const vendor = `vendor_${id}`;
  const other = `other_${id}`;
  const optedIn = `${id}@example.com`;
  const declined = `${id}-declined@example.com`;
  for (const [email, opted] of [[optedIn, true], [declined, false]] as const) {
    await submitRsvp(event.slug, { tierKey: "general", fullName: "Test Guest", email, phone: "2395550100",
      vendorOptIns: { [vendor]: opted, [other]: opted, [PAMPERED_SOUL_BUSINESS_KEY]: !opted } });
  }
  const common = { origin: "https://example.com", jobSecret: "fake", unsubscribeSecret: secret };
  const config = provider === "gmail"
    ? { ...common, provider, from: "testaccount@gmail.com", appPassword: "test-app-password" }
    : { ...common, provider, key: "fake", from: "tickets@example.com" };
  const vendorMailbox = "other@example.com";
  if (provider === "gmail") {
    const owner = resolveCampaignSender({ owner: true, operator: true, email: config.from, vendor: null });
    assert.equal(owner?.profile.businessKey, PAMPERED_SOUL_BUSINESS_KEY);
    assert.equal(owner?.profile.replyTo, config.from);
    assert.equal(resolveCampaignSender({ owner: false, operator: true, email: config.from, vendor: null }), null);
    const vendorSender = resolveCampaignSender({ owner: false, operator: false, email: vendorMailbox,
      vendor: { businessKey: other, senderName: "Other Vendor", replyTo: vendorMailbox, mailingAddress: "Example St" } });
    assert.equal(vendorSender?.setupMessage, null);
    assert.equal(vendorSender?.profile.businessKey, other);
  }
  const sent: { to: string[]; subject: string; text: string }[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    assert.equal(provider, "resend");
    sent.push(JSON.parse(String(init.body)));
    return Response.json({ id: `message-${sent.length}` });
  });
  if (config.provider === "gmail") t.mock.method(nodemailer, "createTransport", (options: { host: string; port: number; secure: boolean; auth: { user: string; pass: string } }) => {
    assert.equal(options.host, "smtp.gmail.com");
    assert.equal(options.port, 465);
    assert.equal(options.secure, true);
    return { sendMail: async (message: {
      to: { address: string }[]; from: { name: string; address: string }; replyTo?: { address: string };
      subject: string; text: string; headers?: Record<string, string>;
    }) => {
      assert.deepEqual(options.auth, { user: config.from, pass: config.appPassword });
      assert.equal(message.from.address, config.from);
      if (message.subject === "Vendor news") {
        assert.equal(message.from.name, "Other Vendor via Stemworks");
        assert.equal(message.replyTo?.address, vendorMailbox);
        assert.equal(message.headers?.["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
      } else if (message.subject === "Spa news") {
        assert.equal(message.from.name, "The Pampered Soul via Stemworks");
      }
      const to = message.to.map(({ address }) => address);
      sent.push({ to, subject: message.subject, text: message.text });
      return { accepted: to, messageId: `gmail-${sent.length}` };
    } };
  });
  const contacts = await prisma.businessCrmContact.findMany({ where: marketingAudience(event.ventureId, vendor) });
  assert.equal(contacts.length, 1);
  assert.equal(contacts[0].email, optedIn);
  const campaign = await prisma.marketingCampaign.create({ data: {
    id: `test-${id}`, ventureId: event.ventureId, businessKey: vendor, senderName: "Vendor", subject: "News", body: "Hello!",
    replyTo: "vendor@example.com", mailingAddress: "Example St", messages: { create: {
      kind: "campaign_email", dedupeKey: `test-${id}`, contactId: contacts[0].id,
    } },
  } });
  const otherContact = await prisma.businessCrmContact.findFirstOrThrow({ where: marketingAudience(event.ventureId, other) });
  const otherCampaign = await prisma.marketingCampaign.create({ data: {
    id: `active-${id}`, ventureId: event.ventureId, businessKey: other, senderName: "Other Vendor", subject: "Vendor news", body: "Hello!",
    replyTo: vendorMailbox,
    gmailFrom: provider === "gmail" ? config.from : null, mailingAddress: "Example St", messages: { create: {
      kind: "campaign_email", dedupeKey: `active-${id}`, contactId: otherContact.id,
    } },
  } });
  const spaContacts = await prisma.businessCrmContact.findMany({ where: marketingAudience(event.ventureId, PAMPERED_SOUL_BUSINESS_KEY) });
  assert.deepEqual(spaContacts.map(({ email }) => email), [declined]);
  const ownerCampaign = provider === "gmail" ? await prisma.marketingCampaign.create({ data: {
    id: `owner-${id}`, ventureId: event.ventureId, businessKey: PAMPERED_SOUL_BUSINESS_KEY,
    senderName: "The Pampered Soul", subject: "Spa news", body: "Hello!", replyTo: config.from,
    gmailFrom: config.from, mailingAddress: "Example St", messages: { create: {
      kind: "campaign_email", dedupeKey: `owner-${id}`, contactId: spaContacts[0].id,
    } },
  } }) : null;
  const unconfiguredCampaign = provider === "gmail" ? await prisma.marketingCampaign.create({ data: {
    id: `unconfigured-${id}`, ventureId: event.ventureId, businessKey: other, senderName: "Other Vendor", subject: "Wrong mailbox", body: "Hello!",
    replyTo: "wrong@gmail.com", gmailFrom: "wrong@gmail.com", mailingAddress: "Example St", messages: { create: {
      kind: "campaign_email", dedupeKey: `unconfigured-${id}`, contactId: otherContact.id,
    } },
  } }) : null;
  t.after(async () => {
    await prisma.marketingCampaign.deleteMany({ where: { id: { in: [campaign.id, otherCampaign.id, ...(ownerCampaign ? [ownerCampaign.id] : []), ...(unconfiguredCampaign ? [unconfiguredCampaign.id] : [])] } } });
    await prisma.experienceEvent.delete({ where: { id: event.id } });
    const guest = { email: { in: [optedIn, declined] } };
    await prisma.businessCrmContact.deleteMany({ where: { guest } });
    await prisma.consentAudit.deleteMany({ where: { guest } });
    await prisma.guestProfile.deleteMany({ where: guest });
  });
  assert.equal(await unsubscribeMarketing(`${unsubscribeToken(contacts[0].id, secret)}tampered`), false);
  assert.equal(await unsubscribeMarketing(unsubscribeToken(contacts[0].id, secret)), true);
  assert.equal(await prisma.businessCrmContact.count({ where: marketingAudience(event.ventureId, other) }), 1);
  const due = +event.startsAt! - 86_400_000;
  await runMessagingJob(config, () => new Date(due - 60_000));
  const expectedCampaigns = provider === "gmail" ? [[declined, "Spa news"], [optedIn, "Vendor news"]] : [[optedIn, "Vendor news"]];
  assert.deepEqual(sent.map((message) => [message.to[0], message.subject]).sort(), expectedCampaigns.sort());
  assert.ok(sent.find((message) => message.subject === "Vendor news")?.text.includes(`/unsubscribe/marketing/${unsubscribeToken(otherContact.id, secret)}`));
  await runMessagingJob(config, () => new Date(due));
  await runMessagingJob(config, () => new Date(due + 60_000));
  assert.deepEqual(sent.slice(expectedCampaigns.length).map((message) => message.to[0]).sort(), [optedIn, declined].sort());
  assert.ok(sent.slice(expectedCampaigns.length).every((message) => message.subject.startsWith("Event reminder:") && message.text.includes("Main lobby")));
  assert.equal(await prisma.outboundMessage.count({ where: { campaignId: campaign.id, status: "skipped" } }), 1);
  if (unconfiguredCampaign) assert.equal(await prisma.outboundMessage.count({ where: {
    campaignId: unconfiguredCampaign.id, status: "failed", lastError: "campaign_sender_changed",
  } }), 1);
});
