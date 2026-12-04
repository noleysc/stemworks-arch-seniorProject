/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/experiences/api-error";
import { PublicError } from "@/lib/experiences/errors";
import { requireEventDesk } from "@/lib/experiences/event-scope";

import { getEventBySlug } from "@/lib/experiences/events";
import { updateOwnerEvent } from "@/lib/experiences/planner";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: { slug: string } }) {
  try {
    const { desk } = await requireEventDesk(request, false);
    const event = await getEventBySlug(context.params.slug, desk);
    if (!event) throw new PublicError("That event could not be found. Check the link and try again.", 404);
    return NextResponse.json({ event });
  } catch (error) {
    return errorResponse(error, "We couldn’t load that event. Please try again.");
  }
}

export async function PATCH(request: Request, context: { params: { slug: string } }) {
  try {
    const { desk } = await requireEventDesk(request);
    const body = await request.json();
    await updateOwnerEvent(context.params.slug, body, desk);
    const event = await getEventBySlug(context.params.slug, desk);
    return NextResponse.json({ event });
  } catch (error) {
    return errorResponse(error, "We couldn’t save your event changes. Please try again.");
  }
}
