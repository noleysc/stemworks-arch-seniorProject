/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { NextResponse } from "next/server";

import { errorResponse } from "@/lib/experiences/api-error";
import { requireGiftStaff } from "@/lib/experiences/gift-card-access";
import { issueGift, listGifts } from "@/lib/experiences/gift-cards";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    requireGiftStaff(request);
    const gifts = await listGifts({ query: new URL(request.url).searchParams.get("q") });
    return NextResponse.json({ gifts });
  } catch (error) {
    return errorResponse(error, "We couldn’t load gift cards. Please try again.");
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { actor } = requireGiftStaff(request, { money: body?.source === "complimentary" });
    const issued = await issueGift(body, actor);
    return NextResponse.json(issued, { status: 201 });
  } catch (error) {
    return errorResponse(error, "We couldn’t issue that gift. Check the gift list before trying again.");
  }
}
