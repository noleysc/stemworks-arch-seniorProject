/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { NextResponse } from "next/server";

import { errorResponse } from "@/lib/experiences/api-error";
import { availableTimesForProvider } from "@/lib/experiences/providers";
import { getSpaService } from "@/lib/experiences/spa-menu";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const on = url.searchParams.get("on") ?? "";
    const therapist = url.searchParams.get("therapist") ?? "";
    const serviceKey = url.searchParams.get("serviceKey") ?? "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(on)) {
      return NextResponse.json({ error: "Use a YYYY-MM-DD date." }, { status: 400 });
    }
    const service = serviceKey ? getSpaService(serviceKey) : null;
    const times = await availableTimesForProvider({
      therapistLabel: therapist || null,
      appointmentOn: on,
      durationMinutes: service?.durationMinutes ?? null,
    });
    return NextResponse.json({ appointmentOn: on, therapist: therapist || null, times });
  } catch (error) {
    return errorResponse(error, "We couldn’t load open times. Please try again.");
  }
}
