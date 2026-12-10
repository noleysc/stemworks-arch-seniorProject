import { NextResponse } from "next/server";
import { z } from "zod";

import { errorResponse } from "@/lib/experiences/api-error";
import { refundEventTicket } from "@/lib/experiences/event-refunds";
import { eventStripeKey, requireEventDesk } from "@/lib/experiences/event-scope";

export async function POST(request: Request, { params }: { params: { id: string } }) {
  try {
    const { desk, venture } = await requireEventDesk(request);
    const { requestId, amountCents } = z.object({
      requestId: z.string().uuid(), amountCents: z.number().int().positive(),
    }).parse(await request.json());
    return NextResponse.json(await refundEventTicket(params.id, venture.id, requestId, amountCents, eventStripeKey(desk)));
  } catch (error) {
    return errorResponse(error, "We couldn’t refund that ticket. Check its payment status before retrying.", true);
  }
}
