/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/demo-client";
import type { z } from "zod";
import { ledgerCodes as codes } from "./chart";
import { requireFinanceWrite, type FinanceBook } from "./finance-access";
import type { accountInput, documentInput, journalInput, openingInput, periodInput } from "./finance-input";
import { DemoError } from "./server";

export const parseDate = (value: string) => new Date(`${value}T00:00:00.000Z`);
export const dateKey = (date: Date) => date.toISOString().slice(0, 10);
const monthKey = (date: Date) => dateKey(date).slice(0, 7);

export type JournalLine = {
  accountCode: string; debitCents: number; creditCents: number; description?: string | null;
};
type JournalDraft = {
  source: string; sourceId: string; date: Date; description: string; type: string;
  lines: JournalLine[]; reversalOfId?: string; status?: "draft" | "pending_approval";
};

export function balancingLines(debit: string, credit: string, cents: number): JournalLine[] {
  return [{ accountCode: debit, debitCents: cents, creditCents: 0 }, { accountCode: credit, debitCents: 0, creditCents: cents }];
}

export function checkBalance(lines: JournalLine[]) {
  if (lines.length < 2 || lines.some((line) => ![line.debitCents, line.creditCents].every((cents) => Number.isSafeInteger(cents) && cents >= 0) ||
      (line.debitCents > 0) === (line.creditCents > 0))) {
    throw new DemoError("Each entry needs at least two lines with a positive debit or credit on each line.");
  }
  const total = lines.reduce((sum, line) => sum + line.debitCents - line.creditCents, 0);
  if (total !== 0) throw new DemoError("The entry does not balance.");
}

async function validateEntry(book: FinanceBook, date: Date, lines: JournalLine[], posting: boolean) {
  const entityId = book.entity.id;
  if (book.entity.openingDate && date < book.entity.openingDate) {
    throw new DemoError("The posting date is before the opening date.");
  }
  const month = monthKey(date);
  const period = await book.tx.demoAccountingPeriod.findUnique({ where: { entityId_month: { entityId, month } } });
  if (period?.status === "hard-closed") throw new DemoError("This accounting period is hard-closed.", 409);
  if (posting && period?.status === "soft-closed") requireFinanceWrite(book, true);
  checkBalance(lines);
  const codes = Array.from(new Set(lines.map((line) => line.accountCode)));
  const available = await book.tx.demoLedgerAccount.count({ where: { entityId, code: { in: codes }, active: true } });
  if (available !== codes.length) throw new DemoError("All journal accounts must be active and belong to this legal entity.");
}

export async function auditFinance(book: FinanceBook, action: string, target: string) {
  await book.tx.demoFinancialAudit.create({ data: { entityId: book.entity.id, actor: book.actor, action, target } });
}

async function journal(book: FinanceBook, draft: JournalDraft) {
  const entityId = book.entity.id;
  const posted = !draft.status;
  await validateEntry(book, draft.date, draft.lines, posted);
  const highest = await book.tx.demoJournalEntry.aggregate({ where: { entityId }, _max: { number: true } });
  // Insert lines before marking the entry posted so database guards can check the complete journal.
  const entry = await book.tx.demoJournalEntry.create({
    data: {
      entityId, number: (highest._max.number ?? 0) + 1, source: draft.source, sourceId: draft.sourceId,
      type: draft.type, status: draft.status ?? "draft", actor: book.actor, description: draft.description,
      postingDate: draft.date, transactionDate: draft.date, reversalOfId: draft.reversalOfId,
    },
  });
  await book.tx.demoJournalLine.createMany({ data: draft.lines.map((line) => ({ ...line, entityId, entryId: entry.id })) });
  if (posted) {
    await book.tx.demoJournalEntry.update({
      where: { entityId_id: { entityId, id: entry.id } }, data: { status: "posted", approvedBy: book.actor },
    });
  }
  await auditFinance(book, posted ? "entry.posted" : `entry.${draft.status}`, entry.id);
  return { ...entry, status: posted ? "posted" : entry.status };
}

