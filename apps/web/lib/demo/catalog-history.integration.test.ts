/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import { GET, POST } from "@/app/api/v1/demo-pricing/platform/route";
import { demoCatalog } from "./pricing";
import { demoDatabase } from "./server";

const enabled = process.env.STEMWORKS_DEMO_TEST === "true";
const endpoint = "http://localhost/api/v1/demo-pricing/platform";

function request({ appOwner = true, query = "", body }: { appOwner?: boolean; query?: string; body?: object } = {}) {
  const session = { signedIn: true, appOwner, activeVenture: "pampered_soul", role: "owner" };
  return new Request(endpoint + query, {
    method: body ? "POST" : "GET",
    headers: { cookie: `stemworks_session=${encodeURIComponent(JSON.stringify(session))}`, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
}

test("catalog history is app-owner only and restoring creates a new version without overwriting the past", { skip: !enabled }, async () => {
  assert.notEqual(process.env.VERCEL, "1", "Use the isolated demo database for these tests.");
  const schema = process.env.STEMWORKS_DEMO_DATABASE_URL && new URL(process.env.STEMWORKS_DEMO_DATABASE_URL).searchParams.get("schema");
  assert.match(schema || "", /^integration_[a-z0-9_]+$/);
  const oldDemoLogin = process.env.ALLOW_DEMO_LOGIN;
  const oldDemoNext = process.env.STEMWORKS_DEMO_NEXT;
  process.env.ALLOW_DEMO_LOGIN = "true";
  process.env.STEMWORKS_DEMO_NEXT = "true";
  try {
    assert.equal((await GET(request({ appOwner: false, query: "?version=0" }))).status, 403);
    const { catalog, history } = await (await GET(request())).json();
    assert.equal(history.at(-1).version, 0);
    const updated = { ...demoCatalog, account: [2200, ...demoCatalog.account.slice(1)] };
    const { catalog: published } = await (await POST(request({ body: {
      action: "publish", version: catalog.version, rules: updated,
    } }))).json();
    assert.equal(published.version, catalog.version + 1);
    const previous = await (await GET(request({ query: "?version=0" }))).json();
    assert.deepEqual(previous.catalog.rules, demoCatalog);
    assert.equal((await GET(request({ query: "?version=99999999" }))).status, 404);
    const body = { action: "restore", version: published.version, sourceVersion: 0 };
    assert.equal((await POST(request({ appOwner: false, body }))).status, 403);
    const responses = await Promise.all([POST(request({ body })), POST(request({ body }))]);
    assert.deepEqual(responses.map((response) => response.status).sort(), [200, 409]);
    const { catalog: restored, history: afterRestore } = await responses.find((response) => response.ok)!.json();
    assert.equal(restored.version, published.version + 1);
    assert.deepEqual(restored.rules, demoCatalog);
    assert.equal(afterRestore[0].restoredFromVersion, 0);
    const unchanged = await (await GET(request({ query: `?version=${published.version}` }))).json();
    assert.deepEqual(unchanged.catalog.rules, updated);
  } finally {
    if (oldDemoLogin === undefined) delete process.env.ALLOW_DEMO_LOGIN;
    else process.env.ALLOW_DEMO_LOGIN = oldDemoLogin;
    await demoDatabase().$disconnect();
    if (oldDemoNext === undefined) delete process.env.STEMWORKS_DEMO_NEXT;
    else process.env.STEMWORKS_DEMO_NEXT = oldDemoNext;
  }
});
