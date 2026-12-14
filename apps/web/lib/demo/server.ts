/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { Prisma, PrismaClient } from "@/generated/demo-client";
import { readSessionFromRequest, type DemoSessionState } from "@/lib/auth/session";
import { getVenture } from "@/lib/auth/ventures";
import { ZodError } from "zod";
import { pricingFinanceDatabaseUrl } from "./database-url.mjs";

export class DemoError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

function hostedPricingFinanceEnabled() {
  return process.env.STEMWORKS_PRICING_FINANCE_ENABLED === "true";
}

export function pricingFinanceEnabled() {
  return hostedPricingFinanceEnabled() ||
    (process.env.VERCEL !== "1" && Boolean(process.env.STEMWORKS_DEMO_DATABASE_URL));
}

export function hasPricingFinanceSession(session: DemoSessionState) {
  return session.signedIn && (!hostedPricingFinanceEnabled() || Boolean(session.staffEmail));
}

let client: PrismaClient | undefined;
export function demoDatabase() {
  if (!pricingFinanceEnabled()) throw new DemoError("Pricing and finance are disabled.", 404);
  if (client) return client;

  if (hostedPricingFinanceEnabled()) {
    const url = pricingFinanceDatabaseUrl(process.env.DATABASE_URL);
    if (process.env.VERCEL === "1") url.searchParams.set("sslmode", "require");
    client = new PrismaClient({ datasourceUrl: url.href });
  } else {
    const url = new URL(process.env.STEMWORKS_DEMO_DATABASE_URL!);
    if (!["postgresql:", "postgres:"].includes(url.protocol) ||
        !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
        url.pathname !== "/stemworks_pricing_demo") {
      throw new DemoError("The demo requires a local stemworks_pricing_demo database.", 503);
    }
    client = new PrismaClient({ datasourceUrl: url.href });
  }
  return client;
}

export async function demoTransaction<T>(work: (tx: Prisma.TransactionClient) => Promise<T>) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await demoDatabase().$transaction(work, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      // Some concurrent upserts surface a unique constraint rather than a serialization error.
      if (attempt >= 3 || !(error instanceof Prisma.PrismaClientKnownRequestError) ||
          !["P2034", "P2002"].includes(error.code)) throw error;
    }
  }
}

export function requirePlatformOwner(session: DemoSessionState) {
  if (!session.signedIn) throw new DemoError("Sign in to continue.", 401);
  if (!session.appOwner) throw new DemoError("Only Stemworks app owners can manage platform pricing.", 403);
  return session.staffEmail ?? "demo:app-owner";
}

export function requireAccountOwner(session: DemoSessionState) {
  if (!session.signedIn) throw new DemoError("Sign in to continue.", 401);
  if (session.appOwner || session.role !== "owner") throw new DemoError("Sign in as the customer account owner.", 403);
}

export function customerActor(session: DemoSessionState) {
  return session.staffEmail ?? `demo:${session.role}`;
}

export function accountName(session: DemoSessionState) {
  return getVenture(session.activeVenture).name;
}

export async function demoEndpoint<T>(
  request: Request,
  handler: (session: DemoSessionState) => Promise<T>,
) {
  try {
    if (!pricingFinanceEnabled()) throw new DemoError("Pricing and finance are disabled.", 404);
    const origin = request.headers.get("origin");
    if (request.method !== "GET" && (request.headers.get("sec-fetch-site") === "cross-site" ||
        (origin && new URL(origin).host !== (request.headers.get("host") ?? new URL(request.url).host)))) {
      throw new DemoError("Send changes from the Stemworks app.", 403);
    }
    const session = readSessionFromRequest(request);
    if (!hasPricingFinanceSession(session)) throw new DemoError("Sign in to continue.", 401);
    return Response.json(await handler(session), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof ZodError) return publicError(error.issues[0]?.message ?? "Invalid input.", 400);
    if (error instanceof DemoError) {
      if (error.status === 401 || error.status === 403) {
        console.warn("Pricing/finance authorization denied", request.method, error.status);
      }
      return publicError(error.message, error.status);
    }
    if (error instanceof SyntaxError) return publicError("Send a valid JSON request.", 400);
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return publicError("That identifier is already in use.", 409);
    }
    console.error("Pricing/finance request failed", error instanceof Prisma.PrismaClientKnownRequestError ? error.code : error instanceof Error ? error.name : "unknown");
    return publicError("Pricing and finance could not complete that request.", 500);
  }
}

function publicError(message: string, status: number) {
  return Response.json({ publicError: true, error: message }, { status, headers: { "Cache-Control": "no-store" } });
}
