/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { loadEnvFile } from "node:process";

if (existsSync(".env.local")) loadEnvFile(".env.local");
if (existsSync(".env")) loadEnvFile(".env");

const url = new URL(process.env.STEMWORKS_DEMO_DATABASE_URL ?? "about:blank");
if (!["postgresql:", "postgres:"].includes(url.protocol) ||
    !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
    url.pathname !== "/stemworks_pricing_demo" || process.env.VERCEL === "1") {
  throw new Error("Set STEMWORKS_DEMO_DATABASE_URL to the isolated local stemworks_pricing_demo PostgreSQL database.");
}

const prisma = createRequire(import.meta.url).resolve("prisma/build/index.js");
function run(args) {
  const result = spawnSync(process.execPath, [prisma, ...args, "--schema", "prisma/demo.prisma"], { stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run(["db", "push"]);