export async function createManualEntry(book: FinanceBook, data: z.infer<typeof journalInput>) {
  requireFinanceWrite(book);
  if (data.lines.some((line) => line.accountCode === codes.receivables || line.accountCode === codes.payables)) {
    throw new DemoError("Use invoices or bills to post to receivables or payables.");
  }
  return journal(book, {
    source: "manual", sourceId: randomUUID(), date: parseDate(data.date), description: data.description,
    type: "standard", status: data.submit ? "pending_approval" : "draft", lines: data.lines,
  });
}

export async function transitionEntry(book: FinanceBook, id: string, action: "post" | "submit" | "reject") {
  requireFinanceWrite(book, action !== "submit");
  const entityId = book.entity.id;
  const where = { entityId_id: { entityId, id } };
  const entry = await book.tx.demoJournalEntry.findUnique({ where, include: { lines: true } });
  if (!entry || !["draft", "pending_approval"].includes(entry.status)) throw new DemoError("No editable journal entry found.", 404);
  if (action === "submit" && (entry.status !== "draft" || (book.role !== "admin" && entry.actor !== book.actor))) {
    throw new DemoError("Only the author or an administrator can submit this draft.", 403);
  }
  if (action !== "reject") await validateEntry(book, entry.postingDate, entry.lines, action === "post");
  const status = action === "post" ? "posted" : action === "reject" ? "rejected" : "pending_approval";
  await auditFinance(book, `entry.${status}`, id);
  return book.tx.demoJournalEntry.update({ where, data: { status, approvedBy: action === "submit" ? null : book.actor } });
}

export async function reverseEntry(book: FinanceBook, id: string, date: string) {
  requireFinanceWrite(book, true);
  const entry = await book.tx.demoJournalEntry.findUnique({
    where: { entityId_id: { entityId: book.entity.id, id } }, include: { lines: true, reversal: { select: { id: true } } },
  });
  if (!entry || entry.status !== "posted") throw new DemoError("Posted journal entry not found.", 404);
  if (entry.source !== "manual") throw new DemoError("Only manual journals can be reversed here. Use the related operational correction workflow for source records.");
  if (entry.reversal.length) throw new DemoError("This journal has already been reversed.", 409);
  const postingDate = parseDate(date);
  if (postingDate < entry.postingDate) throw new DemoError("The reversal cannot predate the original entry.");
  return journal(book, {
    source: "reversal", sourceId: id, date: postingDate, type: "reversing", reversalOfId: id,
    description: `Reversal of entry ${entry.number}: ${entry.description}`,
    lines: entry.lines.map((line) => ({ accountCode: line.accountCode, debitCents: line.creditCents, creditCents: line.debitCents })),
  });
}

export async function createLedgerAccount(book: FinanceBook, input: z.infer<typeof accountInput>) {
  requireFinanceWrite(book, true);
  const entityId = book.entity.id;
  if (input.parentCode) {
    const parent = await book.tx.demoLedgerAccount.findUnique({ where: { entityId_code: { entityId, code: input.parentCode } } });
    if (!parent || parent.type !== input.type) throw new DemoError("Choose a parent in the same account category.");
  }
  const result = await book.tx.demoLedgerAccount.create({ data: { entityId, ...input } });
  await auditFinance(book, "account.created", input.code);
  return result;
}

