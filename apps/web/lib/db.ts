/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { PrismaClient } from "@prisma/client";

import {
  databaseLooksLikePostgres,
  getDatabaseUrl,
  getDirectUrl,
  isVercelRuntime,
} from "@/lib/runtime-env";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function assertDatabaseEnv() {
  const databaseUrl = getDatabaseUrl();
  const directUrl = getDirectUrl() || databaseUrl;

  if (!databaseUrl) {
    throw new Error(
      "DATABASE_URL is required. On Vercel use the Supabase Transaction pooler URI; locally use a Postgres URL (see apps/web/.env.example).",
    );
  }

  if (!getDirectUrl()) {
    // Prefer an explicit DIRECT_URL, but allow DATABASE_URL alone for simple local Postgres.
    process.env.DIRECT_URL = directUrl;
  }

  if (isVercelRuntime() && !databaseLooksLikePostgres(databaseUrl)) {
    throw new Error(
      "Vercel deployments require a Postgres DATABASE_URL (Supabase pooler), not SQLite.",
    );
  }
}

function createPrismaClient() {
  assertDatabaseEnv();
  return new PrismaClient();
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
