/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import { journalInput } from "./finance-input";
import {
  analyzeJournal, buildJournalRows, emptyJournalFilters, filterJournalRows, journalActions, type JournalDraftLine, type SourceEntry,
} from "./finance-journal";

const line = (key: string, accountCode: string, debit = "", credit = ""): JournalDraftLine => ({ key, accountCode, debit, credit });

test("a balanced journal produces exact integer-cent lines accepted by the API schema", () => {
  const analysis = analyzeJournal([line("a", "6000", "125.50", "0"), line("b", "1000", "", "$125.50")]);
  assert.equal(analysis.state, "balanced");
  assert.deepEqual([analysis.debitCents, analysis.creditCents, analysis.differenceCents], [12550, 12550, 0]);
  assert.deepEqual(analysis.payload, [
    { accountCode: "6000", debitCents: 12550, creditCents: 0 }, { accountCode: "1000", debitCents: 0, creditCents: 12550 },
  ]);
  assert.deepEqual(analysis.messages, []);
  const parsed = journalInput.parse({ date: "2026-01-31", description: "Accrual", lines: analysis.payload, submit: false });
  assert.equal(parsed.lines[0].debitCents, 12550);
});

test("unbalanced journals report totals and direction of the difference, and send nothing", () => {
  const analysis = analyzeJournal([line("a", "6000", "100"), line("b", "1000", "", "75.25")]);
  assert.equal(analysis.state, "unbalanced");
  assert.deepEqual([analysis.debitCents, analysis.creditCents, analysis.differenceCents], [10000, 7525, 2475]);
  assert.equal(analysis.payload, null);
  assert.deepEqual(analysis.messages, ["Debits and credits must be equal."]);
  assert.equal(analyzeJournal([line("a", "6000", "1"), line("b", "1000", "", "2")]).differenceCents, -100, "more credits than debits");
});

test("incomplete journals explain each problem: missing accounts, empty, double-sided, invalid or negative amounts", () => {
  const analysis = analyzeJournal([
    line("a", "", "10"), line("b", "1000"), line("c", "3000", "5", "5"), line("d", "6000", "12.345"), line("e", "6000", "-3"),
  ]);
  assert.equal(analysis.state, "incomplete");
  assert.equal(analysis.payload, null);
  assert.deepEqual(analysis.lines.map((check) => check.errors), [
    ["Choose an account."],
    ["Enter a debit or a credit amount."],
    ["Enter either a debit or a credit on a line, not both."],
    ["Debit: Use at most two decimal places."],
    ["Debit: Enter a positive amount; use the other column for the opposite side."],
  ]);
  assert.ok(analysis.messages.includes("5 lines need attention."));
});

test("line-count limits match the API (2 to 20 lines)", () => {
  const one = analyzeJournal([line("a", "6000", "10")]);
  assert.equal(one.state, "incomplete");
  assert.ok(one.messages.includes("Add at least 2 lines."));
  assert.equal(analyzeJournal([]).state, "incomplete");
  const many = Array.from({ length: 21 }, (_, index) => line(String(index), "6000", index % 2 ? "" : "1", index % 2 ? "1" : ""));
  assert.ok(analyzeJournal(many).messages.includes("Use at most 20 lines."));
  const twenty = Array.from({ length: 20 }, (_, index) => line(String(index), index % 2 ? "1000" : "6000", index % 2 ? "" : "1", index % 2 ? "1" : ""));
  assert.equal(analyzeJournal(twenty).state, "balanced");
});

test("zero on the unused side is allowed, but a line that is zero on both sides is not", () => {
  assert.equal(analyzeJournal([line("a", "6000", "50", "0.00"), line("b", "1000", "0", "50")]).state, "balanced");
  assert.equal(analyzeJournal([line("a", "6000", "0", "0"), line("b", "1000", "0", "0")]).state, "incomplete");
});

