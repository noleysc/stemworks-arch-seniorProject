/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { isDeepStrictEqual } from "node:util";
import { eventInput, type FinancialEvent } from "./finance-input";
import { financeBook, requireFinanceWrite, type FinanceBook } from "./finance-access";
import { auditFinance, postDocument, postPayment } from "./ledger";
import { importBankItem } from "./reconciliation";
import { DemoError, demoTransaction } from "./server";
import type { DemoSessionState } from "@/lib/auth/session";

export async function processFinancialEvent(session: DemoSessionState, input: FinancialEvent, approve = false) {
  try {
    return await demoTransaction(async (tx) => {
      const book = await financeBook(tx, session);
      requireFinanceWrite(book, approve);
      const entityId = book.entity.id;
      const eventId = input.eventId;
      const where = { entityId_eventId: { entityId, eventId } };
      const prior = await tx.demoFinancialEvent.findUnique({ where });
      if (prior && !isDeepStrictEqual(prior.payload, input)) throw new DemoError("Event identifier already has a different payload.", 409);
      if (prior && ["posted", "duplicate", "rejected"].includes(prior.status)) return { status: "duplicate", eventId };
      if (!approve && prior?.status === "pending_approval") return { status: prior.status, eventId };
      let status = "pending_approval";
      if (book.role === "admin") status = await applyEvent(book, input);
      await tx.demoFinancialEvent.upsert({
        where, create: { entityId, eventId, eventType: input.eventType, payload: input, status }, update: { status, error: null },
      });
      await auditFinance(book, `event.${status}`, eventId);
      return { status, eventId };
    });
  } catch (error) {
    // Persist domain failures after the posting transaction rolls back. Access denials never create an event.
    if (error instanceof DemoError && error.status !== 401 && error.status !== 403) {
      await demoTransaction(async (tx) => {
        const book = await financeBook(tx, session);
        requireFinanceWrite(book, approve);
        const entityId = book.entity.id;
        const eventId = input.eventId;
        const where = { entityId_eventId: { entityId, eventId } };
        const prior = await tx.demoFinancialEvent.findUnique({ where });
        if (prior && (!isDeepStrictEqual(prior.payload, input) || !["pending_approval", "failed"].includes(prior.status))) return;
        const failure = { status: "failed", error: error.message };
        await tx.demoFinancialEvent.upsert({
          where, create: { entityId, eventId, eventType: input.eventType, payload: input, ...failure }, update: failure,
        });
        await auditFinance(book, "event.failed", eventId);
      });
    }
    throw error;
  }
}

export async function reviewEvent(session: DemoSessionState, eventId: string, reject: boolean) {
  const payload = await demoTransaction(async (tx) => {
    const book = await financeBook(tx, session);
    requireFinanceWrite(book, true);
    const where = { entityId_eventId: { entityId: book.entity.id, eventId } };
    const event = await tx.demoFinancialEvent.findUnique({ where });
    if (!event || !["pending_approval", "failed"].includes(event.status)) throw new DemoError("No reviewable financial event found.", 404);
    if (!reject) return eventInput.parse(event.payload);
    await tx.demoFinancialEvent.update({ where, data: { status: "rejected" } });
    await auditFinance(book, "event.rejected", eventId);
    return null;
  });
  return payload ? processFinancialEvent(session, payload, true) : { status: "rejected", eventId };
}

async function applyEvent(book: FinanceBook, input: FinancialEvent) {
  switch (input.eventType) {
    case "invoice.created":
    case "bill.created":
      if ((input.eventType === "invoice.created") !== (input.document.kind === "invoice")) throw new DemoError("The event type and document type must agree.");
      await postDocument(book, input.document);
      break;
    case "transaction.imported":
      await importBankItem(book, input.bank);
      break;
    case "payment.completed":
    case "invoice.paid":
    case "bill.paid":
    case "expense.created":
    case "payment.refunded": {
      const kind = input.eventType === "bill.paid" ? "bill-payment" : input.eventType === "expense.created" ? "expense"
        : input.eventType === "payment.refunded" ? "refund" : "receipt";
      if (input.eventType === "invoice.paid" && !input.payment.invoiceId) throw new DemoError("An invoice payment must identify the invoice.");
      return (await postPayment(book, input.payment, kind)).duplicate ? "duplicate" : "posted";
    }
  }
  return "posted";
}
