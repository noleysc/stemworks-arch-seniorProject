/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { NextResponse } from "next/server";
import { requireEventDesk } from "@/lib/experiences/event-scope";
import { errorResponse } from "@/lib/experiences/api-error";

import { getEventBySlug } from "@/lib/experiences/events";
import { publishEvent } from "@/lib/experiences/planner";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: { slug: string } }) {
  try {
    const { desk } = await requireEventDesk(request);
    await publishEvent(context.params.slug, desk);
    const event = await getEventBySlug(context.params.slug, desk);
    return NextResponse.json({ event });
  } catch (error) {
    return errorResponse(error, "We couldn’t publish your event. Please try again.");
  }
}
