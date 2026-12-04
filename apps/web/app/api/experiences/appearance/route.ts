/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { NextResponse } from "next/server";

import { getDemoSession } from "@/lib/auth/session";
import { errorResponse } from "@/lib/experiences/api-error";
import {
  getSpaAppearance,
  requireOwnerAppearanceAccess,
  resetSpaAppearance,
  updateSpaAppearance,
} from "@/lib/experiences/appearance";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const appearance = await getSpaAppearance();
    return NextResponse.json({ appearance });
  } catch (error) {
    return errorResponse(error, "We couldn’t load the appearance. Please try again.");
  }
}

export async function PATCH(request: Request) {
  try {
    const session = getDemoSession();
    requireOwnerAppearanceAccess(session.signedIn && session.definition.canEditInvites);
    const body = await request.json();
    const appearance = await updateSpaAppearance(body);
    return NextResponse.json({ appearance });
  } catch (error) {
    return errorResponse(error, "We couldn’t save the appearance. Please try again.");
  }
}

export async function DELETE() {
  try {
    const session = getDemoSession();
    requireOwnerAppearanceAccess(session.signedIn && session.definition.canEditInvites);
    const appearance = await resetSpaAppearance();
    return NextResponse.json({ appearance });
  } catch (error) {
    return errorResponse(error, "We couldn’t reset the appearance. Please try again.");
  }
}
