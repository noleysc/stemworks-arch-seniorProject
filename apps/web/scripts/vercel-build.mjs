/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
require("./ensure-prisma-env.mjs");

function run(command, args, env = process.env) {
  const result = spawnSync(command, args, {
    stdio: "inherit",
    env,
    shell: process.platform === "win32",
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function redactDatabaseUrl(url) {
  try {
    const parsed = new URL(url);
    // Keep username visible (e.g. postgres.ref) so pooler auth mistakes are obvious; never log the password.
    const user = parsed.username ? `${decodeURIComponent(parsed.username)}@` : "";
    return `${parsed.protocol}//${user}${parsed.host}${parsed.pathname}${parsed.search}`;
  } catch {
    return "(unparseable)";
  }
}

function withConnectTimeout(url) {
  if (!url) return url;
  try {
    const parsed = new URL(url);
    if (!parsed.searchParams.has("connect_timeout")) {
      parsed.searchParams.set("connect_timeout", "30");
    }
    return parsed.toString();
  } catch {
    return url;
  }
}

run("npx", ["prisma", "generate"]);

// Hosted builds have real DATABASE_URL / DIRECT_URL; sync schema before Next build.
if (process.env.VERCEL === "1") {
  const databaseUrl = withConnectTimeout(process.env.DATABASE_URL?.trim() ?? "");
  const directUrl = withConnectTimeout(
    process.env.DIRECT_URL?.trim() || databaseUrl,
  );

  console.log("Vercel build: running prisma db push against hosted Postgres…");
  console.log(`  DATABASE_URL host: ${redactDatabaseUrl(databaseUrl)}`);
  console.log(`  DIRECT_URL host:   ${redactDatabaseUrl(directUrl)}`);

  if (!databaseUrl || !/^postgres(ql)?:\/\//i.test(databaseUrl)) {
    console.error(
      "DATABASE_URL must be a Postgres URI on Vercel (Supabase pooler).",
    );
    process.exit(1);
  }

  const env = {
    ...process.env,
    DATABASE_URL: databaseUrl,
    DIRECT_URL: directUrl,
  };

  const result = spawnSync("npx", ["prisma", "db", "push", "--skip-generate"], {
    stdio: "inherit",
    env,
    shell: process.platform === "win32",
  });

  if (result.status !== 0) {
    console.error(`
prisma db push failed.

Check in Supabase + Vercel:
1. The Supabase project is not paused (Dashboard → Project).
2. DATABASE_URL is the Transaction pooler (:6543) with ?pgbouncer=true
3. DIRECT_URL is the Session pooler (:5432) or direct db host
4. Password matches Database Settings → Database password
5. Shared env vars are linked to stemworks-arch-senior-project
`);
    process.exit(result.status ?? 1);
  }
}

run("npx", ["next", "build"]);
