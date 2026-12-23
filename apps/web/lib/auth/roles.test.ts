/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import assert from "node:assert/strict";
import { test } from "node:test";

import {
  appOwnerAllowsPath,
  getAppOwnerDefinition,
  getRole,
  homeForRole,
  isAppRole,
  isPublicPath,
  roleAllowsPath,
  usesAppShell,
} from "@/lib/auth/roles";
import { parseSessionCookie, sessionCookieOptions, validateStaffSession } from "@/lib/auth/session";
import { appOwnerViewVenture } from "@/lib/auth/ventures";

test("demo roles map to product language per venture", () => {
  assert.equal(isAppRole("owner"), true);
  assert.equal(isAppRole("employee"), true);
  assert.equal(isAppRole("customer"), true);
  assert.equal(isAppRole("vendor"), true);
  assert.equal(isAppRole("manager"), true);
  assert.equal(getRole("manager", "luminary").canSeeMoney, true);
  assert.equal(getRole("manager", "pampered_soul").canEditInvites, false);
  assert.equal(getRole("employee", "pampered_soul").canSeeMoney, false);
  assert.equal(getRole("owner", "luminary").canSeeMoney, true);
  assert.equal(getRole("owner", "luminary").persona, "Alex Rivera");
  assert.equal(getRole("owner", "pampered_soul").persona, "Morgan Spa");
  assert.equal(getRole("vendor", "diaz_ventures").persona, "Wax & Wick Supply");
  assert.equal(getAppOwnerDefinition("luminary").persona, "Stemworks Owner");
  assert.equal(homeForRole("customer", "pampered_soul"), "/portal?venture=pampered_soul");
  assert.equal(homeForRole("vendor", "luminary"), "/vendor?venture=luminary");
  assert.equal(homeForRole("employee", "diaz_ventures"), "/jade");
  assert.ok(
    getRole("employee", "diaz_ventures").nav.some((item) => item.href === "/jade/products"),
    "Jade employee shell nav includes Products",
  );
  assert.equal(getRole("employee", "pampered_soul").canEditInvites, false);
  assert.equal(getRole("owner", "pampered_soul").canEditInvites, true);
});

test("session cookie locks a venture role or grants app ownership", () => {
  assert.equal(parseSessionCookie(undefined).signedIn, false);

  const locked = parseSessionCookie(
    JSON.stringify({
      signedIn: true,
      appOwner: false,
      activeVenture: "diaz_ventures",
      role: "employee",
    }),
  );
  assert.equal(locked.signedIn, true);
  assert.equal(locked.appOwner, false);
  assert.equal(locked.activeVenture, "diaz_ventures");
  assert.equal(locked.role, "employee");

  const owner = parseSessionCookie(
    JSON.stringify({
      signedIn: true,
      appOwner: true,
      activeVenture: "luminary",
      role: "owner",
    }),
  );
  assert.equal(owner.appOwner, true);
  assert.equal(owner.role, "owner");

  // Legacy multi-role / bare-role cookies do not auto-login — show Sign in again
  const legacy = parseSessionCookie(
    JSON.stringify({
      activeVenture: "pampered_soul",
      roles: { luminary: "customer", diaz_ventures: "employee", pampered_soul: "vendor" },
    }),
  );
  assert.equal(legacy.signedIn, false);
  assert.equal(parseSessionCookie("owner").signedIn, false);
});

