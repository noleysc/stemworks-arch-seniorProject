/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { pricingFinanceDatabaseUrl } from "../lib/demo/database-url.mjs";

const url = pricingFinanceDatabaseUrl(process.env.DIRECT_URL);
if (url.port === "6543" || url.searchParams.get("pgbouncer") === "true") {
  throw new Error("Set DIRECT_URL to a direct or session pooler connection before running this migration.");
}

const prisma = createRequire(import.meta.url).resolve("prisma/build/index.js");
const result = spawnSync(process.execPath, [prisma, "migrate", "deploy", "--schema", "prisma/pricing-finance/schema.prisma"], {
  env: { ...process.env, STEMWORKS_DEMO_DATABASE_URL: url.href },
  stdio: "inherit",
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
