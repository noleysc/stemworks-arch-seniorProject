import { NextResponse } from "next/server";
import { z } from "zod";

import { prisma } from "@/lib/db";
import { errorResponse } from "@/lib/experiences/api-error";
import { checkoutPromoSchema, ticketTotal } from "@/lib/experiences/event-promo";
import { PublicError } from "@/lib/experiences/errors";

export async function POST(request: Request, { params }: { params: { slug: string } }) {
  try {
    const input = z.object({
      tierKey: z.string(), ticketQuantity: z.number().int().min(1).max(8), promoCode: checkoutPromoSchema,
      unlockCode: checkoutPromoSchema,
    }).parse(await request.json());
    const event = await prisma.experienceEvent.findUnique({
      where: { slug: params.slug },
      select: { status: true, promoCodes: true, tiers: { where: { key: input.tierKey, isActive: true }, select: { priceCents: true, unlockCode: true } } },
    });
    const tier = event?.tiers[0];
    if (!event || !["open", "full"].includes(event.status) || !tier || (tier.unlockCode && tier.unlockCode !== input.unlockCode)) throw new PublicError("This ticket is not available.", 404);
    return NextResponse.json({ totalCents: ticketTotal(event.tiers[0].priceCents * input.ticketQuantity, event.promoCodes, input.promoCode) });
  } catch (error) {
    return errorResponse(error, "We couldn’t check that promo code.");
  }
}
