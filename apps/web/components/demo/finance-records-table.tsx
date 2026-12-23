/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use client";

import { ArrowDown, ArrowUp, ArrowUpDown, Download } from "lucide-react";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { financeRecordsCsv, financeRecordsFilename } from "@/lib/demo/finance-csv";
import {
  buildFinanceRecords, dateRangeError, defaultSort, emptyFilters, filterFinanceRecords, localCalendarDate, recordStatuses, recordTypes, sortFinanceRecords,
  statusLabels, typeLabels, type FinanceRecord, type RecordFilters, type RecordSort, type RecordStatus, type SortKey, type SourceDocument,
  type SourcePayment,
} from "@/lib/demo/finance-records";
import { cn } from "@/lib/utils";
import { button, Field, input, money } from "./demo-ui";

const statusTone: Record<RecordStatus, string> = {
  open: "border-stone-300 bg-white text-stone-700",
  "partially-paid": "border-amber-200 bg-amber-50 text-amber-800",
  overdue: "border-red-200 bg-red-50 text-red-700",
  paid: "border-emerald-200 bg-emerald-50 text-emerald-800",
  posted: "border-stone-200 bg-stone-50 text-stone-700",
};

/** Read-only, spreadsheet-style list of posted invoices, bills, payments, expenses and refunds. */
export function FinanceRecordsTable({ documents, payments }: { documents: SourceDocument[]; payments: SourcePayment[] }) {
  const [filters, setFilters] = useState<RecordFilters>(emptyFilters);
  const [sort, setSort] = useState<RecordSort>(defaultSort);
  const records = useMemo(() => buildFinanceRecords(documents, payments, localCalendarDate()), [documents, payments]);
  const visible = useMemo(() => sortFinanceRecords(filterFinanceRecords(records, filters), sort), [records, filters, sort]);
  const rangeError = dateRangeError(filters.from, filters.to);
  const filtered = filters.query.trim() !== "" || filters.type !== "all" || filters.status !== "all" || Boolean(filters.from || filters.to);
  const toggleSort = (key: SortKey) => setSort((current) => current.key === key
    ? { key, direction: current.direction === "asc" ? "desc" : "asc" } : { key, direction: "desc" });

  if (!records.length) {
    return <div className="rounded-xl border border-dashed border-stone-300 p-6 text-center text-sm text-stone-600">
      <p className="font-medium text-stone-800">No financial records yet.</p>
      <p>Posted invoices, bills, payments, expenses and refunds will appear here. Submissions awaiting approval appear once a finance administrator approves them.</p>
    </div>;
  }

  return <div className="space-y-3">
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))_auto]">
      <Field label="Search records">
        <input className={input} type="search" value={filters.query} placeholder="Reference, customer, vendor or description"
          onChange={(event) => setFilters({ ...filters, query: event.target.value })} />
      </Field>
      <Field label="Type">
        <select className={input} value={filters.type} onChange={(event) => setFilters({ ...filters, type: event.target.value as RecordFilters["type"] })}>
          <option value="all">All types</option>
          {recordTypes.map((type) => <option key={type} value={type}>{typeLabels[type]}</option>)}
        </select>
      </Field>
      <Field label="Status">
        <select className={input} value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value as RecordFilters["status"] })}>
          <option value="all">All statuses</option>
          {recordStatuses.map((status) => <option key={status} value={status}>{statusLabels[status]}</option>)}
        </select>
      </Field>
      <Field label="From date">
        <input className={input} type="date" value={filters.from} max={filters.to || undefined} aria-invalid={Boolean(rangeError)}
          onChange={(event) => setFilters({ ...filters, from: event.target.value })} />
      </Field>
      <Field label="Through date">
        <input className={input} type="date" value={filters.to} min={filters.from || undefined} aria-invalid={Boolean(rangeError)}
          onChange={(event) => setFilters({ ...filters, to: event.target.value })} />
      </Field>
      <button type="button" className={cn(button, "self-end")} disabled={!filtered} onClick={() => setFilters(emptyFilters)}>Clear filters</button>
    </div>
    {rangeError && <p role="alert" className="text-sm text-red-700">{rangeError}</p>}
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-xs text-stone-500" aria-live="polite">Showing {visible.length} of {records.length} records. Amounts are listed per record and are not totaled across types.</p>
      <button type="button" className={button} disabled={!visible.length} onClick={() => downloadCsv(visible)}>
        <Download aria-hidden className="h-4 w-4" />Download CSV ({visible.length})
      </button>
    </div>
    {rangeError ? <div className="rounded-xl border border-dashed border-red-200 p-6 text-center text-sm text-stone-600">
      <p className="font-medium text-stone-800">Fix the date range to see matching records.</p>
    </div> : !visible.length ? <div className="rounded-xl border border-dashed border-stone-300 p-6 text-center text-sm text-stone-600">
      <p className="font-medium text-stone-800">No records match your search or filters.</p>
      <button type="button" className={cn(button, "mt-3")} onClick={() => setFilters(emptyFilters)}>Clear filters</button>
    </div> : <div className="rounded-xl border border-stone-200">
      <Table className="min-w-[860px]">
        <TableHeader className="bg-stone-50">
          <TableRow>
            <SortHead label="Date" sortKey="date" sort={sort} onSort={toggleSort} />
            <TableHead>Reference</TableHead>
            <TableHead>Customer / vendor</TableHead>
            <TableHead>Description</TableHead>
            <TableHead>Type</TableHead>
            <TableHead>Status</TableHead>
            <SortHead label="Amount" sortKey="amount" sort={sort} onSort={toggleSort} className="text-right" />
            <TableHead className="text-right">Balance due</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {visible.map((record) => <TableRow key={record.id}>
            <TableCell className="whitespace-nowrap tabular-nums">{record.date}</TableCell>
            <TableCell className="font-medium">{record.reference}</TableCell>
            <TableCell>{record.party || <span className="text-stone-400">—</span>}</TableCell>
            <TableCell className="max-w-[16rem] text-stone-600">{record.description || <span className="text-stone-400">—</span>}</TableCell>
            <TableCell className="whitespace-nowrap">{typeLabels[record.type]}</TableCell>
            <TableCell className="whitespace-nowrap">
              <Badge variant="outline" className={cn("font-medium", statusTone[record.status])}>{statusLabels[record.status]}</Badge>
              {record.dueDate && record.status !== "paid" && <span className="block text-xs text-stone-500">Due {record.dueDate}</span>}
            </TableCell>
            <TableCell className="whitespace-nowrap text-right tabular-nums">{money(record.amountCents)}</TableCell>
            <TableCell className="whitespace-nowrap text-right tabular-nums">{record.balanceCents === null ? <span className="text-stone-400">—</span> : money(record.balanceCents)}</TableCell>
          </TableRow>)}
        </TableBody>
      </Table>
    </div>}
  </div>;
}

/** Downloads exactly the rows on screen, in the same order. Runs entirely in the browser. */
function downloadCsv(records: FinanceRecord[]) {
  const url = URL.createObjectURL(new Blob([financeRecordsCsv(records)], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = financeRecordsFilename(localCalendarDate());
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function SortHead({ label, sortKey, sort, onSort, className }: {
  label: string; sortKey: SortKey; sort: RecordSort; onSort: (key: SortKey) => void; className?: string;
}) {
  const active = sort.key === sortKey;
  const Icon = !active ? ArrowUpDown : sort.direction === "asc" ? ArrowUp : ArrowDown;
  return <TableHead className={className} aria-sort={active ? (sort.direction === "asc" ? "ascending" : "descending") : "none"}>
    <button type="button" className={cn("inline-flex items-center gap-1 rounded hover:text-stone-900", active && "text-stone-900")} onClick={() => onSort(sortKey)}>
      {label}<Icon aria-hidden className="h-3.5 w-3.5" /><span className="sr-only">{active ? `, sorted ${sort.direction === "asc" ? "ascending" : "descending"}` : ", sort"}</span>
    </button>
  </TableHead>;
}