export async function postDocument(book: FinanceBook, input: z.infer<typeof documentInput>, openingDate?: Date) {
  const entityId = book.entity.id;
  const issueDate = parseDate(input.issueDate);
  const dueDate = parseDate(input.dueDate);
  if (dueDate < issueDate) throw new DemoError("Due date cannot predate issue date.");
  if (openingDate && issueDate > openingDate) throw new DemoError("An opening document must be issued on or before the opening date.");
  const amountCents = input.items.reduce((total, item) => total + item.amountCents, 0);
  const existing = await book.tx.demoInvoice.findUnique({
    where: { entityId_kind_reference: { entityId, kind: input.kind, reference: input.reference } },
  });
  if (existing) throw new DemoError("That invoice or bill reference is already in use.", 409);
  const document = await book.tx.demoInvoice.create({
    data: { entityId, kind: input.kind, reference: input.reference, issueDate, dueDate, party: input.party, amountCents, opening: Boolean(openingDate) },
  });
  await book.tx.demoInvoiceLine.createMany({ data: input.items.map((line) => ({ ...line, entityId, invoiceId: document.id })) });
  const invoice = input.kind === "invoice";
  const debit = invoice ? codes.receivables : openingDate ? codes.openingEquity : codes.expense;
  const credit = invoice ? openingDate ? codes.openingEquity : codes.revenue : codes.payables;
  const source = openingDate ? `opening.${input.kind}` : input.kind;
  await journal(book, {
    source, sourceId: document.id, date: openingDate ?? issueDate, description: `${source} ${input.reference} · ${input.party}`,
    type: openingDate ? "opening" : "system-generated", lines: balancingLines(debit, credit, amountCents),
  });
  return document;
}

export async function enterOpening(book: FinanceBook, input: z.infer<typeof openingInput>) {
  requireFinanceWrite(book, true);
  const entityId = book.entity.id;
  const existing = await book.tx.demoJournalEntry.count({ where: { entityId } });
  if (book.entity.openingDate || existing) throw new DemoError("Set opening balances before posting or drafting any activity.", 409);
  const date = parseDate(input.date);
  if (input.lines.some((line) => line.accountCode === codes.receivables || line.accountCode === codes.payables)) {
    throw new DemoError("Enter outstanding receivables/payables as opening invoices or bills, not as journal balances.");
  }
  if (input.lines.length) {
    const codes = input.lines.map((line) => line.accountCode);
    const incomeAccounts = await book.tx.demoLedgerAccount.count({
      where: { entityId, code: { in: codes }, type: { in: ["revenue", "expense", "cogs"] } },
    });
    if (incomeAccounts) throw new DemoError("Opening journals use only balance sheet accounts.");
    await journal(book, { source: "opening", sourceId: entityId, date, description: "Opening balances", type: "opening", lines: input.lines });
  }
  for (const invoice of input.invoices) await postDocument(book, invoice, date);
  await book.tx.demoLegalEntity.update({ where: { id: entityId }, data: { openingDate: date } });
  await auditFinance(book, "entity.opened", input.date);
  return { openingDate: input.date };
}

export type PaymentData = { reference: string; date: string; amountCents: number; invoiceId?: string; originalRef?: string };
export async function postPayment(book: FinanceBook, data: PaymentData, kind: "receipt" | "expense" | "bill-payment" | "refund") {
  const entityId = book.entity.id;
  const date = parseDate(data.date);
  const existing = await book.tx.demoAccountingPayment.findUnique({
    where: { entityId_reference: { entityId, reference: data.reference } }, include: { original: true },
  });
  if (existing) {
    if (existing.kind !== kind || existing.amountCents !== data.amountCents || existing.date.getTime() !== date.getTime() ||
        (data.invoiceId && existing.invoiceId !== data.invoiceId) || existing.original?.reference !== data.originalRef) {
      throw new DemoError("This payment identifier already refers to different payment details.", 409);
    }
    return { payment: existing, duplicate: true };
  }
  let invoiceId = data.invoiceId ?? null;
  let originalId: string | null = null;
  let debit = codes.cash;
  let credit = codes.revenue;
  if (kind === "refund") {
    if (!data.originalRef) throw new DemoError("The original payment is required.");
    const original = await book.tx.demoAccountingPayment.findUnique({
      where: { entityId_reference: { entityId, reference: data.originalRef } }, include: { refunds: true },
    });
    if (!original || original.kind !== "receipt") throw new DemoError("Original customer payment not found.", 404);
    const available = original.amountCents - original.refunds.reduce((total, row) => total + row.amountCents, 0);
    if (data.amountCents > available || date < original.date) throw new DemoError("Refund exceeds the unrefunded amount or predates the payment.");
    originalId = original.id;
    invoiceId = original.invoiceId;
    debit = codes.refunds;
    credit = codes.cash;
  } else if (invoiceId) {
    if (kind === "expense") throw new DemoError("Use bill.paid when settling a bill.");
    const invoice = await book.tx.demoInvoice.findUnique({
      where: { entityId_id: { entityId, id: invoiceId } }, include: { payments: true },
    });
    if (!invoice || (kind === "bill-payment" ? "bill" : "invoice") !== invoice.kind) throw new DemoError("Open invoice or bill not found.", 404);
    const paid = invoice.payments.filter((item) => item.kind !== "refund").reduce((total, item) => total + item.amountCents, 0);
    if (data.amountCents > invoice.amountCents - paid || date < invoice.issueDate) {
      throw new DemoError("Payment exceeds the outstanding balance or predates the document.");
    }
    if (kind === "bill-payment") {
      debit = codes.payables;
      credit = codes.cash;
    } else {
      credit = codes.receivables;
    }
  } else if (kind === "bill-payment") {
    throw new DemoError("A bill payment must reference a bill.");
  } else if (kind === "expense") {
    debit = codes.expense;
    credit = codes.cash;
  }
  const payment = await book.tx.demoAccountingPayment.create({
    data: { entityId, reference: data.reference, kind, date, amountCents: data.amountCents, invoiceId, originalId },
  });
  await journal(book, {
    source: kind, sourceId: payment.id, date, description: `${kind} · ${data.reference}`,
    type: "system-generated", lines: balancingLines(debit, credit, payment.amountCents),
  });
  return { payment, duplicate: false };
}

