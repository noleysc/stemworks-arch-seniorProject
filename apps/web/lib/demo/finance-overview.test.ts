/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  barPercent, cashFlowView, formatBasisPoints, marginView, profitLossBars, revenueBreakdown, type ReportFigures,
} from "./finance-overview";

const flow = (inflowsCents = 0, outflowsCents = 0) => ({ inflowsCents, outflowsCents });
// Shapes mirror financialReport(): margins are basis points or null when net revenue is zero.
function report(overrides: Partial<ReportFigures> = {}): ReportFigures {
  return {
    netRevenueCents: 0, cogsCents: 0, expensesCents: 0, grossProfitCents: 0, netIncomeCents: 0,
    grossMarginBasisPoints: null, netMarginBasisPoints: null,
    cashFlow: { operating: flow(), investing: flow(), financing: flow(), beginningCents: 0, endingCents: 0, changeCents: 0 },
    ...overrides,
  };
}
const profitable = report({
  netRevenueCents: 100000, cogsCents: 30000, expensesCents: 20000, grossProfitCents: 70000, netIncomeCents: 50000,
  grossMarginBasisPoints: 7000, netMarginBasisPoints: 5000,
  cashFlow: { operating: flow(80000, 35000), investing: flow(0, 10000), financing: flow(5000, 0), beginningCents: 20000, endingCents: 60000, changeCents: 40000 },
});

test("an empty report has no activity, no margins and no breakdown", () => {
  const empty = report();
  assert.equal(profitLossBars(empty).hasActivity, false);
  assert.equal(profitLossBars(empty).scaleCents, 0);
  assert.deepEqual(marginView(empty), { meaningful: false, reason: "Margins are not available because there is no net revenue in this period." });
  assert.equal(revenueBreakdown(empty), null);
  const cash = cashFlowView(empty);
  assert.equal(cash.hasActivity, false);
  assert.equal(cash.changeCents, 0);
});

test("profit and loss bars use the report's figures unchanged, in income statement order", () => {
  const { bars, scaleCents, hasActivity } = profitLossBars(profitable);
  assert.deepEqual(bars.map((bar) => [bar.label, bar.cents]), [
    ["Net revenue", 100000], ["Cost of goods sold", 30000], ["Operating expenses", 20000], ["Net income", 50000],
  ]);
  assert.equal(scaleCents, 100000);
  assert.equal(hasActivity, true);
});

test("zero revenue with expenses: a loss is charted but margins are not computed", () => {
  const zeroRevenue = report({ expensesCents: 12550, grossProfitCents: 0, netIncomeCents: -12550 });
  const { bars, scaleCents, hasActivity } = profitLossBars(zeroRevenue);
  assert.equal(hasActivity, true);
  assert.equal(bars.find((bar) => bar.key === "netIncome")!.cents, -12550);
  assert.equal(scaleCents, 12550);
  assert.equal(marginView(zeroRevenue).meaningful, false);
  assert.equal(revenueBreakdown(zeroRevenue), null);
});

test("negative net income keeps its sign, shows a negative margin and suppresses the part-to-whole breakdown", () => {
  const loss = report({
    netRevenueCents: 10000, cogsCents: 4000, expensesCents: 9000, grossProfitCents: 6000, netIncomeCents: -3000,
    grossMarginBasisPoints: 6000, netMarginBasisPoints: -3000,
  });
  assert.equal(profitLossBars(loss).bars[3].cents, -3000);
  const view = marginView(loss);
  assert.equal(view.meaningful, true);
  if (view.meaningful) {
    assert.deepEqual(view.margins.map((margin) => [margin.label, margin.percentLabel, margin.barPercent, margin.beyondScale]),
      [["Gross margin", "60%", 60, false], ["Net margin", "-30%", 30, false]]);
  }
  assert.equal(revenueBreakdown(loss), null, "a loss is never drawn as a share of revenue");
});

