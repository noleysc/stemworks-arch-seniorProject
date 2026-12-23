/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import { parseDollarsToCents } from "./currency";
import {
  bankDirection, bankImportPayload, bankMatchStatus, buildBankRows, emptyBankFilters, filterBankRows, reconciliationView,
  signedBankCents, type SourceBankItem,
} from "./finance-bank";
import { bankInput } from "./finance-input";

const cents = (text: string) => { const result = parseDollarsToCents(text); if (!result.ok) throw new Error(result.error); return result.cents; };

test("money in is positive and money out is negative; zero and fractional cents are refused", () => {
  assert.equal(signedBankCents("in", 12550), 12550);
  assert.equal(signedBankCents("out", 12550), -12550);
  assert.throws(() => signedBankCents("out", 0));
  assert.throws(() => signedBankCents("in", -5));
  assert.throws(() => signedBankCents("in", 1.5));
  assert.equal(bankDirection(-1), "out");
  assert.equal(bankDirection(1), "in");
});

test("the import payload keeps the existing fields and passes the API schema for both directions", () => {
  const values = { reference: "BANK-1", paymentRef: "PAY-1", date: "2026-02-05", description: "Deposit", status: "posted", amount: "125.50" };
  const deposit = bankImportPayload(values, "in", cents(values.amount));
  assert.deepEqual(deposit, { reference: "BANK-1", paymentRef: "PAY-1", date: "2026-02-05", description: "Deposit", amountCents: 12550, status: "posted" });
  assert.equal(bankInput.parse(JSON.parse(JSON.stringify(deposit))).amountCents, 12550);
  const withdrawal = bankImportPayload({ ...values, paymentRef: "", status: "pending" }, "out", cents("$1,000,000.00"));
  const wire = JSON.parse(JSON.stringify(withdrawal));
  assert.equal(wire.amountCents, -100000000);
  assert.equal("paymentRef" in wire, false, "an empty payment reference is omitted, as before");
  assert.equal(bankInput.safeParse(wire).success, true);
  assert.equal(bankInput.safeParse({ ...wire, amountCents: 0 }).success, false, "the API still rejects zero bank amounts");
});

const item = (overrides: Partial<SourceBankItem> & Pick<SourceBankItem, "id" | "reference">): SourceBankItem => ({
  paymentRef: null, date: "2026-02-05T00:00:00.000Z", description: "Activity", amountCents: 1000, status: "posted",
  state: "Unmatched", confirmed: false, candidates: [], ...overrides,
});
const items: SourceBankItem[] = [
  item({ id: "b1", reference: "DEP-1", paymentRef: "PAY-1", description: "Customer deposit", amountCents: 2500, state: "Exact match", confirmed: true }),
  item({ id: "b2", reference: "DEP-2", paymentRef: "PAY-2", description: "Customer deposit", amountCents: 7500, state: "Exact match",
    candidates: [{ id: "p2", reference: "PAY-2", date: "2026-02-06" }] }),
  item({ id: "b3", reference: "CHK-9", description: "Supplier cheque", amountCents: -9000, date: "2026-02-10T00:00:00.000Z", state: "Suggested match",
    candidates: [{ id: "p9", reference: "BP-1", date: "2026-02-09" }] }),
  item({ id: "b4", reference: "FEE-1", description: "Bank fee", amountCents: -500, date: "2026-02-28T00:00:00.000Z" }),
  item({ id: "b5", reference: "DEP-3", description: "Incoming wire", amountCents: 3000, status: "pending", date: "2026-03-01T00:00:00.000Z" }),
];
const rows = buildBankRows(items);
const refs = (list: { reference: string }[]) => list.map((row) => row.reference);

