/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

/*
 * Presentation for the simulated bank workspace. Bank amounts are signed integer cents:
 * positive is money in (a deposit), negative is money out (a withdrawal or payment).
 * Matching and reconciliation results come from lib/demo/reconciliation.ts unchanged;
 * nothing here decides whether a statement is reconciled.
 */

import { dateRangeError } from "./finance-records";

export type Direction = "in" | "out";
export const directionLabels: Record<Direction, string> = { in: "Money in", out: "Money out" };

/** Applies the chosen direction to a positive amount: money out is sent as a negative amount. */
export function signedBankCents(direction: Direction, cents: number) {
  if (!Number.isSafeInteger(cents) || cents <= 0) throw new Error("Bank amounts must be positive whole cents before a direction is applied.");
  return direction === "out" ? -cents : cents;
}

/**
 * The existing POST reconciliation/import payload: the same fields as before, with the amount
 * now converted from a positive dollar entry plus a direction instead of typed signed cents.
 */
export function bankImportPayload(values: Record<string, string>, direction: Direction, cents: number) {
  return {
    reference: values.reference, paymentRef: values.paymentRef || undefined, date: values.date,
    description: values.description, amountCents: signedBankCents(direction, cents), status: values.status,
  };
}

export const bankDirection = (amountCents: number): Direction => amountCents < 0 ? "out" : "in";

export type SourceBankItem = {
  id: string; reference: string; paymentRef: string | null; date: string; description: string; amountCents: number;
  status: string; state: string; confirmed: boolean; candidates: { id: string; reference: string; date: string }[];
};
export type MatchStatus = "confirmed" | "exact" | "suggested" | "unmatched" | "pending";
export const matchLabels: Record<MatchStatus, string> = {
  confirmed: "Confirmed match", exact: "Exact match", suggested: "Suggested match", unmatched: "Unmatched", pending: "Pending bank activity",
};
export type BankRow = SourceBankItem & { date: string; direction: Direction; match: MatchStatus };

/** Same labels as before: a confirmed match first, then pending activity, then the engine's match state. */
export function bankMatchStatus(item: Pick<SourceBankItem, "confirmed" | "status" | "state">): MatchStatus {
  if (item.confirmed) return "confirmed";
  if (item.status === "pending") return "pending";
  return item.state === "Exact match" ? "exact" : item.state === "Suggested match" ? "suggested" : "unmatched";
}

export function buildBankRows(items: SourceBankItem[]): BankRow[] {
  return items.map((item) => ({ ...item, date: item.date.slice(0, 10), direction: bankDirection(item.amountCents), match: bankMatchStatus(item) }));
}

export type BankFilters = { query: string; direction: Direction | "all"; match: MatchStatus | "all"; from: string; to: string };
export const emptyBankFilters: BankFilters = { query: "", direction: "all", match: "all", from: "", to: "" };

export function filterBankRows(rows: BankRow[], filters: BankFilters): BankRow[] {
  if (dateRangeError(filters.from, filters.to)) return [];
  const words = filters.query.toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter((row) => {
    if (filters.direction !== "all" && row.direction !== filters.direction) return false;
    if (filters.match !== "all" && row.match !== filters.match) return false;
    if (filters.from && row.date < filters.from) return false;
    if (filters.to && row.date > filters.to) return false;
    const haystack = [row.reference, row.paymentRef ?? "", row.description].join(" ").toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}

/** The engine's statement preview (reconcileStatement with confirm: false). */
export type StatementPreview = { ledgerCents: number; timingCents: number; adjustedLedgerCents: number; differenceCents: number; unmatchedBankItems: number };
export type ReconciledStatement = { endingDate: string; endingCents: number; adjustedLedgerCents?: number; actor?: string };

export type ReconciliationView = {
  lines: { key: string; label: string; cents: number; help: string }[];
  status: "ready" | "not-ready" | "reconciled";
  headline: string;
  blockers: string[];
};

/**
 * Labels the engine's preview figures. "ready" only means the engine's own completion conditions
 * (zero difference, no unmatched posted bank items) currently hold; the statement is reported as
 * reconciled only when the API's list of reconciled statements contains that ending date.
 */
export function reconciliationView(preview: StatementPreview, input: { date: string; endingCents: number }, reconciled: ReconciledStatement[]): ReconciliationView {
  const lines = [
    { key: "statement", label: "Statement ending balance", cents: input.endingCents, help: "The balance you entered from the bank statement." },
    { key: "ledger", label: "Ledger cash balance", cents: preview.ledgerCents, help: "Posted cash in the books through the statement date." },
    { key: "timing", label: "Payments not yet on a bank statement", cents: preview.timingCents, help: "Recorded payments with no bank activity by that date (timing items)." },
    { key: "adjusted", label: "Adjusted ledger balance", cents: preview.adjustedLedgerCents, help: "Ledger cash balance minus timing items." },
    { key: "difference", label: "Difference", cents: preview.differenceCents, help: "Statement ending balance minus adjusted ledger balance." },
  ];
  const done = reconciled.find((statement) => statement.endingDate.slice(0, 10) === input.date && statement.endingCents === input.endingCents);
  if (done) return { lines, status: "reconciled", headline: `Reconciled: statement ending ${input.date} was completed and recorded.`, blockers: [] };
  const blockers: string[] = [];
  if (preview.differenceCents !== 0) blockers.push("The difference must be $0.00.");
  if (preview.unmatchedBankItems > 0) {
    blockers.push(`${preview.unmatchedBankItems} posted bank ${preview.unmatchedBankItems === 1 ? "item is" : "items are"} not matched to a payment.`);
  }
  return blockers.length
    ? { lines, status: "not-ready", headline: "Not ready to reconcile. This is a preview; nothing has been saved.", blockers }
    : { lines, status: "ready", headline: "Ready to complete. This is a preview; the statement is not reconciled until you complete it.", blockers };
}
