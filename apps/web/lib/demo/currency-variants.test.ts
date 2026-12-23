/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import { maxAmountCents, parseDollarsToCents, parseOptionalDollarsToCents, parseSignedDollarsToCents } from "./currency";

const ok = (result: ReturnType<typeof parseDollarsToCents>) => result.ok ? result.cents : `ERR: ${result.error}`;

test("journal columns accept blank or zero for the unused side, and exact positive cents otherwise", () => {
  for (const zero of ["", "   ", "0", "0.00", "$0", ".0", "000"]) assert.equal(ok(parseOptionalDollarsToCents(zero)), 0, JSON.stringify(zero));
  assert.equal(ok(parseOptionalDollarsToCents("125.50")), 12550);
  assert.equal(ok(parseOptionalDollarsToCents("$1,000,000.00")), maxAmountCents);
  assert.equal(ok(parseOptionalDollarsToCents("0.29")), 29);
});

test("journal columns reject negative, malformed and over-limit amounts", () => {
  assert.equal(ok(parseOptionalDollarsToCents("-5")), "ERR: Enter a positive amount; use the other column for the opposite side.");
  assert.equal(ok(parseOptionalDollarsToCents("−5")), "ERR: Enter a positive amount; use the other column for the opposite side.");
  assert.equal(ok(parseOptionalDollarsToCents("12.345")), "ERR: Use at most two decimal places.");
  assert.equal(ok(parseOptionalDollarsToCents("abc")), "ERR: Enter a dollar amount such as 125.50.");
  assert.equal(ok(parseOptionalDollarsToCents("1,000,000.01")), "ERR: Enter an amount no greater than $1,000,000.00.");
});

test("signed balances keep their sign, allow zero only when asked and keep the API's ±$1,000,000 limit", () => {
  assert.equal(ok(parseSignedDollarsToCents("-125.50")), -12550);
  assert.equal(ok(parseSignedDollarsToCents("−125.50")), -12550);
  assert.equal(ok(parseSignedDollarsToCents("- $1,250.00")), -125000);
  assert.equal(ok(parseSignedDollarsToCents("125.5")), 12550);
  assert.equal(ok(parseSignedDollarsToCents("0", { allowZero: true })), 0);
  assert.equal(ok(parseSignedDollarsToCents("-0.00", { allowZero: true })), 0);
  assert.ok(Object.is(ok(parseSignedDollarsToCents("-0", { allowZero: true })), 0), "never negative zero");
  assert.equal(ok(parseSignedDollarsToCents("0")), "ERR: Enter an amount other than $0.00.");
  assert.equal(ok(parseSignedDollarsToCents("-1,000,000.00")), -maxAmountCents);
  assert.equal(ok(parseSignedDollarsToCents("-1,000,000.01")), "ERR: Enter an amount no greater than $1,000,000.00.");
  for (const bad of ["", "-", "--5", "5-", "(5.00)", "1e3", "-12.345"]) assert.equal(parseSignedDollarsToCents(bad, { allowZero: true }).ok, false, bad);
});

test("the original positive-only parser is unchanged by the shared refactor", () => {
  assert.equal(ok(parseDollarsToCents("125.50")), 12550);
  assert.equal(ok(parseDollarsToCents("0")), "ERR: Enter an amount greater than $0.00.");
  assert.equal(ok(parseDollarsToCents("-5")), "ERR: Enter an amount greater than $0.00.");
  assert.equal(ok(parseDollarsToCents("")), "ERR: Enter an amount.");
  assert.equal(ok(parseDollarsToCents("12.345")), "ERR: Use at most two decimal places.");
});
