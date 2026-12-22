/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use client";

import { AlertTriangle, CheckCircle2, CircleDashed } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import type { DemoLedgerAccount } from "@/generated/demo-client";
import { parseDollarsToCents } from "@/lib/demo/currency";
import { analyzeJournal, maxJournalLines, type JournalAnalysis, type JournalDraftLine } from "@/lib/demo/finance-journal";
import { cn } from "@/lib/utils";
import { button, Field, input, money, panel, primary, today } from "./demo-ui";
import { MoneyInput } from "./finance-amount-field";

type OpeningInvoice = { key: string; kind: "invoice" | "bill"; reference: string; party: string; issueDate: string; dueDate: string; description: string; amount: string };
const blankLine = (key: string): JournalDraftLine => ({ key, accountCode: "", debit: "", credit: "" });
const controlled = new Set(["1100", "2000"]);
const touched = (line: JournalDraftLine) => Boolean(line.accountCode || line.debit.trim() || line.credit.trim());

const stateStyle = {
  balanced: { label: "Balanced", icon: CheckCircle2, tone: "border-emerald-200 bg-emerald-50 text-emerald-800" },
  unbalanced: { label: "Unbalanced", icon: AlertTriangle, tone: "border-amber-200 bg-amber-50 text-amber-900" },
  incomplete: { label: "Incomplete", icon: CircleDashed, tone: "border-stone-200 bg-stone-50 text-stone-700" },
} as const;

/** Live debit and credit totals, the difference, and whether the entry can be saved. */
function BalanceSummary({ analysis, showMessages }: { analysis: JournalAnalysis; showMessages: boolean }) {
  const style = stateStyle[analysis.state];
  const Icon = style.icon;
  return <div className={cn("space-y-2 rounded-xl border p-3 text-sm", style.tone)} role="status" aria-live="polite">
    <p className="flex items-center gap-2 font-semibold"><Icon aria-hidden className="h-4 w-4" />{style.label}</p>
    <dl className="grid grid-cols-3 gap-2 tabular-nums">
      <div><dt className="text-xs opacity-80">Total debits</dt><dd className="font-medium">{money(analysis.debitCents)}</dd></div>
      <div><dt className="text-xs opacity-80">Total credits</dt><dd className="font-medium">{money(analysis.creditCents)}</dd></div>
      <div><dt className="text-xs opacity-80">Difference</dt><dd className="font-medium">{money(Math.abs(analysis.differenceCents))}
        {analysis.differenceCents !== 0 && <span className="block text-xs font-normal">{analysis.differenceCents > 0 ? "More debits than credits" : "More credits than debits"}</span>}</dd></div>
    </dl>
    {showMessages && analysis.messages.length > 0 && <ul className="list-disc pl-5 text-xs">{analysis.messages.map((message) => <li key={message}>{message}</li>)}</ul>}
  </div>;
}

function JournalLines({ accounts, lines, setLines, analysis, showErrors }: {
  accounts: DemoLedgerAccount[]; lines: JournalDraftLine[]; setLines: (lines: JournalDraftLine[]) => void; analysis: JournalAnalysis; showErrors: boolean;
}) {
  const id = useId();
  return <div className="space-y-2">
    {lines.map((line, index) => {
      function change(change: Partial<JournalDraftLine>) {
        setLines(lines.map((item) => item.key === line.key ? { ...item, ...change } : item));
      }
      const errors = showErrors || touched(line) ? analysis.lines[index]?.errors ?? [] : [];
      const errorId = `${id}-line-${line.key}`;
      return <div key={line.key} className="space-y-1">
        <div className="grid items-end gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
          <Field label={`Line ${index + 1} account`}><select className={input} value={line.accountCode} required aria-describedby={errors.length ? errorId : undefined} onChange={(e) => change({ accountCode: e.target.value })}>
            <option value="">Choose an account</option>{accounts.filter((account) => account.active && !controlled.has(account.code)).map((account) =>
              <option key={account.code} value={account.code}>{account.code} · {account.name}</option>)}
          </select></Field>
          <Field label="Debit (USD)"><MoneyInput value={line.debit} invalid={errors.some((error) => error.startsWith("Debit") || error.includes("not both"))}
            describedBy={errors.length ? errorId : undefined} onChange={(debit) => change({ debit })} /></Field>
          <Field label="Credit (USD)"><MoneyInput value={line.credit} invalid={errors.some((error) => error.startsWith("Credit") || error.includes("not both"))}
            describedBy={errors.length ? errorId : undefined} onChange={(credit) => change({ credit })} /></Field>
          <button type="button" className={button} onClick={() => setLines(lines.filter((item) => item.key !== line.key))}>Remove line</button>
        </div>
        {errors.length > 0 && <p id={errorId} className="text-xs text-red-700">{errors.join(" ")}</p>}
      </div>;
    })}
    <button className={button} type="button" disabled={lines.length >= maxJournalLines} onClick={() => setLines([...lines, blankLine(crypto.randomUUID())])}>Add journal line</button>
    <p className="text-xs text-stone-500">Enter each line as a debit or a credit in dollars; leave the unused side blank or 0. Amounts are saved as exact cents.</p>
  </div>;
}

