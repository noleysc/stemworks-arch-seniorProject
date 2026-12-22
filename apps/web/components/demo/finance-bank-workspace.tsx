/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use client";

import { AlertTriangle, ArrowDownLeft, ArrowUpRight, CheckCircle2, CircleDashed } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { parseSignedDollarsToCents } from "@/lib/demo/currency";
import {
  bankImportPayload, buildBankRows, directionLabels, emptyBankFilters, filterBankRows, matchLabels, reconciliationView,
  type BankFilters, type Direction, type MatchStatus, type ReconciledStatement, type SourceBankItem, type StatementPreview,
} from "@/lib/demo/finance-bank";
import { dateRangeError } from "@/lib/demo/finance-records";
import { requestErrorMessage } from "@/lib/http";
import { cn } from "@/lib/utils";
import { button, Field, input, money, panel, postJson, primary, today } from "./demo-ui";
import { DollarField, MoneyInput, readCents } from "./finance-amount-field";

type FormAction = (path: string, payload: object) => Promise<void>;
export type BankWorkspaceData = { items: SourceBankItem[]; statements: ReconciledStatement[] };

const matchTone: Record<MatchStatus, string> = {
  confirmed: "border-emerald-200 bg-emerald-50 text-emerald-800",
  exact: "border-sky-200 bg-sky-50 text-sky-800",
  suggested: "border-amber-200 bg-amber-50 text-amber-800",
  unmatched: "border-stone-300 bg-white text-stone-700",
  pending: "border-stone-200 bg-stone-50 text-stone-600",
};
const signed = (cents: number) => `${cents > 0 ? "+" : cents < 0 ? "−" : ""}${money(Math.abs(cents))}`;

function formValues(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  return Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
}

/** Simulated bank import, activity table and statement reconciliation. Matching and reconciliation are the existing engine's. */
export function BankWorkspace({ data, admin, action }: { data: BankWorkspaceData; admin: boolean; action: FormAction }) {
  return <>
    {admin && <BankImportForm action={action} />}
    <section className={panel}>
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">Simulated bank activity</h2>
        <p className="text-sm text-stone-600">Demo bank data only; no real bank is connected. <strong className="font-medium">Money in</strong> (deposits) is shown with +,
          {" "}<strong className="font-medium">money out</strong> (payments and withdrawals) with {"−"}.</p>
      </div>
      <BankActivityTable items={data.items} admin={admin} action={action} />
    </section>
    <ReconciliationPanel statements={data.statements} admin={admin} action={action} />
  </>;
}

function BankImportForm({ action }: { action: FormAction }) {
  const [direction, setDirection] = useState<Direction>("in");
  return <section className={panel}>
    <h2 className="text-lg font-semibold">Import a simulated bank transaction</h2>
    <form className="grid gap-2 sm:grid-cols-3" onSubmit={(event) => {
      const values = formValues(event);
      const cents = readCents(event);
      if (cents === null) return;
      void action("reconciliation/import", bankImportPayload(values, direction, cents));
    }}>
      <Field label="Bank reference"><input className={input} name="reference" required /></Field>
      <Field label="Common payment reference"><input className={input} name="paymentRef" /></Field>
      <Field label="Bank date"><input className={input} name="date" type="date" defaultValue={today()} required /></Field>
      <Field label="Description"><input className={input} name="description" required /></Field>
      <Field label="Direction"><select className={input} value={direction} onChange={(event) => setDirection(event.target.value === "out" ? "out" : "in")}>
        <option value="in">Money in: deposit or customer receipt</option>
        <option value="out">Money out: payment, expense or withdrawal</option>
      </select></Field>
      <DollarField label="Amount (USD)" />
      <Field label="Bank status"><select className={input} name="status"><option value="posted">Posted</option><option value="pending">Pending</option></select></Field>
      <p className="self-end text-xs text-stone-500 sm:col-span-2">Enter the amount as a positive number; the direction sets whether it is recorded as money in or money out.</p>
      <button className={primary}>Import simulated activity</button>
    </form>
  </section>;
}

