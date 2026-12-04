/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/experiences/api-error";

import { eventScorecard } from "@/lib/experiences/scorecard";
import { requireEventDesk } from "@/lib/experiences/event-scope";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { desk } = await requireEventDesk(request);
    const { searchParams } = new URL(request.url);
    const slug = searchParams.get("slug") ?? undefined;
    const scorecard = await eventScorecard(slug, desk);
    return NextResponse.json({ scorecard });
  } catch (error) {
    return errorResponse(error, "We couldn’t load the event scorecard. Please try again.");
  }
}