export function JournalForm({ accounts, onSubmit }: { accounts: DemoLedgerAccount[]; onSubmit: (payload: object) => Promise<void> }) {
  const [lines, setLines] = useState([blankLine("1"), blankLine("2")]);
  const [attempted, setAttempted] = useState(false);
  const analysis = analyzeJournal(lines);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const button = (event.nativeEvent as SubmitEvent).submitter;
    setAttempted(true);
    // Drafts and submissions must both balance; the API applies the same rule.
    if (!analysis.payload) return;
    void onSubmit({ date: values.get("date"), description: values.get("description"), lines: analysis.payload, submit: button?.getAttribute("value") === "submit" });
  }
  return <section className={panel}>
    <h2 className="text-lg font-semibold">Prepare a manual journal</h2>
    <form className="space-y-3" onSubmit={submit}>
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="Posting date"><input className={input} name="date" type="date" defaultValue={today()} required /></Field>
        <Field label="Journal description"><input className={input} name="description" required /></Field>
      </div>
      <JournalLines {...{ accounts, lines, setLines, analysis }} showErrors={attempted} />
      <BalanceSummary analysis={analysis} showMessages={attempted || analysis.state === "unbalanced"} />
      <div className="flex flex-wrap gap-2"><button className={button} value="draft">Save draft</button><button className={primary} value="submit">Submit for approval</button></div>
    </form>
  </section>;
}

export function OpeningForm({ accounts, onSubmit }: { accounts: DemoLedgerAccount[]; onSubmit: (payload: object) => Promise<void> }) {
  const [date, setDate] = useState(today);
  const [lines, setLines] = useState<JournalDraftLine[]>([]);
  const [invoices, setInvoices] = useState<OpeningInvoice[]>([]);
  const [attempted, setAttempted] = useState(false);
  const analysis = analyzeJournal(lines);
  const amountError = (invoice: OpeningInvoice) => {
    const result = parseDollarsToCents(invoice.amount);
    return result.ok ? null : result.error;
  };
  return <section className={panel}>
    <h2 className="text-lg font-semibold">Opening balances</h2>
    <p className="text-sm">Do this before entering activity. Enter cash, liabilities and equity as balanced lines. List outstanding receivables or payables below so they aren’t counted twice.</p>
    <form className="space-y-3" onSubmit={(event) => {
      event.preventDefault();
      setAttempted(true);
      // Opening lines are optional, but any lines entered must balance (same rule as the API).
      if ((lines.length && !analysis.payload) || invoices.some(amountError)) return;
      void onSubmit({ date, lines: analysis.payload ?? [], invoices: invoices.map((invoice) => ({
        kind: invoice.kind, reference: invoice.reference, party: invoice.party, issueDate: invoice.issueDate, dueDate: invoice.dueDate,
        items: [{ description: invoice.description, amountCents: (parseDollarsToCents(invoice.amount) as { cents: number }).cents }],
      })) });
    }}>
      <Field label="Opening date"><input className={input} type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></Field>
      <JournalLines accounts={accounts.filter((account) => ["asset", "liability", "equity"].includes(account.type))} lines={lines} setLines={setLines}
        analysis={analysis} showErrors={attempted} />
      {lines.length > 0 && <BalanceSummary analysis={analysis} showMessages={attempted || analysis.state === "unbalanced"} />}
      {invoices.map((invoice) => {
        const change = (fields: Partial<OpeningInvoice>) => setInvoices(invoices.map((row) => row.key === invoice.key ? { ...row, ...fields } : row));
        const error = (attempted || invoice.amount.trim()) ? amountError(invoice) : null;
        return <div className="grid items-end gap-2 rounded-xl border p-3 sm:grid-cols-3" key={invoice.key}>
          <Field label="Opening document"><select className={input} value={invoice.kind} onChange={(e) => change({ kind: e.target.value === "bill" ? "bill" : "invoice" })}>
            <option value="invoice">Invoice</option><option value="bill">Bill</option>
          </select></Field>
          <Field label="Reference"><input className={input} value={invoice.reference} required onChange={(e) => change({ reference: e.target.value })} /></Field>
          <Field label="Customer or vendor"><input className={input} value={invoice.party} required onChange={(e) => change({ party: e.target.value })} /></Field>
          <Field label="Original issue date"><input className={input} type="date" value={invoice.issueDate} required onChange={(e) => change({ issueDate: e.target.value })} /></Field>
          <Field label="Due date"><input className={input} type="date" value={invoice.dueDate} required onChange={(e) => change({ dueDate: e.target.value })} /></Field>
          <Field label="Outstanding amount (USD)"><MoneyInput value={invoice.amount} required invalid={Boolean(error)} onChange={(amount) => change({ amount })} />
            {error && <span className="block text-xs font-normal text-red-700">{error}</span>}</Field>
          <Field label="Description"><input className={input} value={invoice.description} required onChange={(e) => change({ description: e.target.value })} /></Field>
          <button type="button" className={button} onClick={() => setInvoices(invoices.filter((row) => row.key !== invoice.key))}>Remove document</button>
        </div>;
      })}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} disabled={invoices.length >= 20} onClick={() =>
          setInvoices([...invoices, { key: crypto.randomUUID(), kind: "invoice", reference: "", party: "", issueDate: date, dueDate: date, description: "Opening balance", amount: "" }])}>
          Add outstanding invoice or bill
        </button>
        <button className={primary} disabled={!lines.length && !invoices.length}>Post opening balances</button>
      </div>
    </form>
  </section>;
}
