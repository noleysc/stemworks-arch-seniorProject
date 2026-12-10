import { randomBytes } from "node:crypto";
import { z } from "zod";

import { prisma } from "@/lib/db";
import { PublicError } from "@/lib/experiences/errors";
import type { EventDesk } from "@/lib/experiences/event-desks";
import { emailConfig, supportsTicketEmail } from "@/lib/experiences/messaging-config";
import { sendTicketEmail, ticketEmail } from "@/lib/experiences/messaging-worker";
import { nextConfirmationCode } from "@/lib/experiences/rsvp";
import { reservedStatuses } from "@/lib/experiences/ticket-availability";
import { soldTicketsByTier } from "@/lib/experiences/ticket-mix";

export const complimentarySchema = z.object({
  fullName: z.string().trim().min(1, "Enter the guest’s name.").max(160),
  email: z.string().trim().email().max(200).transform((email) => email.toLowerCase()),
  tierId: z.string().min(1, "Choose a ticket type."),
});

export async function addComplimentaryGuest(slug: string, desk: EventDesk, ventureId: string, raw: unknown) {
  const input = complimentarySchema.parse(raw);
  const config = emailConfig(desk);
  const registration = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`
      SELECT "id" FROM "ExperienceEvent" WHERE "slug" = ${slug} AND "ventureId" = ${ventureId} FOR UPDATE
    `;
    const event = await tx.experienceEvent.findUnique({
      where: { slug, ventureId },
      include: { tiers: { where: { id: input.tierId, isActive: true } } },
    });
    if (!event || !["open", "full"].includes(event.status)) throw new PublicError("Publish the event before adding guests.", 409);
    const tier = event.tiers[0];
    if (!tier) throw new PublicError("Choose a ticket type from this event.");
    const guest = await tx.guestProfile.upsert({
      where: { eventDesk_email: { eventDesk: desk, email: input.email } },
      create: { eventDesk: desk, email: input.email, fullName: input.fullName },
      update: {},
    });
    const existing = await tx.eventRegistration.findUnique({ where: { eventId_guestId: { eventId: event.id, guestId: guest.id } } });
    if (existing) throw new PublicError("This guest already has a registration. Manage it from the guest list.", 409);
    const occupied = await tx.eventRegistration.findMany({
      where: { eventId: event.id, status: { in: reservedStatuses } }, select: { tierId: true, ticketMix: true, ticketQuantity: true },
    });
    const count = occupied.reduce((total, row) => total + row.ticketQuantity, 0);
    const tierCount = soldTicketsByTier(occupied).get(tier.id) ?? 0;
    if (count >= event.capacity || tierCount >= tier.quantityAvailable) throw new PublicError("There are no open spots for this ticket type.", 409);
    const confirmationCode = await nextConfirmationCode(tx, desk);
    const ticket = await tx.eventRegistration.create({ data: {
      eventId: event.id, guestId: guest.id, tierId: tier.id, status: "confirmed", paymentStatus: "comped", paidAt: new Date(),
      confirmationCode, manageToken: randomBytes(24).toString("base64url"), showOnGuestWall: false,
      messages: supportsTicketEmail(config?.provider) ? { create: ticketEmail(confirmationCode) } : undefined,
    } });
    if (count + 1 === event.capacity) {
      await tx.experienceEvent.update({ where: { id: event.id }, data: { status: "full" } });
    }
    return ticket;
  });
  if (config?.provider === "gmail" && registration.confirmationCode) {
    await sendTicketEmail(registration.confirmationCode, config, desk).catch(() => console.warn("Ticket email dispatch could not finish."));
  }
  return { confirmationCode: registration.confirmationCode };
}
