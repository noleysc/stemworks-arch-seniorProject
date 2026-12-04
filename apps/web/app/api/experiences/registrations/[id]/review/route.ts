import { NextResponse } from "next/server";
import { z } from "zod";

import { getDemoSession } from "@/lib/auth/session";
import { errorResponse } from "@/lib/experiences/api-error";
import { PublicError } from "@/lib/experiences/errors";
import { requireEventOperator } from "@/lib/experiences/messaging-auth";
import { reviewRegistration } from "@/lib/experiences/registration-review";
import { ensurePamperedEvents } from "@/lib/tenancy";

export async function POST(request: Request, { params }: { params: { id: string } }) {
  try {
    const session = getDemoSession();
    if (!session.signedIn || !session.definition.canEditInvites) throw new PublicError("Sign in as an event owner first.", 403);
    await requireEventOperator();
    const { action } = z.object({ action: z.enum(["approve", "decline"]) }).parse(await request.json());
    return NextResponse.json(await reviewRegistration(params.id, action, (await ensurePamperedEvents()).id));
  } catch (error) {
    return errorResponse(error, "We couldn’t update that registration. Please try again.");
  }
}
