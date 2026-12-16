import { prisma } from "@/lib/db";
import { PublicError } from "@/lib/experiences/errors";
import { eventDeskForVenture, eventStripeKey } from "@/lib/experiences/event-scope";
import { reviewRegistration } from "@/lib/experiences/registration-review";
import { refundEventTicket } from "@/lib/experiences/event-refunds";
import { ticketLabels } from "@/lib/experiences/ticket-mix";
import { feedbackOpensAt } from "@/lib/experiences/event-time";

export async function getGuestTicket(token: string) {
  if (!/^[A-Za-z0-9_-]{32}$/.test(token)) return null;
  const ticket = await prisma.eventRegistration.findUnique({
    where: { manageToken: token },
    select: {
      id: true, status: true, eventId: true, confirmationCode: true, ticketQuantity: true, ticketMix: true, amountPaidCents: true,
      refundedCents: true, paymentStatus: true,
      feedbackRating: true, feedbackText: true,
      event: { select: { slug: true, title: true, startsOn: true, startsAtLabel: true, startsAt: true,
        endsAt: true, location: true, status: true, ventureId: true, venture: { select: { key: true } } } },
      tier: { select: { label: true } },
    },
  });
  if (!ticket) return null;
  const end = feedbackOpensAt(ticket.event);
  const canLeaveFeedback = ["confirmed", "attended", "no_show"].includes(ticket.status) &&
    ticket.event.status !== "cancelled" && (ticket.event.status === "completed" || Boolean(end && end <= new Date()));
  return { ...ticket, canLeaveFeedback, ticketSummary: ticketLabels(ticket, `${ticket.ticketQuantity} × ${ticket.tier?.label ?? "Admission"}`) };
}

export async function cancelGuestTicket(token: string) {
  const row = await getGuestTicket(token);
  if (!row) throw new PublicError("This registration link is unavailable.", 404);
  if (row.event.status === "cancelled") throw new PublicError("This event is cancelled.", 409);
  if (row.event.startsAt && row.event.startsAt <= new Date()) throw new PublicError("This event has already started.", 409);
  const remainingPaidCents = Math.max(0, row.amountPaidCents - row.refundedCents);
  if (["cancelled", "declined"].includes(row.status) && remainingPaidCents === 0) return;
  if (["pending", "waitlisted", "declining"].includes(row.status)) {
    const desk = eventDeskForVenture(row.event.venture.key);
    await reviewRegistration(row.id, "decline", row.event.ventureId, eventStripeKey(desk), desk);
    return;
  }
  if (!["confirmed", "registered"].includes(row.status)) {
    if (row.status === "cancelled" && remainingPaidCents > 0) {
      const desk = eventDeskForVenture(row.event.venture.key);
      await refundEventTicket(
        row.id, row.event.ventureId, `guest-cancel-${row.id}`,
        remainingPaidCents, eventStripeKey(desk),
      );
      return;
    }
    throw new PublicError("This ticket can no longer be cancelled online.", 409);
  }
  if (remainingPaidCents > 0) {
    const desk = eventDeskForVenture(row.event.venture.key);
    await refundEventTicket(
      row.id, row.event.ventureId, `guest-cancel-${row.id}`,
      remainingPaidCents, eventStripeKey(desk),
    );
    return;
  }
  await prisma.$transaction(async (tx) => {
    const result = await tx.eventRegistration.updateMany({
      where: { id: row.id, manageToken: token, status: row.status }, data: { status: "cancelled" },
    });
    if (result.count) await tx.experienceEvent.updateMany({ where: { id: row.eventId, status: "full" }, data: { status: "open" } });
  });
}
