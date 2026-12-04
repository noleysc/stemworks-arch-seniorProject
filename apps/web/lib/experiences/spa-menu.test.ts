/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import assert from "node:assert/strict";
import test from "node:test";

import {
  bookableSpaServicesForDate,
  isSpaServiceAllowedOnDate,
} from "@/lib/experiences/spa-menu";

test("Throwback Thursday is menu-visible only on Thursdays", () => {
  assert.equal(isSpaServiceAllowedOnDate("throwback-thursday", "2026-12-22"), false); // Tue
  assert.equal(isSpaServiceAllowedOnDate("throwback-thursday", "2026-12-24"), true); // Thu
  assert.equal(isSpaServiceAllowedOnDate("swedish-50", "2026-12-22"), true);

  const tuesday = bookableSpaServicesForDate("2026-12-22").map((service) => service.key);
  const thursday = bookableSpaServicesForDate("2026-12-24").map((service) => service.key);
  assert.equal(tuesday.includes("throwback-thursday"), false);
  assert.equal(thursday.includes("throwback-thursday"), true);
});
