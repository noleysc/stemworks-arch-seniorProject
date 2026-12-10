/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { NextRequest } from "next/server";

import { parseSessionCookie, sessionCookieOptions } from "@/lib/auth/session";
import { middleware } from "@/middleware";
import {
  demoLoginAllowed,
  membershipForEmail,
  parseStaffMemberships,
  sessionFromMembership,
  staffAuthRequired,
} from "@/lib/auth/staff-memberships";

const KEYS = ["STAFF_AUTH_REQUIRED", "ALLOW_DEMO_LOGIN", "STAFF_MEMBERSHIPS", "STAFF_SESSION_SECRET"] as const;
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

test("staff-only desks require a valid signed session and leave guest checkout public", () => {
  process.env.STAFF_AUTH_REQUIRED = "true";
  process.env.ALLOW_DEMO_LOGIN = "false";
  process.env.STAFF_SESSION_SECRET = "test-only-staff-session-secret";
  const email = "morgan@example.com";
  process.env.STAFF_MEMBERSHIPS = JSON.stringify({ [email]: { venture: "pampered_soul", role: "owner" } });
  const membership = membershipForEmail(email);
  assert.ok(membership);
  const state = sessionFromMembership(membership);
  const cookie = sessionCookieOptions({ ...state, staffEmail: email });
  assert.equal(cookie.httpOnly, true);
  assert.deepEqual(parseSessionCookie(cookie.value), { ...state, staffEmail: email });
  assert.equal(parseSessionCookie(JSON.stringify(state)).signedIn, false);
  assert.equal(parseSessionCookie(cookie.value.replace("pampered_soul", "luminary")).signedIn, false);

  function visit(path: string, method: string, value?: string) {
    const headers = value ? { cookie: `${cookie.name}=${encodeURIComponent(value)}` } : undefined;
    return middleware(new NextRequest(`http://localhost${path}`, { method, headers }));
  }
  assert.equal(visit("/api/experiences/appointments", "GET", JSON.stringify(state)).status, 401);
  assert.equal(visit("/api/experiences/appointments", "GET", cookie.value).headers.get("x-middleware-next"), "1");
  assert.equal(visit("/api/jade/orders", "GET", cookie.value).status, 403);
  assert.equal(visit("/api/experiences/events/public-event/rsvp", "POST").headers.get("x-middleware-next"), "1");

  process.env.STAFF_MEMBERSHIPS = "{}";
  assert.equal(parseSessionCookie(cookie.value).signedIn, false);
});
