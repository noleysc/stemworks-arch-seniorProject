/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { PrismaClient } from "@prisma/client";

import { databaseLooksLikePostgres, getDatabaseUrl, getDirectUrl, isVercelRuntime } from "@/lib/runtime-env";

const databaseUrl = getDatabaseUrl();
const directUrl = getDirectUrl();

if (!databaseUrl) {
  throw new Error(
    "DATABASE_URL is required. On Vercel use the Supabase Transaction pooler URI; locally use a Postgres URL (see apps/web/.env.example).",
  );
}

if (!directUrl) {
  throw new Error(
    "DIRECT_URL is required. On Vercel use the Supabase Session pooler or direct URI; locally it can match DATABASE_URL.",
  );
}

if (isVercelRuntime() && !databaseLooksLikePostgres(databaseUrl)) {
  throw new Error("Vercel deployments require a Postgres DATABASE_URL (Supabase pooler), not SQLite.");
}

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