const entry = (overrides: Partial<SourceEntry> & Pick<SourceEntry, "id" | "number">): SourceEntry => ({
  postingDate: "2026-01-10T00:00:00.000Z", description: "Manual entry", status: "posted", source: "manual", reversalOfId: null, reversal: [],
  lines: [{ id: `${overrides.id}-1`, accountCode: "6000", debitCents: 5000, creditCents: 0 }, { id: `${overrides.id}-2`, accountCode: "1000", debitCents: 0, creditCents: 5000 }],
  ...overrides,
});
const entries: SourceEntry[] = [
  entry({ id: "e1", number: 1, description: "Office rent", postingDate: "2026-01-05T00:00:00.000Z", reversal: [{ id: "e3" }] }),
  entry({ id: "e2", number: 2, description: "Accrued wages", status: "draft", postingDate: "2026-01-20T00:00:00.000Z" }),
  entry({ id: "e3", number: 3, description: "Reversal of entry 1: Office rent", source: "reversal", reversalOfId: "e1", postingDate: "2026-02-01T00:00:00.000Z",
    lines: [{ id: "e3-1", accountCode: "1000", debitCents: 5000, creditCents: 0 }, { id: "e3-2", accountCode: "6000", debitCents: 0, creditCents: 5000 }] }),
  entry({ id: "e4", number: 4, description: "Invoice INV-1", source: "invoice", postingDate: "2026-02-03T00:00:00.000Z",
    lines: [{ id: "e4-1", accountCode: "1100", debitCents: 12550, creditCents: 0 }, { id: "e4-2", accountCode: "4000", debitCents: 0, creditCents: 12550 }] }),
  entry({ id: "e5", number: 5, description: "Equipment", status: "pending_approval", postingDate: "2026-02-03T00:00:00.000Z" }),
  entry({ id: "e6", number: 6, description: "Wrong account", status: "rejected", postingDate: "2026-02-04T00:00:00.000Z" }),
];
const rows = buildJournalRows(entries);
const numbers = (list: { number: number }[]) => list.map((row) => row.number);

test("history rows total each entry's lines and link reversals both ways", () => {
  const byNumber = (number: number) => rows.find((row) => row.number === number)!;
  assert.deepEqual([byNumber(4).debitCents, byNumber(4).creditCents], [12550, 12550]);
  assert.equal(byNumber(1).date, "2026-01-05");
  assert.deepEqual([byNumber(1).reversed, byNumber(1).reversedBy], [true, 3]);
  assert.equal(byNumber(3).reversalOf, 1);
  assert.deepEqual([byNumber(2).reversed, byNumber(2).reversedBy, byNumber(2).reversalOf], [false, null, null]);
});

test("journal history search, status and inclusive date filters combine", () => {
  const filter = (overrides: Partial<typeof emptyJournalFilters>) => numbers(filterJournalRows(rows, { ...emptyJournalFilters, ...overrides }));
  assert.deepEqual(filter({}), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(filter({ query: "rent" }), [1, 3]);
  assert.deepEqual(filter({ query: "#4" }), [4]);
  assert.deepEqual(filter({ query: "1100" }), [4], "account code search");
  assert.deepEqual(filter({ status: "posted" }), [1, 3, 4]);
  assert.deepEqual(filter({ status: "pending_approval" }), [5]);
  assert.deepEqual(filter({ from: "2026-02-01", to: "2026-02-03" }), [3, 4, 5], "both boundaries inclusive");
  assert.deepEqual(filter({ from: "2026-02-03", to: "2026-02-03", status: "posted" }), [4]);
  assert.deepEqual(filter({ from: "2026-02-05", to: "2026-02-01" }), [], "invalid range matches nothing");
  assert.deepEqual(filter({ from: "2026-02-30" }), [], "invalid date matches nothing");
});

test("read-only users get no journal actions; staff can only submit drafts; posted entries can only be reversed", () => {
  const viewer = { readonly: true, admin: false };
  const staff = { readonly: false, admin: false };
  const admin = { readonly: false, admin: true };
  for (const row of rows) assert.deepEqual(journalActions(row, viewer), [], `viewer/historical on #${row.number}`);
  const actions = (number: number, access: typeof admin) => journalActions(rows.find((row) => row.number === number)!, access);
  assert.deepEqual(actions(2, staff), ["submit"]);
  assert.deepEqual(actions(5, staff), []);
  assert.deepEqual(actions(1, staff), []);
  assert.deepEqual(actions(2, admin), ["submit", "post", "reject"]);
  assert.deepEqual(actions(5, admin), ["post", "reject"]);
  assert.deepEqual(actions(1, admin), [], "already reversed");
  assert.deepEqual(actions(3, admin), [], "reversal entries are not manual");
  assert.deepEqual(actions(4, admin), [], "operational journals are corrected through their workflow");
  assert.deepEqual(actions(6, admin), [], "rejected");
  assert.deepEqual(journalActions({ status: "posted", source: "manual", reversed: false }, admin), ["reverse"]);
  for (const row of rows) for (const access of [viewer, staff, admin]) {
    assert.ok(!journalActions(row, access).some((action) => (action as string) === "edit" || (action as string) === "delete"));
  }
});
