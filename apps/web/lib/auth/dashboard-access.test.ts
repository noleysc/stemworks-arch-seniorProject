import assert from "node:assert/strict";
import { test } from "node:test";
import { GET } from "@/app/api/v1/dashboard/route";
import { sessionCookieOptions, type DemoSessionState } from "./session";

test("dashboard API rejects employees and out-of-venture managers before loading financial totals", async () => {
  const env = process.env;
  process.env = { ...env, ALLOW_DEMO_LOGIN: "true" };
  try {
    const read = (role: DemoSessionState["role"], tenant: string) => {
      const { name, value } = sessionCookieOptions({
        signedIn: true, appOwner: false, activeVenture: "diaz_ventures", role,
      });
      return GET(new Request(`http://localhost/api/v1/dashboard?tenant=${tenant}`, {
        headers: { cookie: `${name}=${encodeURIComponent(value)}` },
      }));
    };
    assert.equal((await read("employee", "diaz_ventures")).status, 403);
    assert.equal((await read("manager", "luminary")).status, 403);
  } finally {
    process.env = env;
  }
});
