/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use client";

import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { DemoAccountingPayment, DemoInvoice, DemoJournalEntry, DemoJournalLine, DemoLedgerAccount } from "@/generated/demo-client";
import { requestErrorMessage, requestJson } from "@/lib/http";
import type { financialReport } from "@/lib/demo/financial-reports";
import { describeEvent, type ReviewEvent } from "@/lib/demo/finance-events-view";
import { documentEvent, paymentEvent } from "@/lib/demo/finance-forms";
import { accountTypes, financeRoles } from "@/lib/demo/finance-input";
import { button, Field, input, money, panel, postJson, primary, today } from "./demo-ui";
import { BankWorkspace, type BankWorkspaceData } from "./finance-bank-workspace";
import { DollarField, readCents } from "./finance-amount-field";
import { CashFlowChart, ProfitabilityChart, ProfitLossChart } from "./finance-overview-charts";
import { JournalHistoryTable } from "./finance-journal-history";
import { OpeningForm, JournalForm } from "./finance-journal-form";
import { FinanceRecordsTable } from "./finance-records-table";

const base = "/api/v1/financial";
type Report = Awaited<ReturnType<typeof financialReport>>;
type Overview = {
  role: string; historical: boolean; pendingEvents: number; report: Report;
  entity: { name: string; openingDate: string | null; timeZone: string; fiscalMonth: number; fiscalDay: number };
};
type Access = { actor: string; demoPersonas: boolean; grants: { email: string; role: string }[] };
type Serialized<T> = { [K in keyof T]: T[K] extends Date ? string : T[K] };
type Entry = Serialized<DemoJournalEntry> & { lines: DemoJournalLine[]; reversal: { id: string }[] };
type Payment = Serialized<DemoAccountingPayment>;
type Document = Serialized<DemoInvoice> & { outstandingCents: number; lines: { description: string }[] };
// The reconciliation endpoint returns each bank item with its reference fields; see lib/demo/reconciliation.ts bankOverview.
type BankData = BankWorkspaceData;
type Workspace = {
  overview: Overview; accounts: DemoLedgerAccount[]; entries: Entry[]; documents: Document[]; payments: Payment[];
  events: ReviewEvent[];
  periods: { month: string; status: string }[]; bank: BankData;
  audit: { id: string; action: string; target: string; actor: string; createdAt: string }[];
};
type FormAction = (path: string, payload: object) => Promise<void>;

function get<T>(path: string) {
  return requestJson<T>(`${base}/${path}`, { cache: "no-store" }, "Could not load Financial Management.");
}

function formValues(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  return Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
}

