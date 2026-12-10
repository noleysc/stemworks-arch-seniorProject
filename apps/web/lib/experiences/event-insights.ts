import { z } from "zod";

import { prisma } from "@/lib/db";
import { PublicError } from "@/lib/experiences/errors";
import { getGuestTicket } from "@/lib/experiences/guest-ticket";
import { referralSource } from "@/lib/experiences/event-desks";

export async function recordEventView(eventId: string, rawSource?: string) {
  const day = new Date().toISOString().slice(0, 10);
  const source = referralSource(rawSource);
  await prisma.eventTraffic.upsert({
    where: { eventId_day_source: { eventId, day, source } },
    create: { eventId, day, source, views: 1 },
    update: { views: { increment: 1 } },
  });
}

export const feedbackSchema = z.object({
  rating: z.coerce.number().int().min(1).max(5),
  text: z.string().trim().max(1200).optional(),
});

export async function saveTicketFeedback(token: string, raw: unknown) {
  const input = feedbackSchema.parse(raw);
  const ticket = await getGuestTicket(token);
  if (!ticket?.canLeaveFeedback) throw new PublicError("Feedback isn’t open for this ticket.", 409);
  await prisma.eventRegistration.update({
    where: { id: ticket.id, manageToken: token, status: { in: ["confirmed", "attended", "no_show"] } },
    data: { feedbackRating: input.rating, feedbackText: input.text || null },
  });
}
