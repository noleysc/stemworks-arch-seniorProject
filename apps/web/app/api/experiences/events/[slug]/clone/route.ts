/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { NextResponse } from "next/server";

import { getDemoSession } from "@/lib/auth/session";
import { errorResponse } from "@/lib/experiences/api-error";
import { PublicError } from "@/lib/experiences/errors";
import { requireEventOperator } from "@/lib/experiences/messaging-auth";
import { cloneOwnerEvent } from "@/lib/experiences/planner";

export const dynamic = "force-dynamic";

export async function POST(_request: Request, context: { params: { slug: string } }) {
  try {
    const session = getDemoSession();
    if (!session.signedIn || !session.definition.canEditInvites) {
      throw new PublicError("Sign in as a Pampered Soul owner to clone events.", 403);
    }
    await requireEventOperator();
    const event = await cloneOwnerEvent(context.params.slug);
    return NextResponse.json({ event }, { status: 201 });
  } catch (error) {
    return errorResponse(error, "We couldn’t clone that event. Please try again.");
  }
}