test("losses larger than revenue are clamped to the chart edge and flagged", () => {
  const deepLoss = report({ netRevenueCents: 1000, expensesCents: 5000, grossProfitCents: 1000, netIncomeCents: -4000,
    grossMarginBasisPoints: 10000, netMarginBasisPoints: -40000 });
  const view = marginView(deepLoss);
  assert.ok(view.meaningful);
  if (view.meaningful) {
    const net = view.margins.find((margin) => margin.key === "net")!;
    assert.equal(net.percentLabel, "-400%");
    assert.equal(net.barPercent, 100);
    assert.equal(net.beyondScale, true);
  }
});

test("negative net revenue (returns exceed sales) is not given a margin", () => {
  const returns = report({ netRevenueCents: -2000, netIncomeCents: -2000, grossProfitCents: -2000, grossMarginBasisPoints: 10000, netMarginBasisPoints: 10000 });
  assert.deepEqual(marginView(returns), { meaningful: false, reason: "Margins are not meaningful because returns and discounts exceed sales in this period." });
  assert.equal(revenueBreakdown(returns), null);
});

test("the revenue breakdown splits net revenue exactly when every part is non-negative", () => {
  const parts = revenueBreakdown(profitable)!;
  assert.deepEqual(parts.map((part) => [part.key, part.cents, part.shareBasisPoints]), [
    ["cogs", 30000, 3000], ["expenses", 20000, 2000], ["netIncome", 50000, 5000],
  ]);
  assert.equal(parts.reduce((sum, part) => sum + part.cents, 0), profitable.netRevenueCents);
  // Break-even: net income of zero is a valid part.
  assert.ok(revenueBreakdown(report({ netRevenueCents: 5000, cogsCents: 5000, grossProfitCents: 0, netIncomeCents: 0, grossMarginBasisPoints: 0, netMarginBasisPoints: 0 })));
  // Figures that do not add up to net revenue are never forced into a split.
  assert.equal(revenueBreakdown(report({ netRevenueCents: 5000, cogsCents: 1000, netIncomeCents: 1000 })), null);
});

test("cash flow view uses the report's beginning, ending and change and derives per-activity net only", () => {
  const view = cashFlowView(profitable);
  assert.deepEqual(view.sections.map((section) => [section.label, section.inflowsCents, section.outflowsCents, section.netCents]), [
    ["Operating", 80000, 35000, 45000], ["Investing", 0, 10000, -10000], ["Financing", 5000, 0, 5000],
  ]);
  assert.equal(view.inflowsCents, 85000);
  assert.equal(view.outflowsCents, 45000);
  assert.deepEqual([view.beginningCents, view.changeCents, view.endingCents], [20000, 40000, 60000]);
  assert.equal(view.scaleCents, 80000);
  assert.equal(view.hasActivity, true);
});

test("bar lengths are proportional, keep tiny non-zero values visible, and never exceed the axis", () => {
  assert.equal(barPercent(0, 1000), 0);
  assert.equal(barPercent(500, 1000), 50);
  assert.equal(barPercent(-500, 1000), 50);
  assert.equal(barPercent(1, 1000000), 1);
  assert.equal(barPercent(5000, 1000), 100);
  assert.equal(barPercent(100, 0), 0);
  assert.equal(formatBasisPoints(1234), "12.34%");
  assert.equal(formatBasisPoints(-250), "-2.5%");
});

test("out-of-scale margins name the edge they passed: below -100% or above +100%", () => {
  const note = (grossMarginBasisPoints: number, netMarginBasisPoints: number) => {
    const view = marginView(report({ netRevenueCents: 10000, grossMarginBasisPoints, netMarginBasisPoints }));
    assert.ok(view.meaningful);
    return view.meaningful ? view.margins.map((margin) => [margin.key, margin.scaleNote, margin.beyondScale, margin.barPercent]) : [];
  };
  // A negative COGS credit can push gross margin above +100%; a deep loss pushes net margin below -100%.
  assert.deepEqual(note(15000, -25000), [["gross", "Above +100% scale", true, 100], ["net", "Below −100% scale", true, 100]]);
  // Exactly at either edge is still on the scale.
  assert.deepEqual(note(10000, -10000), [["gross", null, false, 100], ["net", null, false, 100]]);
  assert.deepEqual(note(4000, -500), [["gross", null, false, 40], ["net", null, false, 5]]);
});
