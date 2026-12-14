/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { isLocalPostgres } from "../lib/demo/database-url.mjs";

const require = createRequire(import.meta.url);
const { loadEnvConfig } = require("@next/env");
const nextEnv = { ...process.env };
const { combinedEnv } = loadEnvConfig(process.cwd(), true);
const databaseUrl = combinedEnv.DATABASE_URL;

if (isLocalPostgres(databaseUrl)) {
  const script = fileURLToPath(new URL("./migrate-pricing-finance.mjs", import.meta.url));
  const migration = spawnSync(process.execPath, [script], {
    env: { ...combinedEnv, DIRECT_URL: databaseUrl },
    stdio: "inherit",
  });
  if (migration.error) throw migration.error;
  if (migration.status !== 0) process.exit(migration.status ?? 1);
}

const next = require.resolve("next/dist/bin/next");
const child = spawn(process.execPath, [next, "dev", "-H", "0.0.0.0", "-p", "43123", ...process.argv.slice(2)], {
  env: nextEnv,
  stdio: "inherit",
});
child.on("exit", (code) => { process.exitCode = code ?? 1; });
child.on("error", (error) => { console.error(error.message); process.exitCode = 1; });