function BankActivityTable({ items, admin, action }: { items: SourceBankItem[]; admin: boolean; action: FormAction }) {
  const [filters, setFilters] = useState<BankFilters>(emptyBankFilters);
  const rows = useMemo(() => buildBankRows(items), [items]);
  const visible = useMemo(() => filterBankRows(rows, filters), [rows, filters]);
  const rangeError = dateRangeError(filters.from, filters.to);
  const filtered = filters.query.trim() !== "" || filters.direction !== "all" || filters.match !== "all" || Boolean(filters.from || filters.to);
  if (!rows.length) return <p className="rounded-xl border border-dashed border-stone-300 p-6 text-center text-sm text-stone-600">No imported bank activity yet.</p>;
  return <div className="space-y-3">
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))_auto]">
      <Field label="Search bank activity"><input className={input} type="search" value={filters.query} placeholder="Bank reference, payment reference or description"
        onChange={(event) => setFilters({ ...filters, query: event.target.value })} /></Field>
      <Field label="Direction"><select className={input} value={filters.direction} onChange={(event) => setFilters({ ...filters, direction: event.target.value as BankFilters["direction"] })}>
        <option value="all">Money in and out</option><option value="in">{directionLabels.in}</option><option value="out">{directionLabels.out}</option>
      </select></Field>
      <Field label="Match status"><select className={input} value={filters.match} onChange={(event) => setFilters({ ...filters, match: event.target.value as BankFilters["match"] })}>
        <option value="all">All statuses</option>
        {(Object.keys(matchLabels) as MatchStatus[]).map((match) => <option key={match} value={match}>{matchLabels[match]}</option>)}
      </select></Field>
      <Field label="From bank date"><input className={input} type="date" value={filters.from} max={filters.to || undefined} aria-invalid={Boolean(rangeError)}
        onChange={(event) => setFilters({ ...filters, from: event.target.value })} /></Field>
      <Field label="Through bank date"><input className={input} type="date" value={filters.to} min={filters.from || undefined} aria-invalid={Boolean(rangeError)}
        onChange={(event) => setFilters({ ...filters, to: event.target.value })} /></Field>
      <button type="button" className={cn(button, "self-end")} disabled={!filtered} onClick={() => setFilters(emptyBankFilters)}>Clear filters</button>
    </div>
    {rangeError && <p role="alert" className="text-sm text-red-700">{rangeError}</p>}
    <p className="text-xs text-stone-500" aria-live="polite">Showing {visible.length} of {rows.length} bank transactions.</p>
    {rangeError ? <p className="rounded-xl border border-dashed border-red-200 p-6 text-center text-sm text-stone-600">Fix the date range to see matching bank activity.</p>
      : !visible.length ? <div className="rounded-xl border border-dashed border-stone-300 p-6 text-center text-sm text-stone-600">
        <p className="font-medium text-stone-800">No bank activity matches your search or filters.</p>
        <button type="button" className={cn(button, "mt-3")} onClick={() => setFilters(emptyBankFilters)}>Clear filters</button>
      </div> : <div className="rounded-xl border border-stone-200">
        <Table className="min-w-[900px]">
          <TableHeader className="bg-stone-50"><TableRow>
            <TableHead>Date</TableHead><TableHead>Bank reference</TableHead><TableHead>Payment reference</TableHead><TableHead>Description</TableHead>
            <TableHead>Direction</TableHead><TableHead className="text-right">Amount</TableHead><TableHead>Bank status</TableHead><TableHead>Match</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {visible.map((row) => <TableRow key={row.id}>
              <TableCell className="whitespace-nowrap tabular-nums">{row.date}</TableCell>
              <TableCell className="font-medium">{row.reference}</TableCell>
              <TableCell>{row.paymentRef || <span className="text-stone-400">—</span>}</TableCell>
              <TableCell className="max-w-[16rem] text-stone-600">{row.description}</TableCell>
              <TableCell className="whitespace-nowrap"><span className="inline-flex items-center gap-1">
                {row.direction === "in" ? <ArrowDownLeft aria-hidden className="h-4 w-4 text-emerald-700" /> : <ArrowUpRight aria-hidden className="h-4 w-4 text-red-700" />}
                {directionLabels[row.direction]}</span></TableCell>
              <TableCell className="whitespace-nowrap text-right font-medium tabular-nums">{signed(row.amountCents)}</TableCell>
              <TableCell className="whitespace-nowrap capitalize">{row.status}</TableCell>
              <TableCell className="min-w-[10rem]">
                <Badge variant="outline" className={cn("font-medium", matchTone[row.match])}>{matchLabels[row.match]}</Badge>
                {admin && !row.confirmed && row.candidates.length > 0 && <div className="mt-2 flex flex-wrap gap-1">
                  {row.candidates.map((candidate) => <button key={candidate.id} type="button" className={button}
                    onClick={() => void action("reconciliation/match", { itemId: row.id, paymentId: candidate.id })}>Confirm {candidate.reference}</button>)}
                </div>}
              </TableCell>
            </TableRow>)}
          </TableBody>
        </Table>
      </div>}
  </div>;
}

