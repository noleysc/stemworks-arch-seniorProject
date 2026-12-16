import { prisma } from "@/lib/db";
import { PublicError } from "@/lib/experiences/errors";
import { refundPayment } from "@/lib/experiences/payments";

export async function refundEventTicket(registrationId: string, ventureId: string, id: string, amountCents: number, stripeKey?: string) {
  const refund = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "EventRegistration" WHERE "id" = ${registrationId} FOR UPDATE`;
    const row = await tx.eventRegistration.findFirst({
      where: { id: registrationId, event: { ventureId } }, include: { refunds: { where: { completedAt: null } } },
    });
    if (!row) throw new PublicError("That registration could not be found.", 404);
    const existing = await tx.eventRefund.findUnique({ where: { id } });
    if (existing) {
      if (existing.registrationId !== row.id || existing.amountCents !== amountCents) throw new PublicError("This refund request was already used.", 409);
      return existing;
    }
    if (row.refunds.length) return row.refunds[0];
    if (!row.paymentRef || amountCents > row.amountPaidCents - row.refundedCents) {
      throw new PublicError("The refund exceeds the remaining ticket payment.", 409);
    }
    return tx.eventRefund.create({ data: { id, registrationId, amountCents, paymentRef: row.paymentRef } });
  });
  if (refund.amountCents !== amountCents) throw new PublicError("Finish the existing refund before starting another one.", 409);
  if (refund.completedAt) return { ok: true };
  await refundPayment(refund.paymentRef, { amountCents, idempotencyKey: `event-refund-${refund.id}`, stripeKey });
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "EventRegistration" WHERE "id" = ${refund.registrationId} FOR UPDATE`;
    const claimed = await tx.eventRefund.updateMany({ where: { id: refund.id, completedAt: null }, data: { completedAt: new Date() } });
    if (!claimed.count) return;
    const updated = await tx.eventRegistration.update({
      where: { id: refund.registrationId }, data: { refundedCents: { increment: refund.amountCents } },
    });
    const full = updated.refundedCents >= updated.amountPaidCents;
    await tx.eventRegistration.update({
      where: { id: refund.registrationId },
      data: { paymentStatus: full ? "refunded" : "partially_refunded", status: full ? "cancelled" : undefined, checkedInAt: full ? null : undefined },
    });
    if (full) await tx.experienceEvent.updateMany({ where: { id: updated.eventId, status: "full" }, data: { status: "open" } });
  });
  return { ok: true };
}
