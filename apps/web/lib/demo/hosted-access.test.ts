/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import assert from "node:assert/strict";
import { test } from "node:test";
import { sessionCookieOptions } from "@/lib/auth/session";
import { pricingFinanceDatabaseUrl } from "./database-url.mjs";
import { demoEndpoint } from "./server";

test("hosted pricing and finance require both the deployment switch and a signed email session", async () => {
  const env = process.env;
  const session = { signedIn: true, appOwner: false, activeVenture: "diaz_ventures", role: "owner" } as const;
  process.env = {
    ...env,
    VERCEL: "1",
    STEMWORKS_DEMO_DATABASE_URL: "postgresql://localhost/stemworks_pricing_demo",
    STEMWORKS_PRICING_FINANCE_ENABLED: "false",
    ALLOW_DEMO_LOGIN: "true",
    STAFF_SESSION_SECRET: "test-only-secret",
    STAFF_MEMBERSHIPS: JSON.stringify({ "owner@example.com": { venture: session.activeVenture, role: session.role } }),
  };
  const endpoint = (staffEmail?: string) => {
    const { name, value } = sessionCookieOptions({ ...session, staffEmail });
    return demoEndpoint(new Request("http://localhost/api/v1/financial/overview", {
      headers: { cookie: `${name}=${encodeURIComponent(value)}` },
    }), async (account) => ({ email: account.staffEmail }));
  };
  try {
    assert.equal((await endpoint("owner@example.com")).status, 404);
    process.env.STEMWORKS_PRICING_FINANCE_ENABLED = "true";
    assert.equal((await endpoint()).status, 401);
    const response = await endpoint("owner@example.com");
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { email: "owner@example.com" });
  } finally {
    process.env = env;
  }
});

test("the hosted connection uses the pricing and finance schema and keeps pooler options", () => {
  const url = pricingFinanceDatabaseUrl("postgresql://localhost:6543/stemworks?schema=public&pgbouncer=true");
  assert.equal(url.pathname, "/stemworks");
  assert.equal(url.searchParams.get("schema"), "stemworks_pricing_finance");
  assert.equal(url.searchParams.get("pgbouncer"), "true");
});