export async function changePeriod(book: FinanceBook, input: z.infer<typeof periodInput>) {
  requireFinanceWrite(book, true);
  const { month, status } = input;
  const entityId = book.entity.id;
  const where = { entityId_month: { entityId, month } };
  const old = await book.tx.demoAccountingPeriod.findUnique({ where });
  if (old?.status === "hard-closed" && status !== "hard-closed") throw new DemoError("Hard-closed periods cannot be reopened.", 409);
  if (status === "hard-closed" && old?.status !== status) {
    const first = parseDate(`${month}-01`);
    const next = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 1));
    const postingDate = { gte: first, lt: next };
    const unresolved = await book.tx.demoJournalEntry.count({
      where: { entityId, postingDate, status: { in: ["draft", "pending_approval"] } },
    });
    const unsettled = await book.tx.demoBankItem.count({
      where: { entityId, date: postingDate, status: "posted", matchedPaymentId: null },
    });
    const finalItems = await book.tx.demoBankItem.count({ where: { entityId, date: postingDate, status: "posted" } });
    const statements = finalItems && await book.tx.demoBankStatement.count({ where: { entityId, endingDate: { gte: new Date(next.getTime() - 86_400_000), lt: next } } });
    const postingEvents = await book.tx.demoFinancialEvent.findMany({
      where: { entityId, status: { in: ["pending_approval", "failed"] } }, select: { payload: true },
    });
    const pendingEvents = postingEvents.some(({ payload }) => {
      const event = payload as { document?: { issueDate: string }; payment?: { date: string }; bank?: { date: string } };
      return (event.document?.issueDate ?? event.payment?.date ?? event.bank?.date)?.startsWith(month);
    });
    if (unresolved || unsettled || pendingEvents || (finalItems && !statements)) {
      throw new DemoError("Resolve unposted entries and events, and reconcile posted bank activity with a month-end statement first.", 409);
    }
    const sums = await book.tx.demoJournalLine.aggregate({
      where: { entityId, entry: { status: "posted", postingDate: { lt: next } } },
      _sum: { debitCents: true, creditCents: true },
    });
    if ((sums._sum.debitCents ?? 0) !== (sums._sum.creditCents ?? 0)) throw new DemoError("The trial balance does not balance.", 409);
  }
  const period = await book.tx.demoAccountingPeriod.upsert({ where, create: { entityId, month, status }, update: { status } });
  await auditFinance(book, `period.${status}`, month);
  return period;
}
