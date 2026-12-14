/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { pricingDemoEnvironment } from "./pricing-demo-env.mjs";

const prisma = createRequire(import.meta.url).resolve("prisma/build/index.js");
const env = pricingDemoEnvironment();
function run(args, schema = "prisma/demo.prisma") {
  const result = spawnSync(process.execPath, [prisma, ...args, "--schema", schema], { stdio: "inherit", env });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run(["db", "push"]);
run(["db", "execute", "--file", "prisma/demo-ledger-guards.sql"]);
run(["db", "push", "--skip-generate"], "prisma/schema.prisma");
