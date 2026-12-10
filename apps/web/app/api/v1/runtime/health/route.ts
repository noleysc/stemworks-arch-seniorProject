/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { NextResponse } from "next/server";

import { runtimeKeyStatus } from "@/lib/runtime-env";
import {
  getSupabaseAnonKey,
  getSupabaseServiceRoleKey,
  getSupabaseUrl,
} from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

/** Reports which hosted keys are present (never returns secret values). */
export async function GET() {
  const status = runtimeKeyStatus({
    supabaseUrl: getSupabaseUrl(),
    supabaseAnon: getSupabaseAnonKey(),
    supabaseService: getSupabaseServiceRoleKey(),
  });

  const readyForHostedDemo =
    status.database === "postgres" &&
    status.directUrl &&
    status.supabaseUrl &&
    status.supabaseAnon &&
    status.supabaseService &&
    status.stripeSecret &&
    status.stripePublishable;

  return NextResponse.json({
    ok: readyForHostedDemo,
    readyForHostedDemo,
    keys: status,
    detail: readyForHostedDemo
      ? "Database, Supabase, and Stripe keys are present for the hosted demo."
      : "One or more hosted keys are missing. Check Vercel env vars and redeploy.",
  });
}
