import { NextResponse } from "next/server";
import { z } from "zod";

import { errorResponse } from "@/lib/experiences/api-error";
import { eventStripeKey, requireEventDesk } from "@/lib/experiences/event-scope";
import { reviewRegistration } from "@/lib/experiences/registration-review";

export async function POST(request: Request, { params }: { params: { id: string } }) {
  try {
    const { desk, venture } = await requireEventDesk(request);
    const { action } = z.object({ action: z.enum(["approve", "decline"]) }).parse(await request.json());
    return NextResponse.json(await reviewRegistration(params.id, action, venture.id, eventStripeKey(desk), desk));
  } catch (error) {
    return errorResponse(error, "We couldn’t update that registration. Please try again.");
  }
}
