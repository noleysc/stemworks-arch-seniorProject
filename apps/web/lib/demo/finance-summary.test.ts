/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  buildSummary, classifyFailure, financeRoute, isCurrentResponse, mismatchFailure, noGrantMessage, notActivatedMessage,
  pricingRoute, summaryPeriod, summaryUrl, type OverviewResponse,
} from "./finance-summary";

// Shape of GET /api/v1/financial/overview (entity and report fields the summary reads).
function overview(overrides: Partial<OverviewResponse["report"]> = {}, top: Partial<OverviewResponse> = {}): OverviewResponse {
  return {
    role: "admin", historical: false, pendingEvents: 0,
    entity: { accountKey: "pampered_soul", name: "The Pampered Soul" },
    report: {
      query: { basis: "cash", from: "2026-12-01", to: "2026-12-22" },
      netRevenueCents: 11550, cogsCents: 0, expensesCents: 9500, netIncomeCents: 2050,
      ledgerCashCents: 2050, receivablesCents: 5000, payablesCents: 0,
      drilldown: [{ withinPeriod: true }, { withinPeriod: true }, { withinPeriod: false }],
      ...overrides,
    },
    ...top,
  };
}
const ready = (response: unknown, tenant = "pampered_soul") => {
  const result = buildSummary(response, tenant);
  assert.equal(result.kind, "ready");
  if (result.kind !== "ready") throw new Error("not ready");
  return result.view;
};

test("the period is month to date in the browser's local calendar, cash basis", () => {
  const original = process.env.TZ;
  process.env.TZ = "America/New_York";
  try {
    assert.deepEqual(summaryPeriod(new Date(2026, 11, 22, 9)), { basis: "cash", from: "2026-12-01", to: "2026-12-22" });
    assert.deepEqual(summaryPeriod(new Date(2026, 0, 1, 0, 5)), { basis: "cash", from: "2026-01-01", to: "2026-01-01" }, "first day of a month");
    // 11:30 PM on Jan 31 locally is already Feb 1 in UTC; the period must stay in January.
    const lateEvening = new Date(2026, 0, 31, 23, 30);
    assert.equal(lateEvening.toISOString().slice(0, 10), "2026-02-01");
    assert.deepEqual(summaryPeriod(lateEvening), { basis: "cash", from: "2026-01-01", to: "2026-01-31" });
  } finally {
    if (original === undefined) delete process.env.TZ; else process.env.TZ = original;
  }
  assert.equal(summaryUrl({ basis: "cash", from: "2026-12-01", to: "2026-12-22" }), "/api/v1/financial/overview?basis=cash&from=2026-12-01&to=2026-12-22");
});

test("all six figures come straight from the report, split into period activity and balances", () => {
  const view = ready(overview());
  assert.deepEqual(view.activity.map((figure) => [figure.label, figure.cents]), [["Net revenue", 11550], ["Operating expenses", 9500], ["Net income", 2050]]);
  assert.deepEqual(view.balances.map((figure) => [figure.label, figure.cents]), [["Ledger cash", 2050], ["Receivables", 5000], ["Payables", 0]]);
  assert.deepEqual(view.period, { basis: "cash", from: "2026-12-01", to: "2026-12-22" });
  assert.equal(view.entityName, "The Pampered Soul");
  assert.equal(view.periodEntries, 2, "only entries dated within the period");
  assert.equal(view.cogsCents, 0);
});

test("losses, negative balances and COGS are reported without recalculation", () => {
  const view = ready(overview({ netRevenueCents: 10000, cogsCents: 4000, expensesCents: 9000, netIncomeCents: -3000, ledgerCashCents: -47950 }));
  assert.deepEqual(view.activity[2], { key: "netIncome", label: "Net income", cents: -3000, note: "Net loss" });
  assert.deepEqual(view.balances[0], { key: "ledgerCash", label: "Ledger cash", cents: -47950, note: "Negative balance" });
  assert.equal(view.cogsCents, 4000, "COGS is carried for the supporting note");
  assert.equal(view.activity.find((figure) => figure.key === "netIncome")!.cents, -3000, "net income is the report's own figure, not revenue minus expenses");
});

