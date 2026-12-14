/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

/** @param {string | undefined} connectionString */
export function pricingFinanceDatabaseUrl(connectionString) {
  const url = new URL(connectionString?.trim() || "about:blank");
  if (!["postgresql:", "postgres:"].includes(url.protocol) || !url.hostname || url.pathname.length < 2) {
    throw new Error("Pricing and finance require a PostgreSQL connection URL.");
  }
  url.searchParams.set("schema", "stemworks_pricing_finance");
  return url;
}
