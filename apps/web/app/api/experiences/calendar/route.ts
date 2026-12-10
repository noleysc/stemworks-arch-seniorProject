/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { NextResponse } from "next/server";
import { businessYearMonth } from "@/lib/dates";
import { errorResponse } from "@/lib/experiences/api-error";
import { PublicError } from "@/lib/experiences/errors";

import { listCalendarItems, monthBounds } from "@/lib/experiences/calendar";
import { requireEventDesk } from "@/lib/experiences/event-scope";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const defaults = businessYearMonth();
    const yearParam = url.searchParams.get("year");
    const monthParam = url.searchParams.get("month");
    const year = yearParam?.trim() ? Number(yearParam) : defaults.year;
    const month = monthParam?.trim() ? Number(monthParam) : defaults.month;
    if (!Number.isInteger(year) || !Number.isInteger(month) || year < 1 || year > 9999 || month < 0 || month > 11) {
      throw new PublicError("Choose a valid calendar month and year.");
    }
    const { from, to } = monthBounds(year, month);
    const { desk } = await requireEventDesk(request, false);
    const items = await listCalendarItems(from, to, desk);
    return NextResponse.json({ year, month, from, to, items });
  } catch (error) {
    return errorResponse(error, "We couldn’t load the calendar. Please try again.");
  }
}