test("zero totals with posted activity are not shown as 'no activity'; truly empty periods are", () => {
  const offsetting = ready(overview({ netRevenueCents: 0, expensesCents: 0, netIncomeCents: 0, drilldown: [{ withinPeriod: true }, { withinPeriod: true }] }));
  assert.equal(offsetting.periodEntries, 2);
  const empty = ready(overview({ netRevenueCents: 0, expensesCents: 0, netIncomeCents: 0, ledgerCashCents: 25025, drilldown: [{ withinPeriod: false }] }));
  assert.equal(empty.periodEntries, 0);
  assert.equal(empty.balances[0].cents, 25025, "balances still show earlier posted activity");
});

test("pending items are counted but never added to posted figures; historical access is flagged", () => {
  const view = ready(overview({}, { pendingEvents: 3, historical: true, role: "viewer" }));
  assert.equal(view.pendingEvents, 3);
  assert.equal(view.historical, true);
  assert.equal(view.role, "viewer");
  assert.deepEqual(view.activity.map((figure) => figure.cents), [11550, 9500, 2050]);
});

test("a report for a different account is refused, so figures never cross accounts", () => {
  assert.deepEqual(buildSummary(overview(), "luminary"), { kind: "mismatch" });
  assert.deepEqual(buildSummary(overview({}, { entity: { accountKey: "luminary", name: "Luminary Hotel & Co." } }), "pampered_soul"), { kind: "mismatch" });
  assert.equal(buildSummary(overview({}, { entity: { accountKey: "luminary", name: "Luminary Hotel & Co." } }), "luminary").kind, "ready");
});

test("malformed or partial responses produce no figures", () => {
  for (const bad of [null, undefined, "text", [], {}, { entity: { accountKey: "pampered_soul" } },
    overview({ netIncomeCents: 1.5 }), overview({ ledgerCashCents: "100" as unknown as number }), overview({ drilldown: undefined as unknown as [] }),
    overview({}, { historical: undefined as unknown as boolean })]) {
    assert.notEqual(buildSummary(bad, "pampered_soul").kind, "ready", JSON.stringify(bad));
  }
});

test("each refusal maps to a state without figures; unknown refusals are conservative", () => {
  assert.equal(classifyFailure({ status: 401, message: "Sign in to continue." }, true).kind, "signed-out");
  const ownerNoGrant = classifyFailure({ status: 403, message: noGrantMessage }, true);
  assert.deepEqual([ownerNoGrant.kind, ownerNoGrant.link?.href, ownerNoGrant.retry], ["no-access", financeRoute, false]);
  const managerNoGrant = classifyFailure({ status: 403, message: noGrantMessage }, false);
  assert.deepEqual([managerNoGrant.kind, managerNoGrant.link], ["no-access", undefined]);
  assert.match(managerNoGrant.message, /Ask the account owner/);
  const ownerInactive = classifyFailure({ status: 403, message: notActivatedMessage }, true);
  assert.deepEqual([ownerInactive.kind, ownerInactive.link?.href], ["not-activated", pricingRoute]);
  assert.equal(classifyFailure({ status: 403, message: notActivatedMessage }, false).link, undefined, "managers cannot open owner-only pricing");
  const unknown = classifyFailure({ status: 403, message: "Some new refusal" }, true);
  assert.deepEqual([unknown.kind, unknown.link, unknown.retry], ["unavailable", undefined, false]);
  assert.deepEqual([classifyFailure({ status: 500 }, true).kind, classifyFailure({ status: 500 }, true).retry], ["error", true]);
  assert.equal(classifyFailure({}, false).kind, "error", "network failure");
  assert.equal(mismatchFailure.retry, false);
  // The pinned messages must match the engine's wording exactly; if Ryan rewords them, these fall back to "unavailable".
  assert.equal(noGrantMessage, "A customer finance permission is required.");
  assert.equal(notActivatedMessage, "Activate Financial Management for this account first.");
});

test("late or aborted responses are discarded", () => {
  assert.equal(isCurrentResponse(3, 3, false), true);
  assert.equal(isCurrentResponse(2, 3, false), false, "a newer request has started");
  assert.equal(isCurrentResponse(3, 3, true), false, "aborted on unmount or account change");
});
