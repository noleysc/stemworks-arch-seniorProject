/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
  demoLoginAllowed,
  membershipForEmail,
  parseStaffMemberships,
  sessionFromMembership,
  staffAuthRequired,
} from "@/lib/auth/staff-memberships";

const KEYS = ["STAFF_AUTH_REQUIRED", "ALLOW_DEMO_LOGIN", "STAFF_MEMBERSHIPS"] as const;
const saved = Object.fromEntries(KEYS.map((key) => [key, process.env[key]])) as Record<(typeof KEYS)[number], string | undefined>;

afterEach(() => {
  for (const key of KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
});

test("staffAuthRequired and demoLoginAllowed respect env flags", () => {
  delete process.env.STAFF_AUTH_REQUIRED;
  delete process.env.ALLOW_DEMO_LOGIN;
  assert.equal(staffAuthRequired(), false);
  assert.equal(demoLoginAllowed(), true);

  process.env.STAFF_AUTH_REQUIRED = "true";
  assert.equal(staffAuthRequired(), true);
  assert.equal(demoLoginAllowed(), false);

  process.env.ALLOW_DEMO_LOGIN = "true";
  assert.equal(demoLoginAllowed(), true);
});

test("parseStaffMemberships maps emails to venture roles and app owners", () => {
  const map = parseStaffMemberships(
    JSON.stringify({
      " Owner@Example.com ": { appOwner: true, activeVenture: "luminary" },
      "morgan@pampered.soul": { venture: "pampered_soul", role: "owner" },
      "bad@example.com": { venture: "nope", role: "owner" },
      "also-bad@example.com": { role: "owner" },
    }),
  );
  assert.deepEqual(map["owner@example.com"], { appOwner: true, activeVenture: "luminary" });
  assert.deepEqual(map["morgan@pampered.soul"], {
    appOwner: false,
    venture: "pampered_soul",
    role: "owner",
  });
  assert.equal(map["bad@example.com"], undefined);
  assert.equal(map["also-bad@example.com"], undefined);
});

test("membershipForEmail and sessionFromMembership build desk sessions", () => {
  process.env.STAFF_MEMBERSHIPS = JSON.stringify({
    "morgan@example.com": { venture: "pampered_soul", role: "owner" },
    "ops@stemworks.test": { appOwner: true },
  });
  const morgan = membershipForEmail("Morgan@Example.com");
  assert.ok(morgan);
  assert.deepEqual(sessionFromMembership(morgan!), {
    signedIn: true,
    appOwner: false,
    activeVenture: "pampered_soul",
    role: "owner",
  });
  const owner = membershipForEmail("ops@stemworks.test");
  assert.ok(owner);
  assert.deepEqual(sessionFromMembership(owner!), {
    signedIn: true,
    appOwner: true,
    activeVenture: "pampered_soul",
    role: "owner",
  });
  assert.equal(membershipForEmail("missing@example.com"), null);
});