function ReconciliationPanel({ statements, admin, action }: { statements: ReconciledStatement[]; admin: boolean; action: FormAction }) {
  const [date, setDate] = useState(today);
  const [ending, setEnding] = useState("");
  const [preview, setPreview] = useState<{ result: StatementPreview; date: string; endingCents: number }>();
  const [error, setError] = useState("");
  const parsed = parseSignedDollarsToCents(ending, { allowZero: true });
  const inputError = ending.trim() && !parsed.ok ? parsed.error : "";
  const stale = preview && (preview.date !== date || !parsed.ok || preview.endingCents !== parsed.cents);
  const view = preview && reconciliationView(preview.result, preview, statements);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const confirm = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "confirm";
    if (!parsed.ok) { setError(parsed.error); return; }
    const payload = { date, endingCents: parsed.cents, confirm };
    setError("");
    // Completing is recorded only by the API; the result shows as reconciled once the refreshed statement list includes it.
    if (confirm) { await action("reconciliation/statement", payload); return; }
    try { setPreview({ result: await postJson<StatementPreview>("/api/v1/financial/reconciliation/statement", payload), date, endingCents: parsed.cents }); }
    catch (cause) { setError(requestErrorMessage(cause, "Could not preview statement.")); }
  }

  const StatusIcon = view?.status === "reconciled" ? CheckCircle2 : view?.status === "ready" ? CircleDashed : AlertTriangle;
  return <section className={panel}>
    <h2 className="text-lg font-semibold">Bank reconciliation</h2>
    <form className="grid gap-2 sm:grid-cols-3" onSubmit={(event) => void submit(event)}>
      <Field label="Statement ending date"><input className={input} type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></Field>
      <Field label="Statement ending balance (USD)"><MoneyInput value={ending} required invalid={Boolean(inputError)} onChange={setEnding} />
        <span className={cn("block text-xs font-normal", inputError ? "text-red-700" : "text-stone-500")}>{inputError || "Use a leading minus for an overdrawn balance; $0.00 is allowed."}</span></Field>
      <div className="flex flex-wrap items-end gap-2"><button className={button} value="preview">Preview difference</button>{admin && <button className={primary} value="confirm">Complete reconciliation</button>}</div>
    </form>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {view && preview && <div className={cn("space-y-3 rounded-xl border p-3 text-sm", stale && "opacity-60")} role="status" aria-live="polite">
      <p className={cn("flex items-start gap-2 font-semibold", view.status === "not-ready" ? "text-amber-900" : view.status === "reconciled" ? "text-emerald-800" : "text-stone-800")}>
        <StatusIcon aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />{stale ? "Inputs changed since this preview. Preview again to update it." : view.headline}</p>
      <p className="text-xs text-stone-500">Preview for the statement ending {preview.date} at {money(preview.endingCents)}.</p>
      <table className="w-full max-w-xl text-left tabular-nums">
        <tbody>{view.lines.map((line) => <tr key={line.key} className={cn("border-b last:border-0", line.key === "difference" && "font-semibold")}>
          <th scope="row" className="py-1.5 pr-3 font-normal">{line.label}<span className="block text-xs text-stone-500">{line.help}</span></th>
          <td className="py-1.5 text-right">{money(line.cents)}</td>
        </tr>)}
        <tr><th scope="row" className="py-1.5 pr-3 font-normal">Unmatched posted bank items</th><td className="py-1.5 text-right">{preview.result.unmatchedBankItems}</td></tr></tbody>
      </table>
      {view.blockers.length > 0 && !stale && <ul className="list-disc pl-5 text-xs text-amber-900">{view.blockers.map((blocker) => <li key={blocker}>{blocker}</li>)}</ul>}
    </div>}
    <div className="space-y-2 border-t pt-3">
      <h3 className="text-sm font-semibold">Reconciled statements</h3>
      {!statements.length ? <p className="text-sm text-stone-600">No statements have been reconciled yet.</p>
        : <table className="w-full max-w-xl text-left text-sm tabular-nums">
          <thead><tr className="border-b text-stone-600"><th className="py-1 font-medium">Statement ending</th><th className="py-1 text-right font-medium">Ending balance</th><th className="py-1 text-right font-medium">Adjusted ledger</th></tr></thead>
          <tbody>{statements.map((statement) => <tr key={statement.endingDate} className="border-b last:border-0">
            <td className="py-1">{statement.endingDate.slice(0, 10)}</td><td className="py-1 text-right">{money(statement.endingCents)}</td>
            <td className="py-1 text-right">{statement.adjustedLedgerCents === undefined ? "—" : money(statement.adjustedLedgerCents)}</td>
          </tr>)}</tbody>
        </table>}
    </div>
  </section>;
}
