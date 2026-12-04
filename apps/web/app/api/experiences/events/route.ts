/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/experiences/api-error";
import { requireEventDesk } from "@/lib/experiences/event-scope";

import { getEventBySlug, listExperienceEvents } from "@/lib/experiences/events";
import { createOwnerEvent } from "@/lib/experiences/planner";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { desk } = await requireEventDesk(request, false);
    const events = await listExperienceEvents(desk);
    return NextResponse.json({ events });
  } catch (error) {
    return errorResponse(error, "We couldn’t load your events. Please try again.");
  }
}

export async function POST(request: Request) {
  try {
    const { desk } = await requireEventDesk(request);
    const body = await request.json();
    const created = await createOwnerEvent(body, desk);
    const event = await getEventBySlug(created.slug, desk);
    return NextResponse.json({ event }, { status: 201 });
  } catch (error) {
    return errorResponse(error, "We couldn’t save your event. Please try again.");
  }
}
