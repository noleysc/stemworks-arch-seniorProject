/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { statusLabels, typeLabels, type FinanceRecord } from "./finance-records";

/*
 * CSV export of the Transactions records table. One line per record, exactly as filtered and
 * sorted on screen. There is deliberately no totals row: invoices, bills and the payments
 * applied to them are different events, so adding them together would double-count.
 */

/** Integer cents as a plain decimal dollar string ("12550" -> "125.50"), without floating point. */
export function centsToDollars(cents: number): string {
  if (!Number.isSafeInteger(cents)) throw new Error("Amounts must be whole cents.");
  const magnitude = Math.abs(cents);
  return `${cents < 0 ? "-" : ""}${Math.trunc(magnitude / 100)}.${String(magnitude % 100).padStart(2, "0")}`;
}

// Spreadsheet apps execute cells that begin with these characters (OWASP CSV injection),
// including after leading whitespace or control characters, and their full-width forms.
const formulaStart = /^[\s\u0000-\u001f]*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]/;

/** Quotes a text cell and neutralizes formula triggers by prefixing a single quote. */
export function textCell(value: string): string {
  const safe = formulaStart.test(value) || /^[\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

/** Amount cells are generated here from integer cents, so they are numeric by construction. */
const amountCell = (cents: number | null) => cents === null ? "" : centsToDollars(cents);

export const csvColumns = [
  "Date", "Reference", "Customer/vendor", "Description", "Type", "Status", "Due date", "Amount (USD)", "Balance due (USD)",
] as const;

export function financeRecordsCsv(records: FinanceRecord[]): string {
  const lines = [csvColumns.map(textCell).join(",")];
  for (const record of records) {
    lines.push([
      textCell(record.date), textCell(record.reference), textCell(record.party), textCell(record.description),
      textCell(typeLabels[record.type]), textCell(statusLabels[record.status]), textCell(record.dueDate ?? ""),
      amountCell(record.amountCents), amountCell(record.balanceCents),
    ].join(","));
  }
  // A byte-order mark lets spreadsheet apps read accented customer and vendor names as UTF-8.
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

export function financeRecordsFilename(localDate: string) {
  return `financial-records-${localDate}.csv`;
}
