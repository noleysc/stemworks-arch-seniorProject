import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { NextRequest, NextResponse } from "next/server";
import { POST as switchView } from "@/app/api/v1/session/preview/route";
import { POST as customerAction } from "@/app/api/v1/customer/route";
import { customerDetails, customerId } from "@/lib/customer";
import { prisma } from "@/lib/db";
import { createOwnerEvent } from "@/lib/experiences/planner";
import { submitRsvp } from "@/lib/experiences/rsvp";
import { updateOrderStatus } from "@/lib/product/orders";
import { ensureJadeFlowers } from "@/lib/tenancy";
import { middleware } from "@/middleware";
import { previewRoles, roleAllowsPath } from "./roles";
import { PREVIEW_COOKIE, readSessionFromRequest, sessionCookieOptions } from "./session";

test("customers see public and account routes only, across all businesses", () => {
  for (const venture of ["luminary", "diaz_ventures", "pampered_soul"] as const) {
    for (const route of ["/portal", "/portal/orders", "/e/public-night", "/book"]) {
      assert.equal(roleAllowsPath("customer", route, venture), true);
    }
    for (const route of ["/luminary", "/jade/products", "/thepamperedsoul", "/dashboard", "/people", "/vendor"]) {
      assert.equal(roleAllowsPath("customer", route, venture), false);
    }
  }
  assert.deepEqual(previewRoles("owner", true), ["owner", "manager", "employee", "customer"]);
  assert.deepEqual(previewRoles("owner", false), ["manager", "employee", "customer"]);
  assert.deepEqual(previewRoles("manager", false), ["employee", "customer"]);
  assert.deepEqual(previewRoles("employee", false), ["customer"]);
  assert.deepEqual(previewRoles("customer", false), []);
  assert.deepEqual(previewRoles("vendor", false), []);
});

test("preview preserves the actual session, blocks writes and never borrows customer data", async t => {
  const env = process.env;
  process.env = { ...env, ALLOW_DEMO_LOGIN: "true" };
  t.after(() => { process.env = env; });
  const session = sessionCookieOptions({ signedIn: true, role: "manager", appOwner: false, activeVenture: "luminary" });
  const cookie = `${session.name}=${encodeURIComponent(session.value)}`;
  const request = (path: string, body?: object, preview = "") => new NextRequest(`http://localhost${path}`, {
    method: body ? "POST" : "GET", body: body && JSON.stringify(body),
    headers: { cookie: cookie + (preview ? `; ${PREVIEW_COOKIE}=${preview}` : "") },
  });
  const url = "/api/v1/session/preview";
  assert.equal((await switchView(request(url, { role: "owner", venture: "luminary" }))).status, 403);
  assert.equal((await switchView(request(url, { role: "employee", venture: "diaz_ventures" }))).status, 403);
  const enter = await switchView(request(url, { role: "customer", venture: "luminary" }));
  assert.ok(enter instanceof NextResponse);
  const preview = enter.cookies.get(PREVIEW_COOKIE)!.value;
  assert.equal((await enter.json()).homeHref, "/portal");
  const state = readSessionFromRequest(request("/", undefined, preview));
  assert.equal(state.role, "customer");
  assert.equal(state.appOwner, false);
  const actor = { ...state, staffId: "staff-id", staffEmail: "staff@example.com" };
  assert.equal(customerId(actor), undefined);
  assert.equal((await customerDetails(actor))?.email, "alex@example.com");
  for (const route of ["/api/v1/customer", "/api/experiences/events/x/rsvp", "/api/jade/orders", "/e/ticket/abc"]) {
    assert.equal((await middleware(request(route, {}, preview))).status, 403);
  }
  assert.equal((await middleware(request("/api/jade/orders", undefined, preview))).status, 403);
  assert.equal((await middleware(request("/api/experiences/events/x/quote", {}, preview))).status, 200);
  const exit = await switchView(request(url, { role: null }, preview));
  assert.ok(exit instanceof NextResponse);
  assert.equal((await exit.json()).homeHref, "/dashboard?tenant=luminary");
  assert.equal(exit.cookies.get(PREVIEW_COOKIE)?.value, "");
});

