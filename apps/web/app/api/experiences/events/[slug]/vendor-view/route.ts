/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/experiences/api-error";
import { PublicError } from "@/lib/experiences/errors";
import { requireVendorBusiness } from "@/lib/experiences/messaging-auth";
import { deskFromRequest, eventRequestSession } from "@/lib/experiences/event-scope";

import { vendorGuestView } from "@/lib/experiences/crm";
import { getEventBySlug } from "@/lib/experiences/events";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: { slug: string } }) {
  try {
    const { searchParams } = new URL(request.url);
    const businessKey = searchParams.get("business");
    if (!businessKey) {
      throw new PublicError("Choose a participating business to view its guest list.");
    }
    const desk = deskFromRequest(request);
    const session = eventRequestSession(request);
    if (!session.signedIn || (!session.appOwner && (
      session.activeVenture !== (desk === "jade" ? "diaz_ventures" : "pampered_soul") ||
      (session.role !== "vendor" && session.role !== "owner")
    ))) throw new PublicError("Sign in to the correct event desk first.", 403);
    const access = await requireVendorBusiness(businessKey, desk);
    const event = await getEventBySlug(context.params.slug, desk);
    if (!event) throw new PublicError("That event could not be found. Check the link and try again.", 404);
    const guests = await vendorGuestView(event.id, access.businessKey, access);
    return NextResponse.json({ event: { id: event.id, title: event.title, slug: event.slug }, guests });
  } catch (error) {
    return errorResponse(error, "We couldn’t load that business’s guest list. Please try again.");
  }
}
