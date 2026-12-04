/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/experiences/api-error";
import { requireEventDesk } from "@/lib/experiences/event-scope";

import { followUpInputSchema, updateFollowUp } from "@/lib/experiences/crm";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: { id: string } }) {
  try {
    const { desk } = await requireEventDesk(request);
    const body = await request.json();
    const parsed = followUpInputSchema.parse(body);
    await updateFollowUp(context.params.id, parsed, desk);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "We couldn’t save the follow-up status. Please try again.");
  }
}