test("managed desk sessions require the current password session version", async () => {
  const previous = {
    secret: process.env.STAFF_SESSION_SECRET,
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    key: process.env.SUPABASE_SERVICE_ROLE_KEY,
    memberships: process.env.STAFF_MEMBERSHIPS,
    fetch: globalThis.fetch,
  };
  process.env.STAFF_SESSION_SECRET = "test-staff-session-secret";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role";
  process.env.STAFF_MEMBERSHIPS = JSON.stringify({
    "staff@example.com": { venture: "pampered_soul", role: "manager" },
  });
  try {
    const preVersionCookie = sessionCookieOptions({
      signedIn: true,
      appOwner: false,
      activeVenture: "pampered_soul",
      role: "manager",
      staffEmail: "staff@example.com",
      staffId: "auth-id",
    });
    assert.equal(parseSessionCookie(preVersionCookie.value).signedIn, false);

    const cookie = sessionCookieOptions({
      signedIn: true,
      appOwner: false,
      activeVenture: "pampered_soul",
      role: "manager",
      staffEmail: "staff@example.com",
      staffId: "auth-id",
      sessionVersion: 4,
    });
    const state = parseSessionCookie(cookie.value);
    globalThis.fetch = async () => new Response(JSON.stringify([{
      auth_id: "auth-id", status: "active", session_version: 4,
    }]), { status: 200 });
    assert.equal((await validateStaffSession(state)).signedIn, true);

    globalThis.fetch = async () => new Response(JSON.stringify([{
      auth_id: "auth-id", status: "active", session_version: 5,
    }]), { status: 200 });
    assert.equal((await validateStaffSession(state)).signedIn, false);
  } finally {
    if (previous.secret === undefined) delete process.env.STAFF_SESSION_SECRET;
    else process.env.STAFF_SESSION_SECRET = previous.secret;
    if (previous.url === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = previous.url;
    if (previous.key === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = previous.key;
    if (previous.memberships === undefined) delete process.env.STAFF_MEMBERSHIPS;
    else process.env.STAFF_MEMBERSHIPS = previous.memberships;
    globalThis.fetch = previous.fetch;
  }
});

test("the app owner command board follows the viewed venture", () => {
  const activeVenture = "pampered_soul";
  const jade = appOwnerViewVenture("/jade/events", activeVenture);
  const jadeBoard = getAppOwnerDefinition(jade).nav.at(-1);
  assert.equal(jadeBoard?.label, "Jade Command Board");
  assert.equal(jadeBoard?.href, "/dashboard?tenant=diaz_ventures");

  const luminary = appOwnerViewVenture("/dashboard", activeVenture, "luminary");
  const luminaryBoard = getAppOwnerDefinition(luminary).nav.at(-1);
  assert.equal(luminaryBoard?.label, "Luminary Command Board");
  assert.equal(luminaryBoard?.href, "/dashboard?tenant=luminary");

  assert.equal(appOwnerViewVenture("/thepamperedsoul", "luminary"), "pampered_soul");
  assert.equal(appOwnerViewVenture("/dashboard", activeVenture), activeVenture);
  assert.equal(appOwnerViewVenture("/dashboard", activeVenture, "unknown"), activeVenture);
  assert.equal(appOwnerViewVenture("/dashboard", activeVenture, ["luminary", "diaz_ventures"]), activeVenture);
});

test("path gates lock venture roles and open all desks for app ownership", () => {
  assert.equal(usesAppShell("/"), false);
  assert.equal(usesAppShell("/e/consent-test-night"), false);
  assert.equal(usesAppShell("/book"), false);
  assert.equal(usesAppShell("/gift"), false);
  assert.equal(usesAppShell("/thepamperedsoul/gift-cards"), true);
  assert.equal(usesAppShell("/dashboard"), true);
  assert.equal(isPublicPath("/"), true);
  assert.equal(isPublicPath("/gift"), true);
  assert.equal(isPublicPath("/thepamperedsoul/gift-cards"), false);
  assert.equal(roleAllowsPath("customer", "/gift", "pampered_soul"), true);
  assert.equal(roleAllowsPath("customer", "/gift", "luminary"), false);
  assert.equal(roleAllowsPath("customer", "/thepamperedsoul/gift-cards", "pampered_soul"), false);
  assert.equal(roleAllowsPath("employee", "/thepamperedsoul/gift-cards", "pampered_soul"), true);
  assert.equal(isPublicPath("/luminary"), false);

  assert.equal(roleAllowsPath("customer", "/portal", "pampered_soul"), true);
  assert.equal(roleAllowsPath("customer", "/thepamperedsoul", "pampered_soul"), false);
  assert.equal(roleAllowsPath("vendor", "/vendor", "luminary"), true);
  assert.equal(roleAllowsPath("vendor", "/dashboard", "luminary"), false);

  assert.equal(roleAllowsPath("employee", "/thepamperedsoul/guests", "pampered_soul"), true);
  assert.equal(roleAllowsPath("employee", "/jade/batches", "diaz_ventures"), true);
  assert.equal(roleAllowsPath("employee", "/jade/batches", "pampered_soul"), false);
  assert.equal(roleAllowsPath("owner", "/luminary", "diaz_ventures"), false);

  assert.equal(appOwnerAllowsPath("/luminary"), true);
  assert.equal(appOwnerAllowsPath("/jade/batches"), true);
  assert.equal(appOwnerAllowsPath("/thepamperedsoul/crm"), true);
  assert.equal(appOwnerAllowsPath("/dashboard"), true);
});
