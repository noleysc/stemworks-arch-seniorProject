/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use client";

import { ChevronDown, ChevronRight } from "lucide-react";
import { Fragment, useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { dateRangeError } from "@/lib/demo/finance-records";
import {
  buildJournalRows, emptyJournalFilters, filterJournalRows, journalActions, journalStatuses, journalStatusLabels,
  type JournalAction, type JournalFilters, type SourceEntry,
} from "@/lib/demo/finance-journal";
import { cn } from "@/lib/utils";
import { button, Field, input, money } from "./demo-ui";

const statusTone: Record<string, string> = {
  draft: "border-stone-300 bg-white text-stone-700",
  pending_approval: "border-amber-200 bg-amber-50 text-amber-800",
  posted: "border-emerald-200 bg-emerald-50 text-emerald-800",
  rejected: "border-red-200 bg-red-50 text-red-700",
};
const actionLabels: Record<JournalAction, string> = { submit: "Submit", post: "Approve and post", reject: "Reject", reverse: "Post linked reversal" };

/**
 * Read-only journal history. Posted entries are never edited or deleted here; the only change
 * offered for them is the existing linked reversal, for administrators, on manual journals.
 */
export function JournalHistoryTable({ entries, accounts, readonly, admin, onAction }: {
  entries: SourceEntry[]; accounts: { code: string; name: string }[]; readonly: boolean; admin: boolean;
  onAction: (action: JournalAction, entryId: string) => void;
}) {
  const [filters, setFilters] = useState<JournalFilters>(emptyJournalFilters);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const rows = useMemo(() => buildJournalRows(entries), [entries]);
  const visible = useMemo(() => filterJournalRows(rows, filters), [rows, filters]);
  const names = useMemo(() => new Map(accounts.map((account) => [account.code, account.name])), [accounts]);
  const rangeError = dateRangeError(filters.from, filters.to);
  const filtered = filters.query.trim() !== "" || filters.status !== "all" || Boolean(filters.from || filters.to);
  const toggle = (id: string) => setOpen((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  if (!rows.length) {
    return <p className="rounded-xl border border-dashed border-stone-300 p-6 text-center text-sm text-stone-600">No journal entries yet.</p>;
  }
  return <div className="space-y-3">
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))_auto]">
      <Field label="Search journals"><input className={input} type="search" value={filters.query} placeholder="Entry number, description or account code"
        onChange={(event) => setFilters({ ...filters, query: event.target.value })} /></Field>
      <Field label="Status"><select className={input} value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })}>
        <option value="all">All statuses</option>
        {journalStatuses.map((status) => <option key={status} value={status}>{journalStatusLabels[status]}</option>)}
      </select></Field>
      <Field label="From posting date"><input className={input} type="date" value={filters.from} max={filters.to || undefined} aria-invalid={Boolean(rangeError)}
        onChange={(event) => setFilters({ ...filters, from: event.target.value })} /></Field>
      <Field label="Through posting date"><input className={input} type="date" value={filters.to} min={filters.from || undefined} aria-invalid={Boolean(rangeError)}
        onChange={(event) => setFilters({ ...filters, to: event.target.value })} /></Field>
      <button type="button" className={cn(button, "self-end")} disabled={!filtered} onClick={() => setFilters(emptyJournalFilters)}>Clear filters</button>
    </div>
    {rangeError && <p role="alert" className="text-sm text-red-700">{rangeError}</p>}
    <p className="text-xs text-stone-500" aria-live="polite">Showing {visible.length} of {rows.length} entries. Select an entry to see its lines.</p>
    {rangeError ? <p className="rounded-xl border border-dashed border-red-200 p-6 text-center text-sm text-stone-600">Fix the date range to see matching entries.</p>
      : !visible.length ? <div className="rounded-xl border border-dashed border-stone-300 p-6 text-center text-sm text-stone-600">
        <p className="font-medium text-stone-800">No journal entries match your search or filters.</p>
        <button type="button" className={cn(button, "mt-3")} onClick={() => setFilters(emptyJournalFilters)}>Clear filters</button>
      </div> : <div className="rounded-xl border border-stone-200">
        <Table className="min-w-[760px]">
          <TableHeader className="bg-stone-50"><TableRow>
            <TableHead className="w-10"><span className="sr-only">Expand</span></TableHead>
            <TableHead>Entry</TableHead><TableHead>Posting date</TableHead><TableHead>Description</TableHead><TableHead>Status</TableHead>
            <TableHead className="text-right">Total debits</TableHead><TableHead className="text-right">Total credits</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {visible.map((row) => {
              const expanded = open.has(row.id);
              const actions = journalActions(row, { readonly, admin });
              return <Fragment key={row.id}>
                <TableRow className="cursor-pointer" onClick={() => toggle(row.id)}>
                  <TableCell>
                    <button type="button" className="rounded p-1 hover:bg-stone-100" aria-expanded={expanded} aria-controls={`journal-${row.id}`}
                      aria-label={`${expanded ? "Hide" : "Show"} lines for entry ${row.number}`} onClick={(event) => { event.stopPropagation(); toggle(row.id); }}>
                      {expanded ? <ChevronDown aria-hidden className="h-4 w-4" /> : <ChevronRight aria-hidden className="h-4 w-4" />}
                    </button>
                  </TableCell>
                  <TableCell className="font-medium tabular-nums">#{row.number}</TableCell>
                  <TableCell className="whitespace-nowrap tabular-nums">{row.date}</TableCell>
                  <TableCell className="max-w-[18rem]">{row.description}
                    {row.reversalOf !== null && <span className="block text-xs text-stone-500">Reverses #{row.reversalOf}</span>}</TableCell>
                  <TableCell className="whitespace-nowrap">
                    <Badge variant="outline" className={cn("font-medium", statusTone[row.status])}>{journalStatusLabels[row.status] ?? row.status}</Badge>
                    {row.reversed && <span className="block text-xs text-stone-500">Reversed{row.reversedBy !== null ? ` by #${row.reversedBy}` : ""}</span>}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right tabular-nums">{money(row.debitCents)}</TableCell>
                  <TableCell className="whitespace-nowrap text-right tabular-nums">{money(row.creditCents)}</TableCell>
                </TableRow>
                {expanded && <TableRow id={`journal-${row.id}`} className="bg-stone-50/60 hover:bg-stone-50/60">
                  <TableCell />
                  <TableCell colSpan={6} className="space-y-3 py-3">
                    <table className="w-full max-w-2xl text-left text-sm tabular-nums">
                      <thead><tr className="border-b text-stone-600"><th className="py-1 font-medium">Account</th><th className="py-1 text-right font-medium">Debit</th><th className="py-1 text-right font-medium">Credit</th></tr></thead>
                      <tbody>{row.entry.lines.map((line) => <tr key={line.id} className="border-b last:border-0">
                        <td className="py-1">{line.accountCode}{names.get(line.accountCode) ? ` · ${names.get(line.accountCode)}` : ""}</td>
                        <td className="py-1 text-right">{line.debitCents ? money(line.debitCents) : "—"}</td>
                        <td className="py-1 text-right">{line.creditCents ? money(line.creditCents) : "—"}</td>
                      </tr>)}</tbody>
                    </table>
                    {actions.length > 0 && <div className="flex flex-wrap gap-2">
                      {actions.map((action) => <button key={action} type="button" className={button} onClick={() => onAction(action, row.id)}>{actionLabels[action]}</button>)}
                    </div>}
                  </TableCell>
                </TableRow>}
              </Fragment>;
            })}
          </TableBody>
        </Table>
      </div>}
  </div>;
}
