/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { NextResponse } from "next/server";

import { errorResponse } from "@/lib/experiences/api-error";
import { getAppointmentByConfirmationCode } from "@/lib/experiences/appointments";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const code = url.searchParams.get("code") ?? "";
    const appointment = await getAppointmentByConfirmationCode(code);
    return NextResponse.json({ appointment });
  } catch (error) {
    return errorResponse(error, "We couldn’t find that appointment. Check the confirmation code and try again.");
  }
}
