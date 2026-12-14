/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

/** @param {string | undefined} connectionString */
export function isLocalPostgres(connectionString) {
  if (!connectionString || !URL.canParse(connectionString.trim())) return false;
  const url = new URL(connectionString.trim());
  return ["postgresql:", "postgres:"].includes(url.protocol) &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
}

/** @param {string | undefined} connectionString */
export function pricingFinanceDatabaseUrl(connectionString) {
  const url = new URL(connectionString?.trim() || "about:blank");
  if (!["postgresql:", "postgres:"].includes(url.protocol) || !url.hostname || url.pathname.length < 2) {
    throw new Error("Pricing and finance require a PostgreSQL connection URL.");
  }
  url.searchParams.set("schema", "stemworks_pricing_finance");
  return url;
}
