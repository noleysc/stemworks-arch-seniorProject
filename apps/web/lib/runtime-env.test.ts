/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import assert from "node:assert/strict";
import { test } from "node:test";

import {
  databaseLooksLikePostgres,
  runtimeKeyStatus,
} from "@/lib/runtime-env";

test("databaseLooksLikePostgres recognizes pooler URIs", () => {
  assert.equal(
    databaseLooksLikePostgres(
      "postgresql://postgres.ref:pass@aws-0-us-east-1.pooler.supabase.com:6543/postgres?pgbouncer=true",
    ),
    true,
  );
  assert.equal(databaseLooksLikePostgres("file:./dev.db"), false);
});

test("runtimeKeyStatus reports stripe demo vs configured without leaking secrets", () => {
  const previousSecret = process.env.STRIPE_SECRET_KEY;
  const previousPublishable = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
  try {
    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
    const demo = runtimeKeyStatus({
      supabaseUrl: "https://example.supabase.co",
      supabaseAnon: "anon",
      supabaseService: "service",
    });
    assert.equal(demo.paymentMode, "demo");
    assert.equal(demo.stripeSecret, false);

    process.env.STRIPE_SECRET_KEY = "sk_test_example";
    process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY = "pk_test_example";
    const stripe = runtimeKeyStatus({
      supabaseUrl: "https://example.supabase.co",
      supabaseAnon: "anon",
      supabaseService: "service",
    });
    assert.equal(stripe.paymentMode, "stripe");
    assert.equal(stripe.stripeSecret, true);
    assert.equal(stripe.stripePublishable, true);
    assert.ok(!JSON.stringify(stripe).includes("sk_test_example"));
  } finally {
    if (previousSecret === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = previousSecret;
    if (previousPublishable === undefined) {
      delete process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
    } else {
      process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY = previousPublishable;
    }
  }
});
