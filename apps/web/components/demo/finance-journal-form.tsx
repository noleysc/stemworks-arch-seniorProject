/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use client";

import { useState, type FormEvent } from "react";
import type { DemoLedgerAccount } from "@/generated/demo-client";
import { button, Field, input, panel, primary, today } from "./demo-ui";

type Line = { key: string; accountCode: string; debitCents: number; creditCents: number };
type OpeningInvoice = { key: string; kind: "invoice" | "bill"; reference: string; party: string; issueDate: string; dueDate: string; description: string; amountCents: number };
const blankLine = (key: string): Line => ({ key, accountCode: "", debitCents: 0, creditCents: 0 });
const submissionLines = (lines: Line[]) => lines.map(({ accountCode, debitCents, creditCents }) => ({
  accountCode, debitCents, creditCents,
}));
const controlled = new Set(["1100", "2000"]);

function JournalLines({ accounts, lines, setLines }: { accounts: DemoLedgerAccount[]; lines: Line[]; setLines: (lines: Line[]) => void }) {
  return <div className="space-y-2">
    {lines.map((line, index) => {
      function change(change: Partial<Line>) {
        setLines(lines.map((item) => item.key === line.key ? { ...item, ...change } : item));
      }
      return <div key={line.key} className="grid items-end gap-2 sm:grid-cols-4">
        <Field label={`Line ${index + 1} account`}><select className={input} value={line.accountCode} required onChange={(e) => change({ accountCode: e.target.value })}>
          <option value="">Choose an account</option>{accounts.filter((account) => account.active && !controlled.has(account.code)).map((account) =>
            <option key={account.code} value={account.code}>{account.code} · {account.name}</option>)}
        </select></Field>
        <Field label="Debit (cents)"><input className={input} type="number" min={0} max={100000000} value={line.debitCents} onChange={(e) => change({ debitCents: Number(e.target.value) })} /></Field>
        <Field label="Credit (cents)"><input className={input} type="number" min={0} max={100000000} value={line.creditCents} onChange={(e) => change({ creditCents: Number(e.target.value) })} /></Field>
        <button type="button" className={button} onClick={() => setLines(lines.filter((item) => item.key !== line.key))}>Remove line</button>
      </div>;
    })}
    <button className={button} type="button" disabled={lines.length >= 20} onClick={() => setLines([...lines, blankLine(crypto.randomUUID())])}>Add journal line</button>
    <p className="text-sm">Debits {lines.reduce((sum, item) => sum + item.debitCents, 0)} cents · Credits {lines.reduce((sum, item) => sum + item.creditCents, 0)} cents</p>
  </div>;
}

export function JournalForm({ accounts, onSubmit }: { accounts: DemoLedgerAccount[]; onSubmit: (payload: object) => Promise<void> }) {
  const [lines, setLines] = useState([blankLine("1"), blankLine("2")]);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const button = (event.nativeEvent as SubmitEvent).submitter;
    void onSubmit({ date: values.get("date"), description: values.get("description"), lines: submissionLines(lines), submit: button?.getAttribute("value") === "submit" });
  }
  return <section className={panel}>
    <h2 className="text-lg font-semibold">Prepare a manual journal</h2>
    <form className="space-y-3" onSubmit={submit}>
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="Posting date"><input className={input} name="date" type="date" defaultValue={today()} required /></Field>
        <Field label="Journal description"><input className={input} name="description" required /></Field>
      </div>
      <JournalLines {...{ accounts, lines, setLines }} />
      <div className="flex gap-2"><button className={button} value="draft">Save draft</button><button className={primary} value="submit">Submit for approval</button></div>
    </form>
  </section>;
}

export function OpeningForm({ accounts, onSubmit }: { accounts: DemoLedgerAccount[]; onSubmit: (payload: object) => Promise<void> }) {
  const [date, setDate] = useState(today);
  const [lines, setLines] = useState<Line[]>([]);
  const [invoices, setInvoices] = useState<OpeningInvoice[]>([]);
  return <section className={panel}>
    <h2 className="text-lg font-semibold">Opening balances</h2>
    <p className="text-sm">Do this before entering activity. Enter cash, liabilities and equity as balanced lines. List outstanding receivables or payables below so they aren’t counted twice.</p>
    <form className="space-y-3" onSubmit={(event) => {
      event.preventDefault();
      void onSubmit({ date, lines: submissionLines(lines), invoices: invoices.map((invoice) => ({
        kind: invoice.kind, reference: invoice.reference, party: invoice.party, issueDate: invoice.issueDate, dueDate: invoice.dueDate,
        items: [{ description: invoice.description, amountCents: invoice.amountCents }],
      })) });
    }}>
      <Field label="Opening date"><input className={input} type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></Field>
      <JournalLines accounts={accounts.filter((account) => ["asset", "liability", "equity"].includes(account.type))} lines={lines} setLines={setLines} />
      {invoices.map((invoice) => {
        const change = (fields: Partial<OpeningInvoice>) => setInvoices(invoices.map((row) => row.key === invoice.key ? { ...row, ...fields } : row));
        return <div className="grid items-end gap-2 rounded-xl border p-3 sm:grid-cols-3" key={invoice.key}>
          <Field label="Opening document"><select className={input} value={invoice.kind} onChange={(e) => change({ kind: e.target.value === "bill" ? "bill" : "invoice" })}>
            <option value="invoice">Invoice</option><option value="bill">Bill</option>
          </select></Field>
          <Field label="Reference"><input className={input} value={invoice.reference} required onChange={(e) => change({ reference: e.target.value })} /></Field>
          <Field label="Customer or vendor"><input className={input} value={invoice.party} required onChange={(e) => change({ party: e.target.value })} /></Field>
          <Field label="Original issue date"><input className={input} type="date" value={invoice.issueDate} required onChange={(e) => change({ issueDate: e.target.value })} /></Field>
          <Field label="Due date"><input className={input} type="date" value={invoice.dueDate} required onChange={(e) => change({ dueDate: e.target.value })} /></Field>
          <Field label="Outstanding amount (cents)"><input className={input} type="number" min={1} value={invoice.amountCents} onChange={(e) => change({ amountCents: Number(e.target.value) })} required /></Field>
          <Field label="Description"><input className={input} value={invoice.description} required onChange={(e) => change({ description: e.target.value })} /></Field>
          <button type="button" className={button} onClick={() => setInvoices(invoices.filter((row) => row.key !== invoice.key))}>Remove document</button>
        </div>;
      })}
      <div className="flex gap-2">
        <button type="button" className={button} disabled={invoices.length >= 20} onClick={() =>
          setInvoices([...invoices, { key: crypto.randomUUID(), kind: "invoice", reference: "", party: "", issueDate: date, dueDate: date, description: "Opening balance", amountCents: 0 }])}>
          Add outstanding invoice or bill
        </button>
        <button className={primary} disabled={!lines.length && !invoices.length}>Post opening balances</button>
      </div>
    </form>
  </section>;
}
