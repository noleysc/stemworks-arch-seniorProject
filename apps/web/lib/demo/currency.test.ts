/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import { maxAmountCents, parseDollarsToCents } from "./currency";

const cents = (value: string) => {
  const result = parseDollarsToCents(value);
  assert.equal(result.ok, true, `${JSON.stringify(value)} should be accepted`);
  return result.ok ? result.cents : NaN;
};

test("dollar strings convert to exact integer cents", () => {
  assert.equal(cents("125.50"), 12550);
  assert.equal(cents("125.5"), 12550);
  assert.equal(cents("125"), 12500);
  assert.equal(cents("$125.50"), 12550);
  assert.equal(cents("  1,250.75 "), 125075);
  assert.equal(cents("0.01"), 1);
  assert.equal(cents(".5"), 50);
  assert.equal(cents("007.10"), 710);
  assert.equal(cents("1,000,000.00"), maxAmountCents);
});

test("values that are imprecise in floating point still convert exactly", () => {
  // 0.29 * 100 === 28.999999999999996 and 1.005 rounds unpredictably as a float.
  assert.equal(cents("0.29"), 29);
  assert.equal(cents("19.99"), 1999);
  assert.equal(cents("4.35"), 435);
  for (let value = 1; value <= 9999; value += 37) {
    assert.equal(cents(`${Math.floor(value / 100)}.${String(value % 100).padStart(2, "0")}`), value);
  }
});

test("invalid currency input is rejected with a message", () => {
  const invalid = ["", "   ", "abc", "12.345", "1.2.3", "12.", "$", "-5", "-0.01", "0", "0.00", "$0", "1e3", "12,34", "1,2345",
    "1 000", "12.5a", "NaN", "Infinity", "1,000,000.01", "99999999999999999999", "€10", "10 USD"];
  for (const value of invalid) {
    const result = parseDollarsToCents(value);
    assert.equal(result.ok, false, `${JSON.stringify(value)} should be rejected`);
    if (!result.ok) assert.ok(result.error.length > 0);
  }
  assert.deepEqual(parseDollarsToCents("12.345"), { ok: false, error: "Use at most two decimal places." });
  assert.deepEqual(parseDollarsToCents("-5"), { ok: false, error: "Enter an amount greater than $0.00." });
  assert.deepEqual(parseDollarsToCents(""), { ok: false, error: "Enter an amount." });
});
