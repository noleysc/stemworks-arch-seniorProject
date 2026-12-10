/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { NextResponse } from "next/server";

import { getDemoSession } from "@/lib/auth/session";
import { errorResponse } from "@/lib/experiences/api-error";
import { deskFromRequest, requireEventDesk } from "@/lib/experiences/event-scope";
import {
  getSpaAppearance,
  requireOwnerAppearanceAccess,
  resetSpaAppearance,
  updateSpaAppearance,
} from "@/lib/experiences/appearance";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const desk = deskFromRequest(request);
    const appearance = await getSpaAppearance(desk);
    return NextResponse.json({ appearance });
  } catch (error) {
    return errorResponse(error, "We couldn’t load the appearance. Please try again.");
  }
}

export async function PATCH(request: Request) {
  try {
    const desk = await ownerDesk(request);
    const body = await request.json();
    const appearance = await updateSpaAppearance(body, desk);
    return NextResponse.json({ appearance });
  } catch (error) {
    return errorResponse(error, "We couldn’t save the appearance. Please try again.");
  }
}

export async function DELETE(request: Request) {
  try {
    const desk = await ownerDesk(request);
    const appearance = await resetSpaAppearance(desk);
    return NextResponse.json({ appearance });
  } catch (error) {
    return errorResponse(error, "We couldn’t reset the appearance. Please try again.");
  }
}

async function ownerDesk(request: Request) {
  const desk = deskFromRequest(request);
  if (desk === "jade") return (await requireEventDesk(request)).desk;
  const session = getDemoSession();
  requireOwnerAppearanceAccess(session.signedIn && session.definition.canEditInvites);
  return desk;
}
