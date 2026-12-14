/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import type { z } from "zod";
import type { DemoAccountingPayment } from "@/generated/demo-client";
import type { bankInput } from "./finance-input";
import { requireFinanceWrite, type FinanceBook } from "./finance-access";
import { auditFinance, dateKey, parseDate } from "./ledger";
import { ledgerCodes } from "./chart";
import { DemoError } from "./server";

const accountKey = "operating";
export const paymentCash = (payment: Pick<DemoAccountingPayment, "kind" | "amountCents">) =>
  payment.kind === "receipt" ? payment.amountCents : -payment.amountCents;
const withinDays = (first: Date, second: Date, days: number) =>
  Math.abs(first.getTime() - second.getTime()) <= days * 86_400_000;

export async function importBankItem(book: FinanceBook, input: z.infer<typeof bankInput>) {
  requireFinanceWrite(book, true);
  const entityId = book.entity.id;
  const where = { entityId_reference: { entityId, reference: input.reference } };
  const existing = await book.tx.demoBankItem.findUnique({ where });
  const { date, ...data } = input;
  if ((!existing || existing.status !== input.status) && input.status === "posted") {
    const month = input.date.slice(0, 7);
    const period = await book.tx.demoAccountingPeriod.findUnique({ where: { entityId_month: { entityId, month } } });
    if (period?.status === "hard-closed") throw new DemoError("Bank activity for this period is hard-closed.", 409);
  }
  if (existing) {
    if (existing.status === "pending" && input.status === "posted") {
      const item = await book.tx.demoBankItem.update({ where, data: { ...data, date: parseDate(date) } });
      await auditFinance(book, "bank.posted", item.id);
      return item;
    }
    if (existing.amountCents !== input.amountCents || existing.paymentRef !== (input.paymentRef ?? null) ||
        dateKey(existing.date) !== date || existing.description !== input.description) {
      throw new DemoError("This bank reference already has different details.", 409);
    }
    return existing;
  }
  const item = await book.tx.demoBankItem.create({ data: { ...data, entityId, accountKey, date: parseDate(date) } });
  await auditFinance(book, "bank.imported", item.id);
  return item;
}

export async function bankOverview(book: FinanceBook) {
  const entityId = book.entity.id;
  const [items, payments, statements] = await Promise.all([
    book.tx.demoBankItem.findMany({ where: { entityId }, orderBy: [{ date: "desc" }, { reference: "asc" }] }),
    book.tx.demoAccountingPayment.findMany({ where: { entityId }, orderBy: { date: "desc" } }),
    book.tx.demoBankStatement.findMany({ where: { entityId }, orderBy: { endingDate: "desc" } }),
  ]);
  const linked = new Set(items.map((item) => item.matchedPaymentId));
  return {
    statements,
    items: items.map((item) => {
      const candidates = item.status === "posted" && !item.matchedPaymentId ? payments.filter((payment) =>
        !linked.has(payment.id) && paymentCash(payment) === item.amountCents && withinDays(payment.date, item.date, 7),
      ).map((payment) => ({ id: payment.id, reference: payment.reference, date: payment.date })) : [];
      const exact = candidates.find((candidate) => candidate.reference === item.paymentRef);
      const state = item.matchedPaymentId || exact ? "Exact match" : candidates.length ? "Suggested match" : "Unmatched";
      return { ...item, candidates: exact ? [exact] : candidates, state, confirmed: Boolean(item.matchedPaymentId) };
    }),
  };
}

export async function matchBankItem(book: FinanceBook, itemId: string, paymentId: string) {
  requireFinanceWrite(book, true);
  const entityId = book.entity.id;
  const where = { entityId_id: { entityId, id: itemId } };
  const [item, payment] = await Promise.all([
    book.tx.demoBankItem.findUnique({ where }),
    book.tx.demoAccountingPayment.findUnique({ where: { entityId_id: { entityId, id: paymentId } }, include: { bankItem: true } }),
  ]);
  if (!item || !payment) throw new DemoError("Bank item or payment not found.", 404);
  if (item.matchedPaymentId === paymentId) return item;
  if (item.status !== "posted" || item.matchedPaymentId || payment.bankItem.length || item.amountCents !== paymentCash(payment)) {
    throw new DemoError("Choose an unmatched, posted bank item and a payment for the same amount.", 409);
  }
  if (!withinDays(payment.date, item.date, 7)) throw new DemoError("Check the dates: the bank item and payment must be within seven days.");
  const month = dateKey(item.date).slice(0, 7);
  const period = await book.tx.demoAccountingPeriod.findUnique({ where: { entityId_month: { entityId, month } } });
  if (period?.status === "hard-closed") throw new DemoError("Bank activity for this period is hard-closed.", 409);
  const result = await book.tx.demoBankItem.update({
    where, data: { matchedPaymentId: payment.id, matchedAt: new Date(), matchedBy: book.actor },
  });
  await auditFinance(book, "bank.matched", item.id);
  return result;
}

export async function reconcileStatement(book: FinanceBook, input: { date: string; endingCents: number; confirm: boolean }) {
  if (input.confirm) requireFinanceWrite(book, true);
  const entityId = book.entity.id;
  const end = parseDate(input.date);
  const [total, payments, unmatchedBankItems] = await Promise.all([
    book.tx.demoJournalLine.aggregate({
      where: { entityId, accountCode: ledgerCodes.cash, entry: { status: "posted", postingDate: { lte: end } } },
      _sum: { debitCents: true, creditCents: true },
    }),
    book.tx.demoAccountingPayment.findMany({
      where: { entityId, date: { lte: end }, bankItem: { none: { date: { lte: end } } } },
    }),
    book.tx.demoBankItem.count({ where: { entityId, date: { lte: end }, status: "posted", matchedPaymentId: null } }),
  ]);
  const ledgerCents = (total._sum.debitCents ?? 0) - (total._sum.creditCents ?? 0);
  const timingCents = payments.reduce((sum, payment) => sum + paymentCash(payment), 0);
  const adjustedLedgerCents = ledgerCents - timingCents;
  const differenceCents = input.endingCents - adjustedLedgerCents;
  if (input.confirm) {
    const month = input.date.slice(0, 7);
    const period = await book.tx.demoAccountingPeriod.findUnique({ where: { entityId_month: { entityId, month } } });
    if (period?.status === "hard-closed") throw new DemoError("This reconciliation period is hard-closed.", 409);
    if (differenceCents || unmatchedBankItems) throw new DemoError("Match outstanding bank items and bring the statement difference to zero.", 409);
    await book.tx.demoBankStatement.create({ data: {
      entityId, accountKey, endingDate: end, endingCents: input.endingCents, adjustedLedgerCents, actor: book.actor,
    } });
    await auditFinance(book, "bank.statement-reconciled", input.date);
  }
  return { ledgerCents, timingCents, adjustedLedgerCents, differenceCents, unmatchedBankItems };
}
