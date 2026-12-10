/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { NextResponse } from "next/server";

import { canOperateVenture, readSessionFromRequest } from "@/lib/auth/session";
import { staffAuthRequired } from "@/lib/auth/staff-memberships";
import { errorResponse } from "@/lib/experiences/api-error";
import { PublicError } from "@/lib/experiences/errors";
import {
  cancelAppointment,
  getAppointment,
  rescheduleAppointment,
  updateAppointment,
} from "@/lib/experiences/appointments";

export const dynamic = "force-dynamic";

type Context = { params: { id: string } };

export async function GET(_request: Request, context: Context) {
  try {
    const appointment = await getAppointment(context.params.id);
    return NextResponse.json({ appointment });
  } catch (error) {
    return errorResponse(error, "We couldn’t load that appointment. Please try again.");
  }
}

export async function PATCH(request: Request, context: Context) {
  try {
    let body = await request.json();
    if (staffAuthRequired() && !canOperateVenture(readSessionFromRequest(request), "pampered_soul")) {
      const action = body?.action;
      const code = typeof body?.confirmationCode === "string" ? body.confirmationCode.trim().toUpperCase() : "";
      if (!code || (action !== "reschedule" && action !== "cancel")) {
        throw new PublicError("Use your booking confirmation code to manage this appointment.", 403);
      }
      const appointment = await getAppointment(context.params.id);
      if (appointment.confirmationCode !== code) {
        throw new PublicError("The confirmation code does not match this appointment.", 403);
      }
      body = { action, appointmentOn: body.appointmentOn, startsAtLabel: body.startsAtLabel };
    }
    if (body?.action === "reschedule") {
      const appointment = await rescheduleAppointment(context.params.id, body);
      return NextResponse.json({ appointment });
    }
    if (body?.action === "cancel") {
      const appointment = await cancelAppointment(context.params.id);
      return NextResponse.json({ appointment });
    }
    const appointment = await updateAppointment(context.params.id, body);
    return NextResponse.json({ appointment });
  } catch (error) {
    return errorResponse(error, "We couldn’t update that appointment. Please try again.");
  }
}
