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

test("staff-only desks require a valid signed session and leave guest checkout public", async () => {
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
  assert.equal((await visit("/api/experiences/appointments", "GET", JSON.stringify(state))).status, 401);
  assert.equal((await visit("/api/experiences/appointments", "GET", cookie.value)).headers.get("x-middleware-next"), "1");
  assert.equal((await visit("/api/jade/orders", "GET", cookie.value)).status, 403);
  assert.equal((await visit("/api/experiences/events/public-event/rsvp", "POST")).headers.get("x-middleware-next"), "1");

  process.env.STAFF_MEMBERSHIPS = "{}";
  assert.equal(parseSessionCookie(cookie.value).signedIn, false);
});

test("managed desk sessions require a current version and an active membership", async (context) => {
  const id = "2076618c-61c7-4b77-95dd-145829ee2301";
  const env = process.env;
  process.env = {
    ...env, STAFF_AUTH_REQUIRED: "true", ALLOW_DEMO_LOGIN: "false", STAFF_SESSION_SECRET: "test-secret",
    NEXT_PUBLIC_SUPABASE_URL: "https://supabase.example.com", SUPABASE_SERVICE_ROLE_KEY: "test-service-key",
  };
  let status = "active";
  let liveSessionVersion = 1;
  context.mock.method(globalThis, "fetch", async () =>
    Response.json([{ auth_id: id, status, session_version: liveSessionVersion }]));
  try {
    const sessionHeaders = (sessionVersion: number) => {
      const cookie = sessionCookieOptions({
        signedIn: true, appOwner: false, role: "manager", activeVenture: "diaz_ventures",
        staffEmail: "manager@example.com", staffId: id, sessionVersion,
      });
      return { cookie: `${cookie.name}=${encodeURIComponent(cookie.value)}` };
    };

    const ordersUrl = "http://localhost/api/jade/orders";
    const originalHeaders = sessionHeaders(liveSessionVersion);
    assert.equal((await middleware(new NextRequest(ordersUrl, { headers: originalHeaders }))).headers.get("x-middleware-next"), "1");

    liveSessionVersion += 1;
    assert.equal((await middleware(new NextRequest(ordersUrl, { headers: originalHeaders }))).status, 401);
    const headers = sessionHeaders(liveSessionVersion);
    assert.equal((await middleware(new NextRequest(ordersUrl, { headers }))).headers.get("x-middleware-next"), "1");

    status = "revoked";
    assert.equal((await middleware(new NextRequest(ordersUrl, { headers }))).status, 401);
    assert.equal((await middleware(new NextRequest("http://localhost/jade", { headers }))).headers.get("location"), "http://localhost/login?logout=1");
  } finally {
    process.env = env;
  }
});
