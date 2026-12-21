/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  buildFinanceRecords, dateRangeError, documentStatus, emptyFilters, filterFinanceRecords, localCalendarDate, sortFinanceRecords,
  type SourceDocument, type SourcePayment,
} from "./finance-records";

// Fixtures mirror the shape returned by GET /api/v1/financial/documents (dates serialized as ISO strings).
const iso = (date: string) => `${date}T00:00:00.000Z`;
const documents: SourceDocument[] = [
  { id: "d1", kind: "invoice", reference: "INV-100", party: "Acme Co", issueDate: iso("2026-01-10"), dueDate: iso("2026-02-10"),
    amountCents: 10000, outstandingCents: 0, opening: false, lines: [{ description: "Website build" }] },
  { id: "d2", kind: "invoice", reference: "INV-101", party: "Globex", issueDate: iso("2026-01-20"), dueDate: iso("2026-03-01"),
    amountCents: 5000, outstandingCents: 2000, opening: false, lines: [{ description: "Support retainer" }] },
  { id: "d3", kind: "bill", reference: "B-7", party: "Paper Supply", issueDate: iso("2026-01-05"), dueDate: iso("2026-01-25"),
    amountCents: 3000, outstandingCents: 3000, opening: false, lines: [{ description: "Office paper" }] },
  { id: "d4", kind: "invoice", reference: "OPEN-1", party: "Initech", issueDate: iso("2025-12-31"), dueDate: iso("2026-03-31"),
    amountCents: 7000, outstandingCents: 7000, opening: true, lines: [] },
];
const payments: SourcePayment[] = [
  { id: "p1", kind: "receipt", reference: "PAY-1", date: iso("2026-02-01"), amountCents: 2500, invoiceId: "d1", originalId: null },
  { id: "p2", kind: "receipt", reference: "PAY-2", date: iso("2026-02-03"), amountCents: 7500, invoiceId: "d1", originalId: null },
  { id: "p3", kind: "refund", reference: "REF-1", date: iso("2026-02-05"), amountCents: 1000, invoiceId: null, originalId: "p2" },
  { id: "p4", kind: "expense", reference: "EXP-1", date: iso("2026-01-15"), amountCents: 12550, invoiceId: null, originalId: null },
  { id: "p5", kind: "bill-payment", reference: "BP-1", date: iso("2026-01-18"), amountCents: 3000, invoiceId: null, originalId: null },
  { id: "p6", kind: "receipt", reference: "PAY-3", date: iso("2026-01-21"), amountCents: 3000, invoiceId: "d2", originalId: null },
];
const today = "2026-02-15";
const records = buildFinanceRecords(documents, payments, today);
const refs = (list: { reference: string }[]) => list.map((record) => record.reference);
const byRef = (reference: string) => records.find((record) => record.reference === reference)!;

test("every document and payment becomes exactly one row with no merged or summed amounts", () => {
  assert.equal(records.length, documents.length + payments.length);
  // The invoice keeps its own total; its two payments are separate rows (no double-counted revenue).
  assert.equal(byRef("INV-100").amountCents, 10000);
  assert.deepEqual([byRef("PAY-1").amountCents, byRef("PAY-2").amountCents], [2500, 7500]);
  assert.equal(byRef("PAY-1").date, "2026-02-01");
});

test("statuses, links and descriptions are derived only from returned fields", () => {
  assert.equal(byRef("INV-100").status, "paid");
  assert.equal(byRef("INV-100").balanceCents, 0);
  assert.equal(byRef("INV-101").status, "partially-paid");
  assert.equal(byRef("INV-101").balanceCents, 2000);
  assert.equal(byRef("B-7").status, "overdue");
  assert.equal(byRef("OPEN-1").status, "open");
  assert.equal(byRef("OPEN-1").description, "Opening balance");
  assert.equal(byRef("PAY-1").status, "posted");
  assert.equal(byRef("PAY-1").party, "Acme Co");
  assert.equal(byRef("PAY-1").description, "Applied to invoice INV-100");
  assert.equal(byRef("PAY-1").balanceCents, null);
  assert.equal(byRef("REF-1").description, "Refund of payment PAY-2");
  assert.equal(byRef("REF-1").party, "Acme Co");
  assert.equal(byRef("EXP-1").description, "Standalone expense");
  assert.equal(byRef("EXP-1").party, "");
});

test("search matches reference, party, description and type, case-insensitively", () => {
  const search = (query: string) => refs(filterFinanceRecords(records, { ...emptyFilters, query }));
  assert.deepEqual(search("inv-101").sort(), ["INV-101", "PAY-3"].sort());
  assert.deepEqual(search("GLOBEX"), ["INV-101", "PAY-3"]);
  assert.deepEqual(search("office paper"), ["B-7"]);
  assert.deepEqual(search("refund"), ["REF-1"]);
  assert.deepEqual(search("acme payment").sort(), ["PAY-1", "PAY-2", "REF-1"].sort());
  assert.deepEqual(search("   "), refs(records));
  assert.deepEqual(search("no-such-record"), []);
});

test("type and status filters combine with search", () => {
  const filter = (type: string, status: string, query = "") =>
    refs(filterFinanceRecords(records, { query, type: type as never, status: status as never }));
  assert.deepEqual(filter("invoice", "all"), ["INV-100", "INV-101", "OPEN-1"]);
  assert.deepEqual(filter("receipt", "all"), ["PAY-1", "PAY-2", "PAY-3"]);
  assert.deepEqual(filter("all", "overdue"), ["B-7"]);
  assert.deepEqual(filter("invoice", "paid"), ["INV-100"]);
  assert.deepEqual(filter("receipt", "all", "globex"), ["PAY-3"]);
  assert.deepEqual(filter("bill", "paid"), []);
});

