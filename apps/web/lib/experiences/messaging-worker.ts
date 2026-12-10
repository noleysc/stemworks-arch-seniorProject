import { createHash } from "node:crypto";
import type { OutboundMessage } from "@prisma/client";
import { prisma } from "@/lib/db";
import { formatEventWhen, formatTimeZone } from "@/lib/dates";
import { calendarInvite } from "@/lib/experiences/calendar-invite";
import { eventVenture } from "@/lib/experiences/event-scope";
import { DEFAULT_EVENT_DESK, EVENT_DESKS, type EventDesk } from "@/lib/experiences/event-desks";
import { storedTicketLines, ticketLabels } from "@/lib/experiences/ticket-mix";
import { feedbackOpensAt, REMINDER_LEAD_MS } from "@/lib/experiences/event-time";
import { campaignDisplayName, requireEmailConfig, smsConfig, supportsTicketEmail, unsubscribeToken } from "@/lib/experiences/messaging-config";
import { sendViaGmail } from "@/lib/experiences/gmail-smtp";

type Config = ReturnType<typeof requireEmailConfig>;
const TICKET_EMAIL = "ticket_email";
const EVENT_STATUSES = ["open", "full"];
const MAX_ATTEMPTS = 4;
const PROVIDER_WINDOW = 23 * 60 * 60 * 1000;
const providerTimeout = () => AbortSignal.timeout(5_000);

export function reminderTiming(startsAt: Date, registeredAt: Date) {
  const due = new Date(+startsAt - REMINDER_LEAD_MS);
  return registeredAt > due ? { kind: "confirmation_email", due: registeredAt } : { kind: "reminder_email", due };
}

export function ticketEmail(confirmationCode: string) {
  return { kind: TICKET_EMAIL, dedupeKey: `ticket:${confirmationCode}` };
}

export function registrationNotice(token: string, status: "pending" | "waitlisted" | "declined") {
  return { kind: `registration_${status}`, dedupeKey: `registration:${token}:${status}` };
}

/** Immediate dispatch for providers that can send without the cron worker (gmail/demo). */
export async function sendTicketEmail(confirmationCode: string, config: Config, desk: EventDesk = DEFAULT_EVENT_DESK) {
  if (config.provider !== "gmail" && config.provider !== "demo") return;
  const now = new Date();
  const venture = await eventVenture(desk);
  const job = await prisma.outboundMessage.findFirst({
    where: { ...ticketEmail(confirmationCode), status: "queued", nextAttemptAt: { lte: now }, registration: { event: { ventureId: venture.id } } },
  });
  if (job) await dispatch(job, config, venture.id, now, desk);
}

async function discover(ventureId: string, now: Date, smsEnabled: boolean) {
  const eligible = {
    status: "confirmed",
    event: { ventureId, status: { in: EVENT_STATUSES }, startsAt: { gt: now, lte: new Date(+now + REMINDER_LEAD_MS) } },
  };
  const registrations = await prisma.eventRegistration.findMany({
    where: { ...eligible, messages: { none: { kind: { in: ["reminder_email", "confirmation_email"] } } } },
    include: { event: true, messages: { where: { kind: TICKET_EMAIL }, select: { dedupeKey: true } } },
    orderBy: { id: "asc" }, take: 150,
  });
  const create = (registrationId: string, kind: string, nextAttemptAt: Date, status = "queued") => prisma.outboundMessage.upsert({
    where: { dedupeKey: `${kind === "reminder_sms" ? "sms" : "email"}:${registrationId}` },
    create: { dedupeKey: `${kind === "reminder_sms" ? "sms" : "email"}:${registrationId}`, registrationId, kind, nextAttemptAt, status },
    update: {},
  });
  for (const row of registrations) {
    const timing = reminderTiming(row.event.startsAt!, row.paidAt ?? row.createdAt);
    const ticketKey = row.confirmationCode ? ticketEmail(row.confirmationCode).dedupeKey : null;
    const hasTicketEmail = row.messages.some((message) => message.dedupeKey === ticketKey);
    // Record the discovery so a batch of late registrations cannot block future reminders.
    await create(row.id, timing.kind, timing.due, hasTicketEmail && timing.kind === "confirmation_email" ? "skipped" : "queued");
  }
  if (!smsEnabled) return;
  const sms = await prisma.eventRegistration.findMany({
    where: { ...eligible, smsReminderPhone: { not: null }, messages: { none: { kind: "reminder_sms" } } },
    include: { event: true }, orderBy: { id: "asc" }, take: 150,
  });
  for (const row of sms) {
    // Late signups receive their event details in the confirmation email only.
    const timing = reminderTiming(row.event.startsAt!, row.paidAt ?? row.createdAt);
    if (timing.kind === "reminder_email") await create(row.id, "reminder_sms", timing.due);
    else await prisma.outboundMessage.upsert({
      where: { dedupeKey: `sms:${row.id}` },
      create: { dedupeKey: `sms:${row.id}`, registrationId: row.id, kind: "reminder_sms", status: "skipped" }, update: {},
    });
  }
}

