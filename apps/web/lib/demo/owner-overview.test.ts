import assert from "node:assert/strict";
import test from "node:test";
import type { DemoSubscription } from "@/generated/demo-client";
import { loadOwnerOverview, summarizeSubscriptions } from "./owner-overview";
import { demoCatalog, pricingExamples } from "./pricing";
import { priceConfiguration } from "./subscription";

const today = new Date("2026-11-01T18:00:00Z");
const start = new Date("2026-11-01T00:00:00Z");
const end = new Date("2026-12-01T00:00:00Z");
const catalogs = new Map([[0, demoCatalog]]);
const next = { ...demoCatalog, annualDiscount: 0 };
const ventures = (index: number) => priceConfiguration(pricingExamples[index].ventures, [], start);
function plan(overrides: Partial<DemoSubscription> = {}, clock: Date | null = null) {
  return {
    accountKey: "luminary", status: "active", periodStart: start, periodEnd: end,
    effective: ventures(0), pending: [], pendingInterval: null, interval: "monthly",
    catalogVersion: 0, revision: 1, ...overrides, account: { clock },
  };
}

test("the subscription overview is restricted to platform owners", async () => {
  await assert.rejects(loadOwnerOverview({
    signedIn: true, role: "owner", appOwner: false, activeVenture: "luminary",
  }), /Only Stemworks app owners/);
});

test("overview uses current pricing, annual discounts and exact shared cost allocations", () => {
  const result = summarizeSubscriptions([
    plan({ effective: ventures(2) }),
    plan({ accountKey: "diaz_ventures", interval: "annual", periodEnd: new Date("2027-11-01") }),
    plan({ accountKey: "other", status: "expired" }),
  ], catalogs, next, today);
  assert.equal(result.accounts.length, 2);
  assert.equal(result.ventures.length, 3);
  assert.equal(result.monthlyPlans, 1);
  assert.equal(result.mrr, 16250 + 7140);
  assert.equal(result.arr, 16250 * 12 + 85680);
  assert.equal(result.ventures.reduce((sum, v) => sum + v.cents, 0), result.mrr);
  assert.equal(result.accounts[0].modules, 6);
  assert.equal(result.renewals.length, 1);
  assert.equal(result.atRisk, 0);
});

test("cancellations remain at risk until period end and never appear as renewals", () => {
  const cancelled = { pendingInterval: "monthly", pending: [] };
  const before = summarizeSubscriptions([plan(cancelled)], catalogs, next, today);
  assert.equal(before.cancellations.length, 1);
  assert.equal(before.renewals.length, 0);
  assert.equal(before.atRisk, 8400);
  const after = summarizeSubscriptions([plan(cancelled, end)], catalogs, next, today);
  assert.equal(after.accounts.length, 0);
  assert.equal(after.mrr, 0);
  assert.equal(after.atRisk, 0);
});

test("pending changes and new prices apply only on renewal without mutating the subscription", () => {
  const subscription = plan({ pendingInterval: "annual", pending: ventures(1) });
  assert.equal(summarizeSubscriptions([subscription], catalogs, next, today).mrr, 8400);
  const renewed = summarizeSubscriptions([subscription], catalogs, next, end);
  assert.equal(renewed.mrr, 11400);
  assert.equal(renewed.accounts[0].end, "2027-12-01");
  assert.equal(renewed.monthlyPlans, 0);
  assert.equal(subscription.periodEnd, end);
  assert.equal(subscription.interval, "monthly");
});