test("sorting by date and amount in both directions, with a stable tie-break", () => {
  const sorted = (key: "date" | "amount", direction: "asc" | "desc") => refs(sortFinanceRecords(records, { key, direction }));
  assert.deepEqual(sorted("date", "desc").slice(0, 3), ["REF-1", "PAY-2", "PAY-1"]);
  assert.deepEqual(sorted("date", "asc").slice(0, 3), ["OPEN-1", "B-7", "INV-100"]);
  assert.deepEqual(sorted("amount", "desc").slice(0, 3), ["EXP-1", "INV-100", "PAY-2"]);
  assert.deepEqual(sorted("amount", "asc").slice(0, 2), ["REF-1", "PAY-1"]);
  // B-7, BP-1 and PAY-3 are all $30.00: ties fall back to date (newest first when descending).
  assert.deepEqual(sorted("amount", "desc").filter((ref) => ["B-7", "BP-1", "PAY-3"].includes(ref)), ["PAY-3", "BP-1", "B-7"]);
  assert.deepEqual(sorted("amount", "asc").filter((ref) => ["B-7", "BP-1", "PAY-3"].includes(ref)), ["B-7", "BP-1", "PAY-3"]);
  // Sorting never mutates the input.
  assert.deepEqual(refs(records), refs(buildFinanceRecords(documents, payments, today)));
});

test("Overdue uses the local calendar date, not the UTC date, at the day boundary", () => {
  const originalTz = process.env.TZ;
  process.env.TZ = "America/New_York"; // Fort Myers, FL (UTC-5 in winter)
  try {
    const due = { amountCents: 10000, outstandingCents: 10000, dueDate: iso("2026-01-31") };
    // 11:30 PM local on the due date is already 04:30 on Feb 1 in UTC.
    const lateEvening = new Date(2026, 0, 31, 23, 30);
    assert.equal(lateEvening.toISOString(), "2026-02-01T04:30:00.000Z");
    assert.equal(localCalendarDate(lateEvening), "2026-01-31");
    assert.equal(documentStatus(due, localCalendarDate(lateEvening)), "open", "due today is not overdue yet");
    // The previous UTC-based comparison would have flagged it early.
    assert.equal(documentStatus(due, lateEvening.toISOString().slice(0, 10)), "overdue");
    // Just after local midnight it becomes overdue.
    assert.equal(documentStatus(due, localCalendarDate(new Date(2026, 1, 1, 0, 1))), "overdue");
    // Early morning local time: UTC and local agree on the same day.
    assert.equal(localCalendarDate(new Date(2026, 0, 31, 0, 30)), "2026-01-31");
    // Single-digit months and days are zero-padded.
    assert.equal(localCalendarDate(new Date(2026, 2, 5, 12)), "2026-03-05");
  } finally {
    if (originalTz === undefined) delete process.env.TZ; else process.env.TZ = originalTz;
  }
});

test("date filters are inclusive and combine with search, type, status and sorting", () => {
  const range = (from: string, to: string, extra: Partial<typeof emptyFilters> = {}) =>
    refs(filterFinanceRecords(records, { ...emptyFilters, from, to, ...extra }));
  // Both boundaries are inclusive: records dated exactly on the start or end date are kept.
  assert.deepEqual(range("2026-01-10", "2026-01-20"), ["INV-100", "INV-101", "EXP-1", "BP-1"]);
  assert.deepEqual(range("2026-02-05", "2026-02-05"), ["REF-1"], "a one-day range");
  assert.deepEqual(range("2026-02-01", ""), ["PAY-1", "PAY-2", "REF-1"], "open-ended start");
  assert.deepEqual(range("", "2026-01-05"), ["B-7", "OPEN-1"], "open-ended end");
  assert.deepEqual(range("2026-01-01", "2026-01-31", { type: "invoice" }), ["INV-100", "INV-101"]);
  assert.deepEqual(range("2026-01-01", "2026-01-31", { status: "overdue" }), ["B-7"]);
  assert.deepEqual(range("2026-01-01", "2026-12-31", { query: "acme" }), ["INV-100", "PAY-1", "PAY-2", "REF-1"]);
  assert.deepEqual(range("2027-01-01", "2027-12-31"), [], "no records in range");
  const sorted = sortFinanceRecords(filterFinanceRecords(records, { ...emptyFilters, from: "2026-01-15", to: "2026-02-03" }), { key: "amount", direction: "desc" });
  assert.deepEqual(refs(sorted), ["EXP-1", "PAY-2", "INV-101", "PAY-3", "BP-1", "PAY-1"]);
});

test("invalid date ranges are reported and match no records", () => {
  assert.equal(dateRangeError("", ""), null);
  assert.equal(dateRangeError("2026-01-31", "2026-01-31"), null);
  assert.equal(dateRangeError("2026-02-01", "2026-01-31"), "The start date must be on or before the end date.");
  for (const bad of ["2026-02-30", "2026-13-01", "26-01-01", "January 1", "2026/01/01"]) {
    assert.equal(dateRangeError(bad, ""), "Enter dates as valid calendar dates (YYYY-MM-DD).", bad);
  }
  assert.deepEqual(filterFinanceRecords(records, { ...emptyFilters, from: "2026-02-01", to: "2026-01-31" }), []);
  assert.deepEqual(filterFinanceRecords(records, { ...emptyFilters, from: "2026-02-30" }), []);
  // Clearing filters (emptyFilters) restores every record.
  assert.equal(filterFinanceRecords(records, emptyFilters).length, records.length);
});
