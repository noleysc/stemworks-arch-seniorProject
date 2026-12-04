import { prisma } from "@/lib/db";
import { PublicError } from "@/lib/experiences/errors";
import { emailConfig } from "@/lib/experiences/messaging-config";
import { registrationNotice, sendTicketEmail, ticketEmail } from "@/lib/experiences/messaging-worker";
import { settleTicketAuthorization } from "@/lib/experiences/payments";
import { nextConfirmationCode } from "@/lib/experiences/rsvp";
import { reservedStatuses } from "@/lib/experiences/ticket-availability";
import { DEFAULT_EVENT_DESK, type EventDesk } from "@/lib/experiences/event-desks";

export async function reviewRegistration(registrationId: string, action: "approve" | "decline", ventureId: string, stripeKey?: string, desk: EventDesk = DEFAULT_EVENT_DESK) {
  const interim = action === "approve" ? "approving" : "declining";
  const result = await prisma.$transaction(async (tx) => {
    const row = await tx.eventRegistration.findFirst({
      where: { id: registrationId, event: { ventureId } }, include: { event: true, tier: true },
    });
    if (!row) throw new PublicError("That registration could not be found.", 404);
    if (row.status === interim) return row;
    if (!["pending", "waitlisted"].includes(row.status)) throw new PublicError("This request has already been reviewed.", 409);
    if (action === "approve") {
      if (!row.tier?.isActive || !["open", "full"].includes(row.event.status)) {
        throw new PublicError("This event and ticket type must be open before approving guests.", 409);
      }
      const groups = await tx.eventRegistration.groupBy({
        by: ["tierId"], where: { eventId: row.eventId, status: { in: reservedStatuses } }, _sum: { ticketQuantity: true },
      });
      const total = groups.reduce((sum, tier) => sum + (tier._sum.ticketQuantity ?? 0), row.ticketQuantity);
      const tierTotal = (groups.find(({ tierId }) => tierId === row.tierId)?._sum.ticketQuantity ?? 0) + row.ticketQuantity;
      if (total > row.event.capacity || tierTotal > row.tier.quantityAvailable) {
        throw new PublicError("There aren’t enough open spots to approve this request.", 409);
      }
      if (total === row.event.capacity) {
        await tx.experienceEvent.update({ where: { id: row.eventId }, data: { status: "full" } });
      }
    }
    await tx.eventRegistration.update({ where: { id: row.id }, data: { status: interim } });
    return row;
  });
  if (result.paymentStatus === "authorized") {
    await settleTicketAuthorization(result.paymentRef!, action === "approve" ? "capture" : "cancel", stripeKey);
  }

  const config = emailConfig(desk);
  const reviewed = await prisma.$transaction(async (tx) => {
    const row = await tx.eventRegistration.findUniqueOrThrow({ where: { id: result.id } });
    if (row.status !== interim) return row;
    if (action === "decline") {
      return tx.eventRegistration.update({
        where: { id: row.id },
        data: {
          status: "declined", paymentStatus: "unpaid",
          messages: config?.provider === "gmail" && row.manageToken ? { create: registrationNotice(row.manageToken, "declined") } : undefined,
        },
      });
    }
    const confirmationCode = await nextConfirmationCode(tx, desk);
    return tx.eventRegistration.update({
      where: { id: row.id },
      data: {
        status: "confirmed", confirmationCode, paidAt: new Date(), amountPaidCents: row.amountDueCents,
        paymentStatus: row.amountDueCents > 0 ? "paid" : "comped",
        messages: config?.provider === "gmail" ? { create: ticketEmail(confirmationCode) } : undefined,
      },
    });
  });
  if (reviewed.confirmationCode && config?.provider === "gmail") {
    await sendTicketEmail(reviewed.confirmationCode, config, desk).catch(() => console.warn("Ticket email dispatch could not finish."));
  }
  return { status: reviewed.status };
}
