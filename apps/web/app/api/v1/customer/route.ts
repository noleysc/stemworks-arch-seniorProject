import { z } from "zod";
import { accountError, accountJson, requireSameOrigin } from "@/lib/auth/account-response";
import { AccountError } from "@/lib/auth/accounts";
import { readSessionFromRequest, validateStaffSession } from "@/lib/auth/session";
import { customerContact, customerId } from "@/lib/customer";
import { prisma } from "@/lib/db";
import { JADE_FLOWERS } from "@/lib/tenancy";

const action = z.discriminatedUnion("action", [
  customerContact.extend({ action: z.literal("profile") }),
  z.object({
    action: z.literal("order"), skuId: z.string().min(1), quantity: z.number().int().min(1).max(10),
    unitPrice: z.number().int().positive(), requestId: z.string().uuid(),
  }),
]);

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const session = await validateStaffSession(readSessionFromRequest(request));
    const authId = customerId(session);
    if (!authId) throw new AccountError("Sign in with a customer account.", 403);
    const input = action.parse(await request.json());
    if (input.action === "profile") {
      const profile = customerContact.parse(input);
      await prisma.customerProfile.upsert({ where: { authId }, create: { authId, ...profile }, update: profile });
      return accountJson({ message: "Profile saved." });
    }
    const order = await prisma.$transaction(async tx => {
      const profile = await tx.customerProfile.findUnique({ where: { authId } });
      if (!profile) throw new AccountError("Save your contact details in My profile first.");
      const { quantity, skuId } = input;
      await tx.$queryRaw`SELECT id FROM "Sku" WHERE id = ${skuId} FOR UPDATE`;
      const code = `JF-PICKUP-${input.requestId.toUpperCase()}`;
      const prior = await tx.order.findFirst({
        where: { code, customerAuthId: authId }, select: { code: true },
      });
      if (prior) return prior;
      const sku = await tx.sku.findFirst({
        where: { id: skuId, isActive: true, venture: { key: JADE_FLOWERS.key, tenant: { key: "diaz_ventures", isActive: true } } },
      });
      if (!sku || sku.retailCents !== input.unitPrice || sku.unitsOnHand - sku.unitsAllocated < quantity) {
        throw new AccountError("Price or availability changed. Refresh and try again.", 409);
      }
      const total = sku.retailCents * quantity;
      await tx.sku.update({ where: { id: sku.id }, data: { unitsAllocated: { increment: quantity } } });
      return tx.order.create({
        data: {
          ventureId: sku.ventureId, customerAuthId: authId, customerName: profile.fullName,
          code,
          channel: "ecommerce", status: "pending", netAmountCents: total,
          notes: `Pay at pickup · ${session.staffEmail} · ${profile.phone}`,
          lineItems: { create: { skuId, quantity, unitPriceCents: sku.retailCents, lineTotalCents: total } },
        }, select: { code: true },
      });
    });
    return accountJson({ message: `Order ${order.code} received. Jade Flowers will contact you about pickup.` });
  } catch (error) {
    return accountError(error);
  }
}
