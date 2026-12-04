import { prisma } from "@/lib/db";
import { PublicError } from "@/lib/experiences/errors";
import { eventDeskForVenture, eventStripeKey } from "@/lib/experiences/event-scope";
import { reviewRegistration } from "@/lib/experiences/registration-review";
import { ticketLabels } from "@/lib/experiences/ticket-mix";

export async function getGuestTicket(token: string) {
  if (!/^[A-Za-z0-9_-]{32}$/.test(token)) return null;
  const ticket = await prisma.eventRegistration.findUnique({
    where: { manageToken: token },
    select: {
      id: true, status: true, eventId: true, confirmationCode: true, ticketQuantity: true, ticketMix: true, amountPaidCents: true,
      feedbackRating: true, feedbackText: true,
      event: { select: { slug: true, title: true, startsOn: true, startsAtLabel: true, startsAt: true,
        endsAt: true, location: true, status: true, ventureId: true, venture: { select: { key: true } } } },
      tier: { select: { label: true } },
    },
  });
  if (!ticket) return null;
  const end = ticket.event.endsAt ?? (ticket.event.startsAt ? new Date(+ticket.event.startsAt + 3_600_000) : null);
  const canLeaveFeedback = ["confirmed", "attended", "no_show"].includes(ticket.status) &&
    ticket.event.status !== "cancelled" && (ticket.event.status === "completed" || Boolean(end && end <= new Date()));
  return { ...ticket, canLeaveFeedback, ticketSummary: ticketLabels(ticket, `${ticket.ticketQuantity} × ${ticket.tier?.label ?? "Admission"}`) };
}

export async function cancelGuestTicket(token: string) {
  const row = await getGuestTicket(token);
  if (!row) throw new PublicError("This registration link is unavailable.", 404);
  if (row.event.status === "cancelled") throw new PublicError("This event is cancelled.", 409);
  if (row.event.startsAt && row.event.startsAt <= new Date()) throw new PublicError("This event has already started.", 409);
  if (["cancelled", "declined"].includes(row.status)) return;
  if (["pending", "waitlisted", "declining"].includes(row.status)) {
    const desk = eventDeskForVenture(row.event.venture.key);
    await reviewRegistration(row.id, "decline", row.event.ventureId, eventStripeKey(desk), desk);
    return;
  }
  if (!["confirmed", "registered"].includes(row.status)) {
    throw new PublicError("This ticket can no longer be cancelled online.", 409);
  }
  await prisma.$transaction(async (tx) => {
    const result = await tx.eventRegistration.updateMany({
      where: { id: row.id, manageToken: token, status: row.status }, data: { status: "cancelled" },
    });
    if (result.count) await tx.experienceEvent.updateMany({ where: { id: row.eventId, status: "full" }, data: { status: "open" } });
  });
}
