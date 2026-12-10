/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import { emailConfig } from "@/lib/experiences/messaging-config";

const KEYS = [
  "MESSAGING_EMAIL_PROVIDER",
  "MESSAGING_PUBLIC_URL",
  "MESSAGING_JOB_SECRET",
  "MESSAGING_UNSUBSCRIBE_SECRET",
  "MESSAGING_FROM_EMAIL",
  "RESEND_API_KEY",
  "GMAIL_SMTP_USER",
  "GMAIL_SMTP_APP_PASSWORD",
] as const;

const saved = Object.fromEntries(KEYS.map((key) => [key, process.env[key]])) as Record<(typeof KEYS)[number], string | undefined>;

afterEach(() => {
  for (const key of KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
});

test("demo messaging provider enables the queue without SMTP credentials", () => {
  process.env.MESSAGING_EMAIL_PROVIDER = "demo";
  process.env.MESSAGING_PUBLIC_URL = "https://stemworks-arch-senior-project.vercel.app";
  process.env.MESSAGING_JOB_SECRET = "job-secret-value";
  process.env.MESSAGING_UNSUBSCRIBE_SECRET = "unsub-secret-value";
  delete process.env.MESSAGING_FROM_EMAIL;
  delete process.env.RESEND_API_KEY;
  delete process.env.GMAIL_SMTP_USER;
  delete process.env.GMAIL_SMTP_APP_PASSWORD;

  const config = emailConfig();
  assert.ok(config);
  assert.equal(config?.provider, "demo");
  assert.equal(config?.from, "demo@stemworks.local");
  assert.equal(config?.origin, "https://stemworks-arch-senior-project.vercel.app");
});
