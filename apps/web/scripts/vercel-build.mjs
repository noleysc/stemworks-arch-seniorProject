/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
require("./ensure-prisma-env.mjs");

function run(command, args) {
  const result = spawnSync(command, args, {
    stdio: "inherit",
    env: process.env,
    shell: process.platform === "win32",
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

run("npx", ["prisma", "generate"]);

// Hosted builds have real DATABASE_URL / DIRECT_URL; sync schema before Next build.
if (process.env.VERCEL === "1") {
  console.log("Vercel build: running prisma db push against hosted Postgres…");
  run("npx", ["prisma", "db", "push", "--skip-generate"]);
}

run("npx", ["next", "build"]);
