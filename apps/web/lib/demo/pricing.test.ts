/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import { calculateQuote, catalogSchema, demoCatalog, financialBlock, hasBlock, pricingExamples } from "./pricing";
import { mergeImmediate, nextPeriod, previewConfiguration, priceConfiguration } from "./subscription";

const now = new Date("2026-10-01T00:00:00Z");

test("published sample configurations use the corrected line-item totals", () => {
  assert.equal(catalogSchema.safeParse(demoCatalog).success, true);
  for (const example of pricingExamples) {
    assert.equal(calculateQuote(demoCatalog, priceConfiguration(example.ventures, [], now)).monthlyCents, example.expectedCents, example.label);
  }
});

test("mixed-size account and shared capability use the appropriate largest ventures", () => {
  const ventures = priceConfiguration([
    { ...pricingExamples[0].ventures[0], id: "m", employees: 0, locations: 0, blocks: [financialBlock] },
    { ...pricingExamples[0].ventures[0], id: "s", employees: 12, locations: 3, blocks: [financialBlock] },
    { ...pricingExamples[0].ventures[0], id: "z", employees: 65, locations: 1, blocks: [] },
  ], [], now);
  const quote = calculateQuote(demoCatalog, ventures);
  assert.equal(quote.lines[0].monthlyCents, 14900);
  assert.deepEqual(quote.lines.filter((line) => line.discountCents).map((line) => line.discountCents), [450, 1875]);
  assert.equal(quote.lines.find((line) => line.label.includes("additional"))?.monthlyCents, 5000);
  assert.deepEqual(quote.lines.find((line) => line.label.includes("shared")), {
    label: "Financial Management · shared (2 venture(s))", monthlyCents: 4000, ventureIds: ["m", "s"],
  });
  assert.equal(hasBlock(demoCatalog, ventures, financialBlock, "z"), false);
});

test("creation order is stable and a removal recomputes venture discounts at renewal", () => {
  const template = pricingExamples[0].ventures[0];
  const first = priceConfiguration([{ ...template, id: "z" }], [], now);
  const ventures = priceConfiguration([{ ...template, id: "b" }, { ...template, id: "a" }, ...first], first, now);
  const discounted = calculateQuote(demoCatalog, ventures).lines.filter((line) => line.discountCents);
  assert.deepEqual(discounted.map((line) => line.ventureIds[0]), ["a", "b"]);
  const desired = ventures.filter((venture) => venture.id !== "z");
  assert.equal(mergeImmediate(ventures, desired).length, 3);
  const renewed = calculateQuote(demoCatalog, desired).lines.filter((line) => line.discountCents);
  assert.deepEqual(renewed.map((line) => [line.ventureIds[0], line.discountCents]), [["b", 150]]);
});

test("annual totals use cents and immediate additions are prorated without early downgrade credits", () => {
  const effective = priceConfiguration(pricingExamples[0].ventures, [], now);
  const quote = calculateQuote(demoCatalog, effective);
  assert.equal(quote.annualCents, 85680);
  assert.equal(quote.annualMonthlyEquivalentCents, 7140);
  const periodEnd = nextPeriod(now, "monthly");
  const sub = {
    accountKey: "test", status: "active", effective, pending: [], pendingInterval: null,
    periodStart: now, periodEnd, interval: "monthly", catalogVersion: 0, revision: 1,
  };
  const requested = [{ ...effective[0], blocks: [], locations: 2 }];
  const preview = previewConfiguration(demoCatalog, sub, requested, "annual", new Date("2026-10-16T00:00:00Z"));
  assert.equal(preview.dueNowCents, 516);
  assert.equal(preview.effective[0].blocks.length, effective[0].blocks.length);
  assert.equal(preview.interval, "monthly");
  assert.equal(preview.pending, true);
});

test("interval-only changes charge nothing today and do not depend on stored JSON field order", () => {
  const desired = priceConfiguration(pricingExamples[0].ventures, [], now);
  const stored = desired.map((venture) => ({
    createdAt: venture.createdAt, blocks: [...venture.blocks].reverse(), id: venture.id,
    name: venture.name, employees: venture.employees, industry: venture.industry,
    locations: venture.locations, operatingType: venture.operatingType,
  }));
  const initial = previewConfiguration(demoCatalog, null, desired, "annual", now);
  assert.equal(initial.dueNowCents, 85680);
  for (const interval of ["monthly", "annual"] as const) {
    const sub = {
      accountKey: "test", status: "active", effective: stored, pending: [], pendingInterval: null,
      periodStart: now, periodEnd: nextPeriod(now, interval), interval, catalogVersion: 0, revision: 1,
    };
    const unchanged = previewConfiguration(demoCatalog, sub, desired, interval, now);
    assert.equal(unchanged.configurationChanged, false);
    assert.equal(unchanged.pending, false);

    const changed = previewConfiguration(demoCatalog, sub, desired, interval === "monthly" ? "annual" : "monthly", now);
    assert.equal(changed.configurationChanged, false);
    assert.equal(changed.pending, true);
    assert.equal(changed.interval, interval);
    assert.equal(changed.dueNowCents, 0);
  }
});

test("enterprise and negotiated venture counts stay quote-only", () => {
  const venture = pricingExamples[0].ventures[0];
  assert.equal(calculateQuote(demoCatalog, priceConfiguration([{ ...venture, employees: 250 }], [], now)).manualQuote, true);
  const many = Array.from({ length: 26 }, (_, index) => ({ ...venture, id: `v-${index}` }));
  assert.equal(calculateQuote(demoCatalog, priceConfiguration(many, [], now)).manualQuote, true);
});
