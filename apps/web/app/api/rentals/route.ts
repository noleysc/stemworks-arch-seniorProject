/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { NextResponse } from "next/server";

import { loadRentalAggregate } from "@/lib/rentals";
import { canOperateVenture, readSessionFromRequest } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = readSessionFromRequest(request);
  if (!canOperateVenture(session, "luminary")) return NextResponse.json({ error: "Luminary desk access is required." }, { status: 403 });
  const aggregate = await loadRentalAggregate();
  if (session.role === "employee" && !session.appOwner) {
    return NextResponse.json({
      ...aggregate,
      rentals: { openCount: aggregate.rentals.openCount },
      sources: aggregate.sources.map(({ key, label, importShape, openCount }) => ({ key, label, importShape, openCount })),
    });
  }
  return NextResponse.json(aggregate);
}
