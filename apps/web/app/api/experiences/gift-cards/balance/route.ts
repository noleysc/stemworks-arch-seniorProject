/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { NextResponse } from "next/server";

import { errorResponse } from "@/lib/experiences/api-error";
import { giftBalance } from "@/lib/experiences/gift-cards";

export const dynamic = "force-dynamic";

/** Public balance check. POST keeps the code out of URLs, logs, and browser history. */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const gift = await giftBalance(typeof body?.code === "string" ? body.code : "");
    return NextResponse.json({ gift }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error, "We couldn’t check that gift code. Please try again.");
  }
}
