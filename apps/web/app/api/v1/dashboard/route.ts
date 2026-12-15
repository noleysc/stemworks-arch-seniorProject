/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { NextResponse } from "next/server";

import { composeDashboard } from "@/lib/dashboard/composer";
import { readSessionFromRequest } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const tenant = url.searchParams.get("tenant") ?? "luminary";
  const session = readSessionFromRequest(request);
  if (!session.signedIn) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
  if (!session.appOwner && (session.activeVenture !== tenant || !["owner", "manager"].includes(session.role))) {
    return NextResponse.json({ error: "A business owner or manager account is required." }, { status: 403 });
  }
  const venture = url.searchParams.get("venture") ?? undefined;
  const horizon = url.searchParams.get("horizon");
  const horizonDays = horizon === "12m" ? 365 : 90;

  const result = await composeDashboard({ tenantKey: tenant, venture, horizonDays });
  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json(result);
}
