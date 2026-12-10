/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { NextResponse } from "next/server";
import { canOperateVenture, readSessionFromRequest } from "@/lib/auth/session";
import { staffAuthRequired } from "@/lib/auth/staff-memberships";
import { errorResponse } from "@/lib/experiences/api-error";
import { PublicError } from "@/lib/experiences/errors";

import { bookServiceAppointment, listAppointments } from "@/lib/experiences/appointments";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const from = url.searchParams.get("from") ?? undefined;
    const to = url.searchParams.get("to") ?? undefined;
    const status = url.searchParams.get("status") ?? undefined;
    const includeCancelled = url.searchParams.get("includeCancelled") === "1";
    const appointments = await listAppointments({ from, to, status, includeCancelled });
    return NextResponse.json({ appointments });
  } catch (error) {
    return errorResponse(error, "We couldn’t load your appointments. Please try again.");
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    if (staffAuthRequired() && (body?.payLater === true || body?.staffNotes) &&
      !canOperateVenture(readSessionFromRequest(request), "pampered_soul")) {
      throw new PublicError("Only spa staff can use those booking options.", 403);
    }
    const appointment = await bookServiceAppointment(body);
    return NextResponse.json({ appointment }, { status: 201 });
  } catch (error) {
    return errorResponse(error, "We couldn’t confirm your appointment. Check your bookings or contact the spa before trying again.");
  }
}
