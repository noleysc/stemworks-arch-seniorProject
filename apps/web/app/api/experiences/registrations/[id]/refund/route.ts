import { NextResponse } from "next/server";
import { z } from "zod";

import { getDemoSession } from "@/lib/auth/session";
import { errorResponse } from "@/lib/experiences/api-error";
import { PublicError } from "@/lib/experiences/errors";
import { refundEventTicket } from "@/lib/experiences/event-refunds";
import { requireEventOperator } from "@/lib/experiences/messaging-auth";
import { ensurePamperedEvents } from "@/lib/tenancy";

export async function POST(request: Request, { params }: { params: { id: string } }) {
  try {
    const session = getDemoSession();
    if (!session.signedIn || !session.definition.canEditInvites) throw new PublicError("Sign in as an event owner first.", 403);
    await requireEventOperator();
    const { requestId, amountCents } = z.object({
      requestId: z.string().uuid(), amountCents: z.number().int().positive(),
    }).parse(await request.json());
    return NextResponse.json(await refundEventTicket(params.id, (await ensurePamperedEvents()).id, requestId, amountCents));
  } catch (error) {
    return errorResponse(error, "We couldn’t refund that ticket. Check its payment status before retrying.", true);
  }
}