test("managed customer profile, edited registration email and pickup stock use the signed identity", async t => {
  const env = process.env;
  process.env = { ...env, STAFF_SESSION_SECRET: randomUUID(), SUPABASE_SERVICE_ROLE_KEY: "test",
    NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co", ALLOW_DEMO_LOGIN: "false" };
  t.after(() => { process.env = env; });
  const authId = randomUUID();
  const email = `${authId}@example.com`;
  const guestEmail = `guest-${email}`;
  const session = { signedIn: true, role: "customer", appOwner: false, activeVenture: "luminary",
    staffId: authId, staffEmail: email, sessionVersion: 1 } as const;
  const cookie = sessionCookieOptions(session);
  const send = (body: object) => customerAction(new Request("http://localhost/api/v1/customer", {
    method: "POST", body: JSON.stringify(body), headers: { cookie: `${cookie.name}=${encodeURIComponent(cookie.value)}` },
  }));
  t.mock.method(globalThis, "fetch", async () => Response.json([{ status: "active", auth_id: authId, session_version: 1 }]));
  const owner = sessionCookieOptions({ ...session, role: "owner" });
  const preview = await switchView(new NextRequest("http://localhost/api/v1/session/preview", {
    method: "POST", headers: { cookie: `${owner.name}=${encodeURIComponent(owner.value)}` },
    body: JSON.stringify({ role: "customer", venture: "luminary" }),
  }));
  assert.equal(preview.status, 200);
  assert.equal((await preview.json()).homeHref, "/portal");
  assert.equal(readSessionFromRequest(new Request("http://localhost/", {
    headers: { cookie: `${cookie.name}=${encodeURIComponent(cookie.value)}; ${PREVIEW_COOKIE}=owner:luminary` },
  })).role, "customer");
  const venture = await ensureJadeFlowers();
  const sku = await prisma.sku.create({ data: { ventureId: venture.id, name: "Pickup candle", code: authId,
    retailCents: 1800, wholesaleCents: 500, eventCents: 1100, unitsOnHand: 1 } });
  t.after(async () => {
    await prisma.order.deleteMany({ where: { customerAuthId: authId } });
    await prisma.sku.delete({ where: { id: sku.id } });
    await prisma.customerProfile.deleteMany({ where: { authId } });
    await prisma.consentAudit.deleteMany({ where: { guest: { email: guestEmail } } });
    await prisma.businessCrmContact.deleteMany({ where: { guest: { email: guestEmail } } });
    await prisma.experienceEvent.deleteMany({ where: { title: authId } });
    await prisma.guestProfile.deleteMany({ where: { email: guestEmail } });
  });
  const profile = { fullName: "Customer Name", phone: "2395550100" };
  assert.equal((await send({ action: "profile", ...profile, authId: "other" })).status, 200);
  assert.deepEqual(await customerDetails(session), { ...profile, email });
  const purchase = { action: "order", skuId: sku.id, quantity: 1, unitPrice: 1800, requestId: randomUUID() };
  assert.equal((await send({ ...purchase, unitPrice: 1 })).status, 409);
  const other = { ...purchase, requestId: randomUUID() };
  const responses = await Promise.all([send(purchase), send(other)]);
  assert.equal((await send(responses[0].ok ? purchase : other)).status, 200);
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 409]);
  const order = await prisma.order.findFirstOrThrow({ where: { customerAuthId: authId } });
  assert.equal(order.netAmountCents, 1800);
  await updateOrderStatus(order.id, "cancelled");
  assert.equal((await prisma.sku.findUniqueOrThrow({ where: { id: sku.id } })).unitsAllocated, 0);
  const event = await createOwnerEvent({ title: authId, summary: "Customer registration", location: "Local studio",
    startsOn: "2048-02-12", startsAtLabel: "5:00 PM", capacity: 3, publish: true,
    tiers: [{ label: "General", price: 0, quantityAvailable: 3 }] }, "jade");
  await submitRsvp(event.slug, { ...profile, email: guestEmail, tierKey: "general" }, customerId(session));
  assert.equal(await prisma.eventRegistration.count({ where: { customerAuthId: authId, eventId: event.id } }), 1);
});
