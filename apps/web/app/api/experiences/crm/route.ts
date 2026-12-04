/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/experiences/api-error";
import { requireEventOperator } from "@/lib/experiences/messaging-auth";

import { listCrmContacts } from "@/lib/experiences/crm";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requireEventOperator();
    const { searchParams } = new URL(request.url);
    const businessKey = searchParams.get("business") ?? undefined;
    const contacts = await listCrmContacts(businessKey || undefined);
    return NextResponse.json({ contacts });
  } catch (error) {
    return errorResponse(error, "We couldn’t load your contacts. Please try again.");
  }
}
