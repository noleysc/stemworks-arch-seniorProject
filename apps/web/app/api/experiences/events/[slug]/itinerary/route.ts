/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/experiences/api-error";
import { requireEventDesk } from "@/lib/experiences/event-scope";

import { createItineraryItem, itineraryInputSchema, listItinerary } from "@/lib/experiences/itinerary";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: { slug: string } }) {
  try {
    const { desk } = await requireEventDesk(request, false);
    const items = await listItinerary(context.params.slug, desk);
    return NextResponse.json({ items });
  } catch (error) {
    return errorResponse(error, "We couldn’t load the itinerary. Please try again.");
  }
}

export async function POST(request: Request, context: { params: { slug: string } }) {
  try {
    const { desk } = await requireEventDesk(request);
    const body = await request.json();
    const parsed = itineraryInputSchema.parse({ ...body, eventSlug: context.params.slug });
    const item = await createItineraryItem(parsed, desk);
    return NextResponse.json({ item }, { status: 201 });
  } catch (error) {
    return errorResponse(error, "We couldn’t add that itinerary item. Please try again.");
  }
}