function exportLedger(entries: Entry[]) {
  const csvCell = (value: string | number) => {
    const safe = typeof value === "string" && /^[\s]*[=+\-@]/.test(value) ? `'${value}` : String(value);
    return `"${safe.replaceAll('"', '""')}"`;
  };
  const rows = [["Entry", "Posting date", "Description", "Account", "Debit cents", "Credit cents"],
    ...entries.filter((entry) => entry.status === "posted").flatMap((entry) => entry.lines.map((line) =>
      [entry.number, entry.postingDate.slice(0, 10), entry.description, line.accountCode, line.debitCents, line.creditCents]))];
  const url = URL.createObjectURL(new Blob([rows.map((row) => row.map(csvCell).join(",")).join("\r\n")], { type: "text/csv" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "stemworks-demo-ledger.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function FinanceDemo({ accountOwner }: { accountOwner: boolean }) {
  const [data, setData] = useState<Workspace>();
  const [access, setAccess] = useState<Access>();
  const [tab, setTab] = useState("Overview");
  const [basis, setBasis] = useState("cash");
  const [range, setRange] = useState({ from: "", to: "" });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshKey, refresh] = useState(0);

  const load = useCallback(async () => {
    const grants = accountOwner ? await get<Access>("permissions") : undefined;
    setAccess(grants);
    const args = new URLSearchParams({ basis });
    if (range.from) args.set("from", range.from);
    if (range.to) args.set("to", range.to);
    const overview = await get<Overview>(`overview?${args}`);
    const canAdmin = overview.role === "admin" && !overview.historical;
    const [accounts, entries, documents, periods, bank, audit, events] = await Promise.all([
      get<{ accounts: Workspace["accounts"] }>("accounts"), get<{ entries: Entry[] }>("journal-entries"),
      get<{ documents: Document[]; payments: Payment[] }>("documents"), get<{ periods: Workspace["periods"] }>("periods"),
      get<BankData>("reconciliation"), get<{ audit: Workspace["audit"] }>("audit"),
      canAdmin ? get<{ events: Workspace["events"] }>("events") : Promise.resolve({ events: [] }),
    ]);
    setData({ overview, ...accounts, ...entries, ...documents, ...periods, bank, ...audit, ...events });
  }, [accountOwner, basis, range.from, range.to]);

  useEffect(() => {
    setLoading(true);
    setError("");
    load().catch((cause) => {
      setData(undefined);
      setError(requestErrorMessage(cause, "Could not load finance data."));
    }).finally(() => setLoading(false));
  }, [load, refreshKey]);

  const action: FormAction = async (path, payload) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await postJson<{ status?: string; eventId?: string }>(`${base}/${path}`, payload);
      setNotice(result.eventId ? `Financial event: ${result.status?.replaceAll("_", " ")}.` : "Saved to the isolated demo.");
      refresh((key) => key + 1);
    } catch (cause) {
      setError(requestErrorMessage(cause, "Could not save this record."));
      if (path.startsWith("events")) void load().catch(() => undefined);
    } finally {
      setBusy(false);
    }
  };

  const readonly = !data || data.overview.historical || data.overview.role === "viewer";
  const admin = !readonly && data?.overview.role === "admin";
  return (
    <div className="space-y-5">
      <PageHeader
        title="Financial Management"
        eyebrow="USD · simulated bank activity"
        description={data && `${data.overview.entity.name} · finance ${data.overview.role}${data.overview.historical ? " · historical read-only access" : ""}`}
        actions={accountOwner && <Link className={button} href="/account/pricing">Back to subscription & pricing</Link>}
      />
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <p role="status" className="text-sm text-emerald-800">{notice}</p>
      {loading && <p className="text-sm" aria-live="polite">Loading finance data…</p>}
      {accountOwner && access && (!data || tab === "Settings") && <GrantForm data={access} action={action} busy={busy} />}
      {data && <>
        <nav aria-label="Finance demo sections" className="flex flex-wrap gap-2">
          {["Overview", "Transactions", "Journal", "Bank", "Settings"].map((item) =>
            <button key={item} className={tab === item ? primary : button} type="button" aria-pressed={tab === item} onClick={() => setTab(item)}>{item}</button>)}
        </nav>
        <fieldset disabled={busy} className="min-w-0 space-y-5">
          {tab === "Overview" && <ReportPanel data={data} basis={basis} range={range} setBasis={setBasis} setRange={setRange} />}
          {tab === "Transactions" && <Transactions data={data} action={action} readonly={readonly} admin={admin} />}
          {tab === "Journal" && <Journal data={data} action={action} readonly={readonly} admin={admin} />}
          {tab === "Bank" && <BankWorkspace data={data.bank} admin={admin} action={action} />}
          {tab === "Settings" && <Settings data={data} admin={admin} action={action} />}
        </fieldset>
      </>}
    </div>
  );
}

function GrantForm({ data, action, busy }: { data: Access; action: FormAction; busy: boolean }) {
  return <section className={panel}>
    <h2 className="text-lg font-semibold">Finance permissions</h2>
    <p className="text-sm">Give members an explicit finance permission. Regular employees have no finance access without a grant.</p>
    {!data.grants.some((grant) => grant.email === data.actor && grant.role === "admin") &&
      <button type="button" className={primary} disabled={busy} onClick={() => void action("permissions", { email: data.actor, role: "admin" })}>Grant myself finance administrator</button>}
    <form className="grid gap-2 sm:grid-cols-3" onSubmit={(event) => void action("permissions", formValues(event))}>
      <Field label="Staff email or demo persona"><input className={input} name="email" required placeholder={data.demoPersonas ? "demo:employee" : "staff@example.com"} /></Field>
      <Field label="Finance role"><select className={input} name="role">{[...financeRoles, "none"].map((role) => <option key={role}>{role}</option>)}</select></Field>
      <button className={`${button} self-end`} disabled={busy}>Save access</button>
    </form>
    {data.demoPersonas && <p className="text-sm text-stone-600">Use <code>demo:employee</code> to test staff or viewer permissions from the same venture’s Employee login.</p>}
    {data.grants.map((grant) => <p key={grant.email} className="text-sm">{grant.email} · {grant.role}</p>)}
  </section>;
}

