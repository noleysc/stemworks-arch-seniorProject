/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { businessNameFromKey, ticketPriceSummary } from "@/lib/experiences/catalog";

test("ticketPriceSummary describes the range of ticket prices", () => {
  assert.equal(ticketPriceSummary([]), "");
  assert.equal(ticketPriceSummary([0, 0]), "Free");
  assert.equal(ticketPriceSummary([4500]), "$45.00");
  assert.equal(ticketPriceSummary([4500, 2000]), "from $20.00");
  assert.equal(ticketPriceSummary([0, 4500, 9000]), "Free or from $45.00");
});

test("businessNameFromKey turns a stored key into a readable name", () => {
  assert.equal(businessNameFromKey("charcuterie_co"), "Charcuterie Co");
  assert.equal(businessNameFromKey("host"), "Host");
});
