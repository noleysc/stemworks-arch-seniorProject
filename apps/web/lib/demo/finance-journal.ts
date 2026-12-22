/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

/*
 * Client-side presentation for manual journals. The balance analysis mirrors the server's
 * rules (finance-input.ts `linesInput` and ledger.ts `checkBalance`) so users see problems
 * before submitting; the server still validates and decides every request.
 */

import { parseOptionalDollarsToCents } from "./currency";
import { dateRangeError } from "./finance-records";

export const minJournalLines = 2;
export const maxJournalLines = 20;

export type JournalDraftLine = { key: string; accountCode: string; debit: string; credit: string };
export type LineCheck = { key: string; debitCents: number | null; creditCents: number | null; errors: string[] };
export type JournalState = "balanced" | "unbalanced" | "incomplete";
export type JournalAnalysis = {
  lines: LineCheck[]; debitCents: number; creditCents: number; differenceCents: number;
  state: JournalState; messages: string[];
  /** The exact API line payload, present only when the entry is balanced and complete. */
  payload: { accountCode: string; debitCents: number; creditCents: number }[] | null;
};

export function analyzeJournal(lines: JournalDraftLine[]): JournalAnalysis {
  const checks = lines.map((line): LineCheck => {
    const debit = parseOptionalDollarsToCents(line.debit);
    const credit = parseOptionalDollarsToCents(line.credit);
    const errors: string[] = [];
    if (!line.accountCode) errors.push("Choose an account.");
    if (!debit.ok) errors.push(`Debit: ${debit.error}`);
    if (!credit.ok) errors.push(`Credit: ${credit.error}`);
    if (debit.ok && credit.ok) {
      if (debit.cents > 0 && credit.cents > 0) errors.push("Enter either a debit or a credit on a line, not both.");
      if (debit.cents === 0 && credit.cents === 0) errors.push("Enter a debit or a credit amount.");
    }
    return { key: line.key, debitCents: debit.ok ? debit.cents : null, creditCents: credit.ok ? credit.cents : null, errors };
  });
  const debitCents = checks.reduce((sum, line) => sum + (line.debitCents ?? 0), 0);
  const creditCents = checks.reduce((sum, line) => sum + (line.creditCents ?? 0), 0);
  const differenceCents = debitCents - creditCents;
  const messages: string[] = [];
  if (lines.length < minJournalLines) messages.push(`Add at least ${minJournalLines} lines.`);
  if (lines.length > maxJournalLines) messages.push(`Use at most ${maxJournalLines} lines.`);
  const invalidLines = checks.filter((line) => line.errors.length).length;
  if (invalidLines) messages.push(`${invalidLines} ${invalidLines === 1 ? "line needs" : "lines need"} attention.`);
  const complete = !messages.length;
  if (differenceCents !== 0) messages.push("Debits and credits must be equal.");
  const state: JournalState = !complete ? "incomplete" : differenceCents !== 0 ? "unbalanced" : "balanced";
  return {
    lines: checks, debitCents, creditCents, differenceCents, state, messages,
    payload: state === "balanced" ? lines.map((line, index) => ({
      accountCode: line.accountCode, debitCents: checks[index].debitCents ?? 0, creditCents: checks[index].creditCents ?? 0,
    })) : null,
  };
}

export const journalStatusLabels: Record<string, string> = {
  draft: "Draft", pending_approval: "Awaiting approval", posted: "Posted", rejected: "Rejected",
};
export const journalStatuses = ["draft", "pending_approval", "posted", "rejected"] as const;

export type SourceEntry = {
  id: string; number: number; postingDate: string; description: string; status: string; source: string;
  reversalOfId: string | null; lines: { id: string; accountCode: string; debitCents: number; creditCents: number }[];
  reversal: { id: string }[];
};
export type JournalRow = {
  id: string; number: number; date: string; description: string; status: string; source: string;
  debitCents: number; creditCents: number; reversed: boolean; reversedBy: number | null; reversalOf: number | null; entry: SourceEntry;
};

/** One row per journal entry, with totals summed from the entry's own lines. */
export function buildJournalRows(entries: SourceEntry[]): JournalRow[] {
  const numbers = new Map(entries.map((entry) => [entry.id, entry.number]));
  return entries.map((entry) => ({
    id: entry.id, number: entry.number, date: entry.postingDate.slice(0, 10), description: entry.description,
    status: entry.status, source: entry.source, entry,
    debitCents: entry.lines.reduce((sum, line) => sum + line.debitCents, 0),
    creditCents: entry.lines.reduce((sum, line) => sum + line.creditCents, 0),
    reversed: entry.reversal.length > 0,
    reversedBy: entry.reversal.length ? numbers.get(entry.reversal[0].id) ?? null : null,
    reversalOf: entry.reversalOfId ? numbers.get(entry.reversalOfId) ?? null : null,
  }));
}

export type JournalFilters = { query: string; status: string; from: string; to: string };
export const emptyJournalFilters: JournalFilters = { query: "", status: "all", from: "", to: "" };

/** Search by entry number, description or account code; status and inclusive posting-date filters. */
export function filterJournalRows(rows: JournalRow[], filters: JournalFilters): JournalRow[] {
  if (dateRangeError(filters.from, filters.to)) return [];
  const words = filters.query.toLowerCase().replace(/#/g, " ").split(/\s+/).filter(Boolean);
  return rows.filter((row) => {
    if (filters.status !== "all" && row.status !== filters.status) return false;
    if (filters.from && row.date < filters.from) return false;
    if (filters.to && row.date > filters.to) return false;
    const haystack = [String(row.number), row.description, ...row.entry.lines.map((line) => line.accountCode)].join(" ").toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}

export type JournalAction = "submit" | "post" | "reject" | "reverse";

/**
 * The journal actions shown for an entry; identical to the rules used before this table.
 * `readonly` covers viewers and historical access; `admin` is a writable finance administrator.
 * The API enforces the same permissions independently.
 */
export function journalActions(row: Pick<JournalRow, "status" | "source" | "reversed">,
  access: { readonly: boolean; admin: boolean }): JournalAction[] {
  const actions: JournalAction[] = [];
  if (!access.readonly && row.status === "draft") actions.push("submit");
  if (access.admin && (row.status === "draft" || row.status === "pending_approval")) actions.push("post", "reject");
  if (access.admin && row.status === "posted" && row.source === "manual" && !row.reversed) actions.push("reverse");
  return actions;
}
