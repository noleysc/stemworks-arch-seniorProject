/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { NextResponse } from "next/server";

import { errorResponse } from "@/lib/experiences/api-error";
import { daySheet } from "@/lib/experiences/appointments";
import { businessToday } from "@/lib/dates";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const on = url.searchParams.get("on") ?? businessToday();
    const sheet = await daySheet(on);
    return NextResponse.json({ sheet });
  } catch (error) {
    return errorResponse(error, "We couldn’t load the day sheet. Please try again.");
  }
}
