/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

/**
 * Prisma requires DIRECT_URL when the schema declares directUrl.
 * On Vercel, if only DATABASE_URL is set, reuse it for generate/build.
 * Dummy URLs keep `prisma generate` alive when neither is present yet.
 */
const placeholder = "postgresql://build:build@127.0.0.1:5432/build?schema=public";

if (!process.env.DATABASE_URL?.trim()) {
  process.env.DATABASE_URL = placeholder;
}
if (!process.env.DIRECT_URL?.trim()) {
  process.env.DIRECT_URL = process.env.DATABASE_URL;
}
