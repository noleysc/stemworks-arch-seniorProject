/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/experiences/api-error";
import { requireEventDesk } from "@/lib/experiences/event-scope";

import { listCrmContacts } from "@/lib/experiences/crm";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { desk } = await requireEventDesk(request);
    const { searchParams } = new URL(request.url);
    const businessKey = searchParams.get("business") ?? undefined;
    const contacts = await listCrmContacts(businessKey || undefined, desk);
    return NextResponse.json({ contacts });
  } catch (error) {
    return errorResponse(error, "We couldn’t load your contacts. Please try again.");
  }
}
