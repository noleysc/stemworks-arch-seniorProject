/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { NextResponse } from "next/server";

import { errorResponse } from "@/lib/experiences/api-error";
import { requireEventDesk } from "@/lib/experiences/event-scope";
import { cloneOwnerEvent } from "@/lib/experiences/planner";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: { slug: string } }) {
  try {
    const { desk } = await requireEventDesk(request);
    const event = await cloneOwnerEvent(context.params.slug, desk);
    return NextResponse.json({ event }, { status: 201 });
  } catch (error) {
    return errorResponse(error, "We couldn’t clone that event. Please try again.");
  }
}
