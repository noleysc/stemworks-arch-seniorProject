/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import { centsToDollars, csvColumns, financeRecordsCsv, financeRecordsFilename, textCell } from "./finance-csv";
import type { FinanceRecord } from "./finance-records";

const record = (overrides: Partial<FinanceRecord>): FinanceRecord => ({
  id: "document:1", source: "document", date: "2026-01-10", reference: "INV-1", party: "Acme Co", description: "Consulting",
  type: "invoice", status: "open", amountCents: 12550, balanceCents: 12550, dueDate: "2026-02-10", ...overrides,
});
const rows = (csv: string) => csv.replace(/^\uFEFF/, "").split("\r\n").filter(Boolean);

test("cents convert to exact dollar strings without floating point", () => {
  assert.equal(centsToDollars(12550), "125.50");
  assert.equal(centsToDollars(1), "0.01");
  assert.equal(centsToDollars(0), "0.00");
  assert.equal(centsToDollars(29), "0.29");
  assert.equal(centsToDollars(100000000), "1000000.00");
  assert.equal(centsToDollars(-1205), "-12.05");
  assert.throws(() => centsToDollars(1.5));
});

test("text cells are quoted and embedded quotes, commas and line breaks are preserved safely", () => {
  assert.equal(textCell("Acme, Inc."), '"Acme, Inc."');
  assert.equal(textCell('The "Best" Co'), '"The ""Best"" Co"');
  assert.equal(textCell("Line 1\nLine 2"), '"Line 1\nLine 2"');
  assert.equal(textCell(""), '""');
});

test("formula injection is neutralized in untrusted text", () => {
  for (const value of ["=HYPERLINK(\"http://x\")", "+1+1", "-2+3", "@SUM(A1)", "  =1+1", "\t=1", "\r=1", "\tplain", "\uFF1D1+1", "\uFF0Bcmd", "\uFF0D2+3", "\uFF20SUM(A1)"]) {
    assert.ok(textCell(value).startsWith(`"'`), `${JSON.stringify(value)} must be prefixed`);
  }
  for (const value of ["Acme", "INV-100", "Refund of payment PAY-2", "1+1", "a=b"]) {
    assert.ok(!textCell(value).startsWith(`"'`), `${JSON.stringify(value)} must stay unchanged`);
  }
});

test("CSV has a header, one line per record in on-screen order, dollar amounts and no totals row", () => {
  const records = [
    record({}),
    record({ id: "payment:1", source: "payment", date: "2026-01-20", reference: "PAY-1", description: "Applied to invoice INV-1",
      type: "receipt", status: "posted", amountCents: 2550, balanceCents: null, dueDate: null }),
    record({ id: "document:2", reference: "=cmd|' /C calc'!A0", party: "-Evil", description: "@risk", type: "bill", status: "overdue", amountCents: 1, balanceCents: 1 }),
  ];
  const csv = financeRecordsCsv(records);
  assert.ok(csv.startsWith("\uFEFF"), "UTF-8 byte-order mark for spreadsheet apps");
  assert.ok(csv.endsWith("\r\n"));
  const lines = rows(csv);
  assert.equal(lines.length, 1 + records.length, "header + one line per record, no totals");
  assert.equal(lines[0], csvColumns.map((column) => `"${column}"`).join(","));
  assert.equal(lines[1], '"2026-01-10","INV-1","Acme Co","Consulting","Invoice","Open","2026-02-10",125.50,125.50');
  assert.equal(lines[2], '"2026-01-20","PAY-1","Acme Co","Applied to invoice INV-1","Customer payment","Posted","",25.50,');
  assert.equal(lines[3], `"2026-01-10","'=cmd|' /C calc'!A0","'-Evil","'@risk","Bill","Overdue","2026-02-10",0.01,0.01`);
  assert.ok(!/total/i.test(csv));
});

test("an empty selection exports only the header; filename uses the given local date", () => {
  assert.deepEqual(rows(financeRecordsCsv([])), [csvColumns.map((column) => `"${column}"`).join(",")]);
  assert.equal(financeRecordsFilename("2026-12-21"), "financial-records-2026-12-21.csv");
});
