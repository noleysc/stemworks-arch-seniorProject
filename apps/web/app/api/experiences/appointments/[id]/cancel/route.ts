/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { NextResponse } from "next/server";

import { getDemoSession } from "@/lib/auth/session";
import { errorResponse } from "@/lib/experiences/api-error";
import { cancelServiceAppointment } from "@/lib/experiences/appointments";
import { PublicError } from "@/lib/experiences/errors";

export const dynamic = "force-dynamic";

export async function POST(_request: Request, context: { params: { id: string } }) {
  try {
    const session = getDemoSession();
    const staff =
      session.signedIn &&
      session.definition.canOperateDesk &&
      (session.appOwner || session.activeVenture === "pampered_soul");
    if (!staff) throw new PublicError("Only spa staff can cancel a booking.", 403);
    const appointment = await cancelServiceAppointment(context.params.id);
    return NextResponse.json({ appointment });
  } catch (error) {
    return errorResponse(error, "We couldn’t cancel this booking. Please try again.");
  }
}