function fromAddress(display: string, address: string) {
  return `${display.replace(/[\r\n<>\"]/g, " ").trim()} <${address}>`;
}

export function marketingAudience(ventureId: string, businessKey: string) {
  return {
    ventureId, businessKey, status: "active", email: { not: null },
    guest: { consents: { some: {
      granted: true, revokedAt: null, channelScope: { in: ["email", "marketing"] },
      vendor: { businessKey, event: { ventureId } },
    } } },
  };
}

async function render(job: OutboundMessage, config: Config, ventureId: string, now: Date, desk: EventDesk) {
  if (job.kind === "event_mail") {
    const mail = job.eventMailId && await prisma.eventMail.findUnique({
      where: { id: job.eventMailId, event: { ventureId } },
      include: { event: { select: { title: true, slug: true, status: true, startsAt: true, endsAt: true } } },
    });
    if (!mail || !["open", "full", "completed"].includes(mail.event.status)) return null;
    if (mail.kind === "invite" && mail.event.status === "completed") return null;
    if (mail.kind === "feedback" && mail.event.status !== "completed") {
      const opensAt = feedbackOpensAt(mail.event);
      if (!opensAt) return null;
      if (opensAt > now) return { defer: opensAt };
    }
    const registration = job.registrationId ? await prisma.eventRegistration.findFirst({
      where: {
        id: job.registrationId, eventId: mail.eventId,
        status: { in: mail.audience && mail.audience !== "confirmed" ? [mail.audience] : ["confirmed", "attended"] },
      },
      select: { manageToken: true, guest: { select: { email: true } }, tierId: true, ticketMix: true, ticketQuantity: true },
    }) : null;
    const to = registration?.guest.email ?? job.recipientEmail;
    if (mail.tierId && (!registration || !storedTicketLines(registration).some(({ tierId }) => tierId === mail.tierId))) return null;
    if (!to) return null;
    if (mail.kind === "feedback" && !registration?.manageToken) return null;
    const url = mail.kind === "feedback" ? `${config.origin}/e/ticket/${registration?.manageToken}`
      : `${config.origin}/e/${encodeURIComponent(mail.event.slug)}`;
    return { email: {
      senderName: EVENT_DESKS[desk].name, to: [to], subject: mail.subject,
      text: `${mail.body}\n\n${mail.event.title}\n${url}`,
    } };
  }
  if (job.kind === "campaign_email") {
    const campaign = job.campaignId && await prisma.marketingCampaign.findUnique({ where: { id: job.campaignId } });
    if (!campaign || campaign.ventureId !== ventureId || !job.contactId) return null;
    const contact = await prisma.businessCrmContact.findFirst({
      where: { id: job.contactId, ...marketingAudience(ventureId, campaign.businessKey) },
    });
    if (!contact?.email) return null;
    if (campaign.gmailFrom !== (config.provider === "gmail" ? config.from : null)) {
      return { error: "campaign_sender_changed" };
    }
    const token = unsubscribeToken(contact.id, config.unsubscribeSecret);
    return { email: {
      senderName: campaignDisplayName(campaign.senderName), to: [contact.email], replyTo: campaign.replyTo,
      subject: campaign.subject,
      text: `${campaign.body}\n\n${campaign.senderName}\n${campaign.mailingAddress}\nUnsubscribe: ${config.origin}/unsubscribe/marketing/${token}${desk === "jade" ? "?desk=jade" : ""}`,
      headers: { "List-Unsubscribe": `<${config.origin}/api/experiences/messaging/unsubscribe/${token}${desk === "jade" ? "?desk=jade" : ""}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
    } };
  }
  if (!job.registrationId) return null;
  const row = await prisma.eventRegistration.findUnique({
    where: { id: job.registrationId }, include: { event: true, guest: true, tier: true },
  });
  if (!row || row.event.ventureId !== ventureId) return null;
  const { event } = row;
  if (job.kind.startsWith("registration_")) {
    const status = job.kind.slice("registration_".length);
    if (status !== "pending" && status !== "waitlisted" && status !== "declined") return null;
    if (row.status !== status || !row.guest.email || !row.manageToken || event.status === "cancelled") return null;
    if (job.dedupeKey !== registrationNotice(row.manageToken, status).dedupeKey) return null;
    const subject = status === "pending" ? "Registration pending approval"
      : status === "waitlisted" ? "You joined the waitlist" : "Registration not confirmed";
    return { email: {
      senderName: EVENT_DESKS[desk].name, to: [row.guest.email],
      subject: `${subject}: ${event.title.replace(/[\r\n]/g, " ")}`,
      text: `${subject} for ${event.title}.\n\nSee your current registration status: ${config.origin}/e/ticket/${row.manageToken}`,
    } };
  }
  if (job.kind === TICKET_EMAIL || job.kind === "event_update") {
    const update = job.kind === "event_update";
    const cancelled = event.status === "cancelled";
    if (update && job.dedupeKey !== `event-update:${row.id}:${event.calendarRevision}`) return null;
    if (!update && cancelled) return null;
    if (!["confirmed", "attended"].includes(row.status)) return null;
    if (!row.guest.email || !row.confirmationCode || (!update && job.dedupeKey !== ticketEmail(row.confirmationCode).dedupeKey)) return null;
    // Ticket ICS attaches via Gmail SMTP; demo accepts without delivery. Resend waits for live mail.
    if (!supportsTicketEmail(config.provider)) return { defer: new Date(+now + 60_000) };
    const when = formatEventWhen(event.startsOn, event.startsAtLabel);
    const zone = event.timeZone && event.startsAtLabel ? ` (${formatTimeZone(event.timeZone)})` : "";
    const link = `${config.origin}/e/${encodeURIComponent(event.slug)}`;
    const heading = update ? (cancelled ? "Event cancelled" : "Event details updated") : "Tickets confirmed";
    const end = event.endsAtLabel ? `\nEnds: ${formatEventWhen(event.endsOn, event.endsAtLabel)}${zone}` : "";
    return { email: {
      senderName: EVENT_DESKS[desk].name, to: [row.guest.email],
      subject: `${heading}: ${event.title.replace(/[\r\n]/g, " ")}`,
      text: `${heading}.\n\n${event.title}\n${when}${zone}${end}\n${event.location}\n${link}\n\nTickets: ${ticketLabels(row, `${row.ticketQuantity} × ${row.tier?.label ?? "Admission"}`)}\nConfirmation code: ${row.confirmationCode}${!cancelled && row.manageToken ? `\nManage your ticket: ${config.origin}/e/ticket/${row.manageToken}` : ""}${!update && event.confirmationMessage ? `\n\n${event.confirmationMessage}` : ""}`,
      icalEvent: calendarInvite(event, link, event.updatedAt, config.from, row.guest.email, cancelled),
      ticketCode: cancelled ? undefined : row.confirmationCode,
    } };
  }
  if (row.status !== "confirmed") return null;
  if (!event.startsAt || !event.timeZone || +event.startsAt <= +now || event.status === "cancelled") return null;
  if (!EVENT_STATUSES.includes(event.status)) return { defer: new Date(Math.min(+event.startsAt, +now + 15 * 60_000)) };
  const timing = reminderTiming(event.startsAt, row.paidAt ?? row.createdAt);
  if (job.kind === "reminder_sms" && timing.kind !== "reminder_email") return null;
  if (+timing.due > +now) return { defer: timing.due };
  if (timing.kind === "confirmation_email" && row.confirmationCode && await prisma.outboundMessage.findUnique({
    where: { dedupeKey: ticketEmail(row.confirmationCode).dedupeKey }, select: { id: true },
  })) return null;
  const when = new Intl.DateTimeFormat("en-US", {
    dateStyle: "full", timeStyle: "short", timeZone: event.timeZone,
  }).format(event.startsAt);
  const link = `${config.origin}/e/${encodeURIComponent(event.slug)}`;
  const details = `${event.title}\n${when} (${event.timeZone})\n${event.location}\n${link}`;
  if (job.kind === "reminder_sms") {
    if (!row.smsReminderPhone || !row.smsReminderConsentAt) return null;
    if (!smsConfig(desk)) return { defer: new Date(+now + 60_000) };
    return { sms: { to: row.smsReminderPhone, text: `${EVENT_DESKS[desk].name} event reminder:\n${details}\nReply STOP to opt out.` } };
  }
  if (!row.guest.email) return null;
  const confirmation = timing.kind === "confirmation_email";
  return { email: {
    senderName: EVENT_DESKS[desk].name, to: [row.guest.email],
    subject: `${confirmation ? "Tickets confirmed" : "Event reminder"}: ${event.title.replace(/[\r\n]/g, " ")}`,
    text: `${confirmation ? "Your tickets are confirmed." : "Your event is coming up."}\n\n${details}\nConfirmation code: ${row.confirmationCode ?? "See your ticket receipt"}`,
  } };
}

async function dispatch(job: OutboundMessage, config: Config, ventureId: string, now: Date, desk: EventDesk) {
  const where = { id: job.id, status: "queued", attempts: job.attempts };
  const payload = await render(job, config, ventureId, now, desk);
  if (!payload) return prisma.outboundMessage.updateMany({ where, data: { status: "skipped" } });
  if (payload.error) return prisma.outboundMessage.updateMany({ where, data: { status: "failed", lastError: payload.error } });
  if (payload.defer) return prisma.outboundMessage.updateMany({ where, data: { nextAttemptAt: payload.defer } });
  const provider = payload.email ? config.provider : "twilio";
  const from = payload.email ? config.from : null;
  const hash = createHash("sha256").update(JSON.stringify({ provider, from, email: payload.email, sms: payload.sms })).digest("hex");
  // Do not retry an ambiguous attempt with changed content or after the provider's dedupe window.
  if (job.payloadHash && (job.payloadHash !== hash || +now - +job.createdAt >= PROVIDER_WINDOW)) {
    return prisma.outboundMessage.updateMany({ where, data: { status: "failed", lastError: "retry_unsafe" } });
  }
  const claim = await prisma.outboundMessage.updateMany({
    where, data: { status: "sending", payloadHash: hash, attempts: { increment: 1 }, nextAttemptAt: new Date(+now + 120_000) },
  });
  if (!claim.count) return;
  if (payload.email && config.provider === "demo") {
    return prisma.outboundMessage.update({
      where: { id: job.id },
      data: {
        status: "accepted",
        providerId: `demo_${job.dedupeKey.slice(0, 24)}`,
        lastError: null,
      },
    });
  }
  if (payload.email && config.provider === "gmail") {
    let providerId: string;
    try {
      providerId = await sendViaGmail(config, payload.email);
    } catch (error) {
      const authFailed = error instanceof Error && "code" in error && error.code === "EAUTH";
      // SMTP cannot tell us whether a timed-out submission was already accepted.
      return finish(job, now, authFailed ? "gmail_auth_failed" : "gmail_send_failed", false);
    }
    return prisma.outboundMessage.update({
      where: { id: job.id }, data: { status: "accepted", providerId, lastError: null },
    });
  }
  let result: Response;
  try {
    if (payload.email && config.provider === "resend") {
      const { senderName, replyTo, ...email } = payload.email;
      result = await fetch("https://api.resend.com/emails", {
        method: "POST", signal: providerTimeout(),
        body: JSON.stringify({ ...email, from: fromAddress(senderName, config.from), reply_to: replyTo }),
        headers: { Authorization: `Bearer ${config.key}`, "Content-Type": "application/json", "Idempotency-Key": job.dedupeKey },
      });
    } else if (payload.sms) {
      const sms = smsConfig(desk)!;
      result = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sms.account}/Messages.json`, {
        method: "POST", signal: providerTimeout(),
        headers: { Authorization: `Basic ${Buffer.from(`${sms.account}:${sms.token}`).toString("base64")}` },
        body: new URLSearchParams({ To: payload.sms.to, Body: payload.sms.text, MessagingServiceSid: sms.service }),
      });
    } else {
      return finish(job, now, "provider_unavailable", false);
    }
  } catch {
    return finish(job, now, "network_error", Boolean(payload.email));
  }
  const data = await result.json().catch(() => ({}));
  if (result.ok) return prisma.outboundMessage.update({
    where: { id: job.id }, data: { status: "accepted", providerId: data.id ?? data.sid ?? null, lastError: null },
  });
  if (data.code === 21610) return prisma.outboundMessage.update({
    where: { id: job.id }, data: { status: "skipped", lastError: "sms_opted_out" },
  });
  return finish(job, now, `http_${result.status}`, result.status === 429 || Boolean(payload.email && result.status >= 500));
}

function finish(job: OutboundMessage, now: Date, lastError: string, retryable: boolean) {
  return prisma.outboundMessage.update({ where: { id: job.id }, data: {
    lastError, status: retryable && job.attempts + 1 < MAX_ATTEMPTS ? "queued" : "failed",
    nextAttemptAt: new Date(+now + 60_000 * (2 ** job.attempts)),
  } });
}

export async function runMessagingJob(config: Config, clock = () => new Date(), desk: EventDesk = DEFAULT_EVENT_DESK) {
  const venture = await eventVenture(desk);
  const now = clock();
  const scope = { OR: [
    { registration: { event: { ventureId: venture.id } } }, { campaign: { ventureId: venture.id } },
    { eventMail: { event: { ventureId: venture.id } } },
  ] };
  await discover(venture.id, now, Boolean(smsConfig(desk)));
  if (config.provider === "resend") await prisma.outboundMessage.updateMany({ where: { ...scope, status: "sending", nextAttemptAt: { lte: now },
    kind: { notIn: ["reminder_sms", TICKET_EMAIL, "event_update"] }, attempts: { lt: MAX_ATTEMPTS }, createdAt: { gt: new Date(+now - PROVIDER_WINDOW) },
  }, data: { status: "queued" } });
  await prisma.outboundMessage.updateMany({ where: { ...scope, status: "sending", nextAttemptAt: { lte: now } },
    data: { status: "failed", lastError: "send_unconfirmed" } });

  const jobs = await prisma.outboundMessage.findMany({ where: { ...scope, status: "queued", nextAttemptAt: { lte: now } },
    orderBy: [{ nextAttemptAt: "asc" }, { id: "asc" }], take: 32 });
  // Stay under default provider request limits and bound the scheduler request duration.
  for (const job of jobs) {
    if (+clock() - +now > 20_000) break;
    await dispatch(job, config, venture.id, clock(), desk);
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  return { checked: jobs.length };
}
