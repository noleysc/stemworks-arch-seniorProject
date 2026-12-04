import { NextResponse } from "next/server";
import { z } from "zod";

import { prisma } from "@/lib/db";
import { errorResponse } from "@/lib/experiences/api-error";
import { checkoutPromoSchema, ticketTotal } from "@/lib/experiences/event-promo";
import { PublicError } from "@/lib/experiences/errors";
import { extraTicketsSchema, ticketOrder } from "@/lib/experiences/ticket-mix";

export async function POST(request: Request, { params }: { params: { slug: string } }) {
  try {
    const input = z.object({
      tierKey: z.string(), ticketQuantity: z.number().int().min(1).max(8), promoCode: checkoutPromoSchema,
      unlockCode: checkoutPromoSchema,
      additionalTickets: extraTicketsSchema,
    }).parse(await request.json());
    const event = await prisma.experienceEvent.findUnique({
      where: { slug: params.slug },
      select: { status: true, promoCodes: true, tiers: true },
    });
    if (!event || !["open", "full"].includes(event.status)) throw new PublicError("This ticket is not available.", 404);
    const order = ticketOrder(event.tiers, input.tierKey, input.ticketQuantity, input.additionalTickets, input.unlockCode);
    return NextResponse.json({ totalCents: ticketTotal(order.subtotalCents, event.promoCodes, input.promoCode) });
  } catch (error) {
    return errorResponse(error, "We couldn’t check that promo code.");
  }
}