function ReportPanel({ data, basis, range, setBasis, setRange }: {
  data: Workspace; basis: string; range: { from: string; to: string };
  setBasis: (basis: string) => void; setRange: (range: { from: string; to: string }) => void;
}) {
  const report = data.overview.report;
  const [metric, setMetric] = useState("");
  // Same nine metrics and drill-down keys as before, grouped by what they measure.
  const metricGroups = [
    { title: "Profit and loss", note: `${report.query.basis === "cash" ? "Cash" : "Accrual"} basis · selected period`, items: [
      ["Gross revenue", report.grossRevenueCents, "revenue"], ["Net revenue", report.netRevenueCents, "revenue"],
      ["COGS", report.cogsCents, "cogs"], ["Gross profit", report.grossProfitCents, "profit"],
      ["Expenses", report.expensesCents, "expense"], ["Net income", report.netIncomeCents, "profit"],
    ] },
    { title: "Cash and open balances", note: "As of the through date", items: [
      ["Ledger cash", report.ledgerCashCents, "cash"], ["Receivables", report.receivablesCents, "invoice"],
      ["Payables", report.payablesCents, "bill"],
    ] },
  ] as const;
  const codes = new Set(report.rows.filter((row) => metric === "profit" ? ["revenue", "expense", "cogs"].includes(row.type)
    : metric === "cash" ? row.code === "1000" : row.type === metric).map((row) => row.code));
  return <>
    <section className={panel}>
      <h2 className="text-lg font-semibold">Financial overview</h2>
      <form className="grid gap-2 sm:grid-cols-4" onSubmit={(event) => {
        const values = formValues(event);
        setBasis(values.basis);
        setRange({ from: values.from, to: values.to });
      }}>
        <Field label="Reporting basis"><select className={input} name="basis" defaultValue={basis}><option value="cash">Cash</option><option value="accrual">Accrual</option></select></Field>
        <Field label="From date"><input className={input} name="from" type="date" defaultValue={range.from} /></Field>
        <Field label="Through date"><input className={input} name="to" type="date" defaultValue={range.to} /></Field>
        <button className={`${button} self-end`}>Show report</button>
      </form>
      <p className="text-sm">Posted actuals · {report.query.basis} basis · {data.overview.pendingEvents} awaiting approval. Reconciled cash: {report.reconciledCashCents === null ? "No statement reconciled" : `${money(report.reconciledCashCents)} as of ${report.reconciledAsOf}`}.</p>
      {metricGroups.map((group) => <div key={group.title} className="space-y-2">
        <h3 className="flex flex-wrap items-baseline gap-x-2 text-sm font-semibold">{group.title}<span className="text-xs font-normal text-stone-500">{group.note}</span></h3>
        <div className="grid gap-2 sm:grid-cols-3">
          {group.items.map(([label, amount, key]) => <button type="button" key={label} aria-pressed={metric === key}
            className={`rounded-xl border p-3 text-left hover:bg-stone-50 ${metric === key ? "border-stone-900" : ""}`} onClick={() => setMetric(key)}>
            <span className="block text-sm text-stone-600">{label}</span>
            <strong className={`text-lg ${amount < 0 ? "text-red-700" : ""}`}>{money(amount)}</strong>
            {amount < 0 && (label === "Net income" || label === "Gross profit") && <span className="block text-xs text-red-700">Loss</span>}
          </button>)}
        </div>
      </div>)}
      <p className="text-sm">Gross margin: {report.grossMarginBasisPoints === null ? "N/A" : `${report.grossMarginBasisPoints / 100}%`} · Net margin: {report.netMarginBasisPoints === null ? "N/A" : `${report.netMarginBasisPoints / 100}%`}</p>
      {metric && <div className="max-h-72 overflow-auto border-t pt-2 text-sm" aria-live="polite">
        <h3 className="font-semibold">Underlying {metric} records</h3>
        {metric === "invoice" || metric === "bill" ? data.documents
          .filter((document) => document.kind === metric && (!report.query.to || document.issueDate.slice(0, 10) <= report.query.to))
          .map((document) => <p key={document.id}>{document.reference} · {document.party} · {money(document.amountCents)}</p>)
          : report.drilldown.filter((row) => (metric === "cash" || row.withinPeriod) && row.lines.some((line) => codes.has(line.accountCode)))
            .map((row) => <p key={row.id}>#{row.number} · {row.date} · {row.description} · {row.lines.filter((line) => codes.has(line.accountCode)).map((line) => `${line.accountCode}: ${money(line.debitCents - line.creditCents)}`).join(", ")}</p>)}
      </div>}
    </section>
    <section aria-label="Financial charts" className="grid gap-5 lg:grid-cols-2">
      <ProfitLossChart report={report} />
      <ProfitabilityChart report={report} />
      <div className="lg:col-span-2"><CashFlowChart report={report} /></div>
    </section>
    <section className={panel}>
      <h2 className="text-lg font-semibold">Balance sheet and cash flow</h2>
      <p>Assets {money(report.balanceSheet.assetsCents)} · Liabilities {money(report.balanceSheet.liabilitiesCents)} · Equity {money(report.balanceSheet.equityCents)}</p>
      <p>Cash beginning {money(report.cashFlow.beginningCents)} · Ending {money(report.cashFlow.endingCents)} · Net change {money(report.cashFlow.changeCents)}</p>
      {(["operating", "investing", "financing"] as const).map((section) => <p className="text-sm capitalize" key={section}>{section}: inflows {money(report.cashFlow[section].inflowsCents)} · outflows {money(report.cashFlow[section].outflowsCents)}</p>)}
      <details><summary className="cursor-pointer text-sm">Accounts and statement balances</summary>
        {report.rows.map((row) => <p className="text-sm" key={row.code}>{row.code} · {row.name} · {money(row.balanceCents)} ending · {money(row.periodCents)} period movement</p>)}
      </details>
    </section>
  </>;
}

function Transactions({ data, action, readonly, admin }: { data: Workspace; action: FormAction; readonly: boolean; admin: boolean }) {
  const [kind, setKind] = useState("invoice");
  const [paymentKind, setPaymentKind] = useState("payment.completed");
  return <>
    {!readonly && <section className={panel}>
      <h2 className="text-lg font-semibold">Issue an invoice or enter a bill</h2>
      <form className="grid gap-2 sm:grid-cols-3" onSubmit={(event) => {
        const values = formValues(event);
        const amountCents = readCents(event);
        if (amountCents === null) return;
        void action("events", documentEvent(kind, values, amountCents));
      }}>
        <Field label="Document type"><select className={input} value={kind} onChange={(e) => setKind(e.target.value)}><option value="invoice">Customer invoice</option><option value="bill">Vendor bill</option></select></Field>
        <Field label="Reference"><input className={input} name="reference" required /></Field>
        <Field label="Customer or vendor"><input className={input} name="party" required /></Field>
        <Field label="Issue date"><input className={input} name="issueDate" type="date" defaultValue={today()} required /></Field>
        <Field label="Due date"><input className={input} name="dueDate" type="date" defaultValue={today()} required /></Field>
        <Field label="Line description"><input className={input} name="description" required /></Field>
        <DollarField /><button className={`${primary} self-end`}>{admin ? "Post document" : "Submit for approval"}</button>
      </form>
    </section>}
    {!readonly && <section className={panel}>
      <h2 className="text-lg font-semibold">Record payment, expense, or refund</h2>
      <form className="grid gap-2 sm:grid-cols-3" onSubmit={(event) => {
        const values = formValues(event);
        const amountCents = readCents(event);
        if (amountCents === null) return;
        void action("events", paymentEvent(paymentKind, values, amountCents));
      }}>
        <Field label="Event type"><select className={input} value={paymentKind} onChange={(e) => setPaymentKind(e.target.value)}>
          <option value="payment.completed">Customer payment</option><option value="invoice.paid">Invoice paid (same payment)</option>
          <option value="payment.refunded">Approved sales refund</option><option value="bill.paid">Bill payment</option>
          <option value="expense.created">Standalone expense</option>
        </select></Field>
        <Field label="Payment reference"><input className={input} name="reference" required /></Field>
        {["payment.completed", "invoice.paid", "bill.paid"].includes(paymentKind) && <Field label="Invoice or bill">
          <select className={input} name="invoiceId" required={paymentKind !== "payment.completed"}>
            <option value="">Standalone payment</option>{data.documents.filter((doc) => doc.kind === (paymentKind === "bill.paid" ? "bill" : "invoice")).map((doc) =>
              <option key={doc.id} value={doc.id}>{doc.reference} · {money(doc.outstandingCents)} remaining</option>)}
          </select>
        </Field>}
        {paymentKind === "payment.refunded" && <Field label="Original payment">
          <select className={input} name="originalRef" required><option value="">Choose a receipt</option>
            {data.payments.filter((payment) => payment.kind === "receipt").map((payment) => <option key={payment.id}>{payment.reference}</option>)}
          </select>
        </Field>}
        <Field label="Payment date"><input className={input} name="date" type="date" defaultValue={today()} required /></Field>
        <DollarField /><Field label="Event identifier (optional)"><input className={input} name="eventId" placeholder="For replay testing" /></Field>
        <button className={`${primary} self-end`}>{admin ? "Record event" : "Submit for approval"}</button>
      </form>
    </section>}
    <section className={panel}>
      <h2 className="text-lg font-semibold">Receivables, payables and payments</h2>
      <FinanceRecordsTable documents={data.documents} payments={data.payments} />
    </section>
    {admin && <section className={panel}>
      <h2 className="text-lg font-semibold">Review and retry financial events</h2>
      {!data.events.length && <p>No events awaiting review.</p>}
      {data.events.map((event) => <ReviewEventRow key={event.eventId} event={event} action={action} />)}
    </section>}
  </>;
}

/** One event awaiting review, described from its stored payload; the buttons send the same review requests as before. */
function ReviewEventRow({ event, action }: { event: ReviewEvent; action: FormAction }) {
  const view = describeEvent(event);
  const unavailable = <span className="text-stone-400">Not available</span>;
  return <div className="space-y-2 rounded-xl border border-stone-200 p-3 text-sm">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <p className="font-semibold">{view.typeLabel}{view.detail && <span className="font-normal text-stone-600"> · {view.detail}</span>}</p>
      <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${event.status === "failed" ? "border-red-200 bg-red-50 text-red-700" : "border-amber-200 bg-amber-50 text-amber-800"}`}>{view.statusLabel}</span>
    </div>
    <dl className="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-x-4 gap-y-1">
      <div className="min-w-0"><dt className="text-xs text-stone-500">Reference</dt><dd className="break-words font-medium">{view.reference ?? unavailable}</dd></div>
      <div className="min-w-0"><dt className="text-xs text-stone-500">Amount</dt><dd className="whitespace-nowrap font-medium">{view.amountCents === null ? unavailable : money(view.amountCents)}</dd></div>
      <div className="min-w-0"><dt className="text-xs text-stone-500">Date</dt><dd className="whitespace-nowrap">{view.date ?? unavailable}</dd></div>
    </dl>
    {view.error && <p className="text-xs text-red-700">{view.error}</p>}
    <p className="break-all text-xs text-stone-500">Event ID {view.eventId}</p>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={button} onClick={() => void action("events/review", { eventId: event.eventId })}>{event.status === "failed" ? "Retry" : "Approve"}</button>
      <button type="button" className={button} onClick={() => void action("events/review", { eventId: event.eventId, reject: true })}>Reject</button>
    </div>
  </div>;
}

const journalPaths = { submit: "submit", post: "post", reject: "reject", reverse: "reverse" } as const;

function Journal({ data, action, readonly, admin }: { data: Workspace; action: FormAction; readonly: boolean; admin: boolean }) {
  const [reversalDate, setReversalDate] = useState(today);
  return <>
    {!readonly && <JournalForm accounts={data.accounts} onSubmit={(payload) => action("journal-entries", payload)} />}
    <section className={panel}>
      <div className="flex flex-wrap justify-between gap-2"><h2 className="text-lg font-semibold">Journal history</h2>
        <button type="button" className={button} onClick={() => exportLedger(data.entries)}>Export posted ledger CSV</button></div>
      {admin && <Field label="Reversal posting date"><input className={input} type="date" value={reversalDate} onChange={(e) => setReversalDate(e.target.value)} /></Field>}
      <JournalHistoryTable entries={data.entries} accounts={data.accounts} readonly={readonly} admin={admin}
        onAction={(kind, id) => void action(`journal-entries/${id}/${journalPaths[kind]}`, kind === "reverse" ? { date: reversalDate } : {})} />
    </section>
  </>;
}

function Settings({ data, action, admin }: { data: Workspace; action: FormAction; admin: boolean }) {
  return <>
    {admin && !data.overview.entity.openingDate && !data.entries.length && <OpeningForm accounts={data.accounts} onSubmit={(payload) => action("opening", payload)} />}
    <section className={panel}>
      <h2 className="text-lg font-semibold">Accounting periods</h2>
      {admin && <form className="grid gap-2 sm:grid-cols-3" onSubmit={(event) => void action("periods", formValues(event))}>
        <Field label="Period month"><input className={input} type="month" name="month" defaultValue={today().slice(0, 7)} required /></Field>
        <Field label="Period state"><select className={input} name="status"><option value="open">Open</option><option value="soft-closed">Soft closed</option><option value="hard-closed">Hard closed</option></select></Field>
        <button className={`${primary} self-end`}>Set period state</button>
      </form>}
      {data.periods.map((period) => <p key={period.month}>{period.month} · {period.status}</p>)}
    </section>
    <section className={panel}>
      <h2 className="text-lg font-semibold">Chart of accounts</h2>
      {admin && <form className="grid gap-2 sm:grid-cols-4" onSubmit={(event) => void action("accounts", formValues(event))}>
        <Field label="Account code"><input className={input} name="code" required /></Field><Field label="Account name"><input className={input} name="name" required /></Field>
        <Field label="Account type"><select className={input} name="type">{accountTypes.map((type) => <option key={type}>{type}</option>)}</select></Field>
        <button className={`${button} self-end`}>Add account</button>
      </form>}
      <div className="grid gap-1 sm:grid-cols-2">{data.accounts.map((account) => <p className="text-sm" key={account.code}>{account.code} · {account.name} ({account.type})</p>)}</div>
    </section>
    {admin && <section className={panel}>
      <h2 className="text-lg font-semibold">Business accounting settings</h2>
      <form className="grid gap-2 sm:grid-cols-4" onSubmit={(event) => {
        const values = formValues(event);
        void action("settings", { ...values, fiscalMonth: Number(values.fiscalMonth), fiscalDay: Number(values.fiscalDay) });
      }}>
        <Field label="Legal entity name"><input className={input} name="name" defaultValue={data.overview.entity.name} required /></Field>
        <Field label="IANA time zone"><input className={input} name="timeZone" defaultValue={data.overview.entity.timeZone} required /></Field>
        <Field label="Fiscal start month"><input className={input} type="number" min={1} max={12} name="fiscalMonth" defaultValue={data.overview.entity.fiscalMonth} required /></Field>
        <Field label="Fiscal start day"><input className={input} type="number" min={1} max={31} name="fiscalDay" defaultValue={data.overview.entity.fiscalDay} required /></Field>
        <button className={button}>Save settings</button>
      </form>
    </section>}
    <section className={panel}>
      <h2 className="text-lg font-semibold">Recent audit history</h2>
      {data.audit.map((entry) => <p className="text-sm" key={entry.id}>{entry.createdAt.slice(0, 19)}Z · {entry.action} · {entry.actor} · {entry.target}</p>)}
    </section>
  </>;
}