test("bank rows carry direction and the same match labels as before", () => {
  assert.deepEqual(rows.map((row) => [row.reference, row.direction, row.match, row.date]), [
    ["DEP-1", "in", "confirmed", "2026-02-05"], ["DEP-2", "in", "exact", "2026-02-05"], ["CHK-9", "out", "suggested", "2026-02-10"],
    ["FEE-1", "out", "unmatched", "2026-02-28"], ["DEP-3", "in", "pending", "2026-03-01"],
  ]);
  assert.equal(bankMatchStatus({ confirmed: true, status: "posted", state: "Unmatched" }), "confirmed", "confirmed wins");
  assert.equal(bankMatchStatus({ confirmed: false, status: "pending", state: "Exact match" }), "pending");
});

test("bank search, direction, match and inclusive date filters combine", () => {
  const filter = (overrides: Partial<typeof emptyBankFilters>) => refs(filterBankRows(rows, { ...emptyBankFilters, ...overrides }));
  assert.deepEqual(filter({ query: "deposit" }), ["DEP-1", "DEP-2"]);
  assert.deepEqual(filter({ query: "pay-2" }), ["DEP-2"], "payment reference search");
  assert.deepEqual(filter({ direction: "out" }), ["CHK-9", "FEE-1"]);
  assert.deepEqual(filter({ direction: "in", match: "pending" }), ["DEP-3"]);
  assert.deepEqual(filter({ match: "unmatched" }), ["FEE-1"]);
  assert.deepEqual(filter({ from: "2026-02-10", to: "2026-02-28" }), ["CHK-9", "FEE-1"], "both boundaries inclusive");
  assert.deepEqual(filter({ from: "2026-03-01", to: "2026-02-01" }), [], "invalid range");
});

test("reconciliation preview labels the engine's figures and is never shown as reconciled without the API's record", () => {
  const preview = { ledgerCents: 100000, timingCents: -2000, adjustedLedgerCents: 102000, differenceCents: 0, unmatchedBankItems: 0 };
  const ready = reconciliationView(preview, { date: "2026-02-28", endingCents: 102000 }, []);
  assert.equal(ready.status, "ready");
  assert.match(ready.headline, /not reconciled until you complete it/);
  assert.deepEqual(ready.lines.map((line) => [line.key, line.cents]), [
    ["statement", 102000], ["ledger", 100000], ["timing", -2000], ["adjusted", 102000], ["difference", 0],
  ]);
  const done = reconciliationView(preview, { date: "2026-02-28", endingCents: 102000 }, [{ endingDate: "2026-02-28T00:00:00.000Z", endingCents: 102000 }]);
  assert.equal(done.status, "reconciled");
  // A recorded statement for a different date or balance does not count.
  assert.equal(reconciliationView(preview, { date: "2026-02-28", endingCents: 102000 }, [{ endingDate: "2026-01-31", endingCents: 102000 }]).status, "ready");
  assert.equal(reconciliationView(preview, { date: "2026-02-28", endingCents: 102000 }, [{ endingDate: "2026-02-28", endingCents: 1 }]).status, "ready");
});

test("differences, unmatched items, negative and zero statement balances are reported as not ready", () => {
  const off = reconciliationView({ ledgerCents: 0, timingCents: 0, adjustedLedgerCents: 0, differenceCents: -12550, unmatchedBankItems: 2 },
    { date: "2026-02-28", endingCents: -12550 }, []);
  assert.equal(off.status, "not-ready");
  assert.match(off.headline, /nothing has been saved/);
  assert.deepEqual(off.blockers, ["The difference must be $0.00.", "2 posted bank items are not matched to a payment."]);
  assert.equal(off.lines[0].cents, -12550, "overdrawn statement balance keeps its sign");
  const zero = reconciliationView({ ledgerCents: 0, timingCents: 0, adjustedLedgerCents: 0, differenceCents: 0, unmatchedBankItems: 1 },
    { date: "2026-02-28", endingCents: 0 }, []);
  assert.deepEqual([zero.status, zero.blockers], ["not-ready", ["1 posted bank item is not matched to a payment."]]);
});
