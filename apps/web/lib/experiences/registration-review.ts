import { prisma } from "@/lib/db";
import { PublicError } from "@/lib/experiences/errors";
import { emailConfig } from "@/lib/experiences/messaging-config";
import { sendTicketEmail, ticketEmail } from "@/lib/experiences/messaging-worker";
import { nextConfirmationCode } from "@/lib/experiences/rsvp";
import { occupiedStatuses } from "@/lib/experiences/ticket-availability";

export async function reviewRegistration(registrationId: string, action: "approve" | "decline", ventureId: string) {
  const config = emailConfig();
  const result = await prisma.$transaction(async (tx) => {
    const row = await tx.eventRegistration.findFirst({
      where: { id: registrationId, event: { ventureId } }, include: { event: true, tier: true },
    });
    if (!row) throw new PublicError("That registration could not be found.", 404);
    if (!["pending", "waitlisted"].includes(row.status)) throw new PublicError("This request has already been reviewed.", 409);
    if (action === "decline") {
      return tx.eventRegistration.update({ where: { id: row.id }, data: { status: "declined" } });
    }
    if (!row.tier?.isActive || !["open", "full"].includes(row.event.status)) {
      throw new PublicError("This event and ticket type must be open before approving guests.", 409);
    }
    const groups = await tx.eventRegistration.groupBy({
      by: ["tierId"], where: { eventId: row.eventId, status: { in: occupiedStatuses } }, _sum: { ticketQuantity: true },
    });
    const total = groups.reduce((sum, tier) => sum + (tier._sum.ticketQuantity ?? 0), row.ticketQuantity);
    const tierTotal = (groups.find(({ tierId }) => tierId === row.tierId)?._sum.ticketQuantity ?? 0) + row.ticketQuantity;
    if (total > row.event.capacity || tierTotal > row.tier.quantityAvailable) {
      throw new PublicError("There aren’t enough open spots to approve this request.", 409);
    }
    const confirmationCode = await nextConfirmationCode(tx);
    const approved = await tx.eventRegistration.update({
      where: { id: row.id },
      data: {
        status: "confirmed", confirmationCode, paymentStatus: "comped", paidAt: new Date(),
        messages: config?.provider === "gmail" ? { create: ticketEmail(confirmationCode) } : undefined,
      },
    });
    await tx.experienceEvent.update({ where: { id: row.eventId }, data: { status: total === row.event.capacity ? "full" : "open" } });
    return approved;
  });
  if (result.confirmationCode && config?.provider === "gmail") {
    await sendTicketEmail(result.confirmationCode, config).catch(() => console.warn("Ticket email dispatch could not finish."));
  }
  return { status: result.status };
}
