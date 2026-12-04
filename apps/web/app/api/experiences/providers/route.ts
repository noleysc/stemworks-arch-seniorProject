/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { NextResponse } from "next/server";

import { errorResponse } from "@/lib/experiences/api-error";
import { listProviders, upsertProvider } from "@/lib/experiences/providers";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const includeInactive = url.searchParams.get("includeInactive") === "1";
    const providers = await listProviders({ includeInactive });
    return NextResponse.json({ providers });
  } catch (error) {
    return errorResponse(error, "We couldn’t load therapists. Please try again.");
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const provider = await upsertProvider(body);
    return NextResponse.json({ provider }, { status: 201 });
  } catch (error) {
    return errorResponse(error, "We couldn’t save that therapist. Check the name and hours.");
  }
}
