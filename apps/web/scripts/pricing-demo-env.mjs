/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";

export function pricingDemoEnvironment() {
  if (existsSync(".env.local")) loadEnvFile(".env.local");
  if (existsSync(".env")) loadEnvFile(".env");
  const url = new URL(process.env.STEMWORKS_DEMO_DATABASE_URL ?? "about:blank");
  if (!["postgresql:", "postgres:"].includes(url.protocol) ||
      !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
      url.pathname !== "/stemworks_pricing_demo" || process.env.VERCEL === "1") {
    throw new Error("Set STEMWORKS_DEMO_DATABASE_URL to the isolated local stemworks_pricing_demo PostgreSQL database.");
  }
  const shell = new URL(url);
  shell.pathname = "/stemworks_pricing_demo_shell";
  shell.searchParams.delete("schema");
  return {
    ...process.env,
    DATABASE_URL: shell.href,
    DIRECT_URL: shell.href,
    STEMWORKS_PRICING_FINANCE_ENABLED: "false",
    STEMWORKS_DEMO_DATABASE_URL: url.href,
  };
}
