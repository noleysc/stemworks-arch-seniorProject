import { z } from "zod";

import { parseCsv } from "@/lib/csv";
import { prisma } from "@/lib/db";
import { PublicError } from "@/lib/experiences/errors";
import { storedTicketLines } from "@/lib/experiences/ticket-mix";
import { feedbackOpensAt } from "@/lib/experiences/event-time";

const emailAddress = z.string().trim().email().max(200).transform((email) => email.toLowerCase());

export const eventMailSchema = z.object({
  requestId: z.string().uuid(),
  kind: z.enum(["invite", "announcement", "feedback"]),
  subject: z.string().trim().min(1).max(150).regex(/^[^\r\n]+$/),
  body: z.string().trim().min(1).max(5000),
  sendAt: z.string().datetime().optional(),
  audience: z.enum(["confirmed", "attended", "pending", "waitlisted"]).optional(),
  tierId: z.string().optional(),
  inviteEmails: z.string().max(40_000).optional(),
});

export async function queueEventMail(slug: string, ventureId: string, raw: z.input<typeof eventMailSchema>) {
  const input = eventMailSchema.parse(raw);
  const event = await prisma.experienceEvent.findUnique({
    where: { slug, ventureId }, select: { id: true, status: true, startsAt: true, endsAt: true, tiers: { select: { id: true } } },
  });
  if (!event || !["open", "full", "completed"].includes(event.status)) throw new PublicError("Publish the event before emailing guests.", 409);
  if (input.tierId && !event.tiers.some(({ id }) => id === input.tierId)) throw new PublicError("Choose a ticket type for this event.");
  const id = `${event.id}:${input.requestId}`;
  const sendAt = input.sendAt ? new Date(input.sendAt) : new Date();
  if (input.kind === "feedback" && event.status !== "completed") {
    const endsAt = feedbackOpensAt(event);
    if (!endsAt || sendAt < endsAt) throw new PublicError("Schedule feedback after the event ends.");
  }
  const previous = await prisma.eventMail.findUnique({ where: { id }, select: { _count: { select: { messages: true } } } });
  if (previous) return { queued: previous._count.messages };
  let recipients: { registrationId?: string; recipientEmail?: string }[];
  if (input.kind === "invite") {
    if (event.status === "completed") throw new PublicError("This event has already ended.");
    const emails = new Set(parseCsv(input.inviteEmails ?? "").flatMap((row) => row).flatMap((cell) =>
      cell.split(/[\s;]+/).flatMap((value) => {
        const result = emailAddress.safeParse(value);
        return result.success ? [result.data] : [];
      }),
    ));
    if (emails.size > 200) throw new PublicError("Send at most 200 invitations at a time.");
    recipients = Array.from(emails, (recipientEmail) => ({ recipientEmail }));
  } else {
    const rows = await prisma.eventRegistration.findMany({
      where: {
        eventId: event.id, manageToken: input.kind === "feedback" ? { not: null } : undefined,
        status: { in: input.audience === "confirmed" || !input.audience ? ["confirmed", "attended"] : [input.audience] },
      },
      select: { id: true, tierId: true, ticketQuantity: true, ticketMix: true },
    });
    recipients = rows.filter((row) => !input.tierId || storedTicketLines(row).some(({ tierId }) => tierId === input.tierId))
      .map(({ id }) => ({ registrationId: id }));
  }
  if (!recipients.length) throw new PublicError("There are no valid recipients for this message.");
  const result = await prisma.eventMail.upsert({
    where: { id }, update: {},
    create: {
      id, eventId: event.id, kind: input.kind, subject: input.subject, body: input.body, sendAt,
      audience: input.kind === "invite" ? null : input.audience ?? "confirmed",
      tierId: input.tierId || null,
      messages: { createMany: { data: recipients.map((recipient, index) => ({
        ...recipient, kind: "event_mail", dedupeKey: `event-mail:${id}:${index}`, nextAttemptAt: sendAt,
      })) } },
    },
    select: { _count: { select: { messages: true } } },
  });
  return { queued: result._count.messages };
}
