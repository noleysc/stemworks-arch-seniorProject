/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import type { DemoSessionState } from "@/lib/auth/session";
import { financeBook } from "./finance-access";
import { processFinancialEvent, reviewEvent } from "./financial-events";
import { financialReport } from "./financial-reports";
import { changePeriod, createManualEntry, enterOpening, reverseEntry, transitionEntry } from "./ledger";
import { demoDatabase, demoTransaction } from "./server";
import { ensureFinanceEntity } from "./subscription";
import { demoCatalog, financialBlock, pricingExamples } from "./pricing";
import { bankOverview, importBankItem, matchBankItem, reconcileStatement } from "./reconciliation";
import type { FinancialEvent } from "./finance-input";

// Run only against a separately bootstrapped schema, never the client-meeting demo data.
const testEnabled = process.env.STEMWORKS_DEMO_TEST === "true";
const testSchema = process.env.STEMWORKS_DEMO_DATABASE_URL && new URL(process.env.STEMWORKS_DEMO_DATABASE_URL).searchParams.get("schema");

test("financial demo: isolation, opening, deduplication, cash/accrual, reconciliation and immutable closed periods", { skip: !testEnabled }, async () => {
  assert.notEqual(process.env.VERCEL, "1", "Use the isolated demo database for these tests.");
  assert.match(testSchema || "", /^integration_[a-z0-9_]+$/);
  // Synthetic session keys avoid colliding across test runs in the same isolated schema.
  const key = `a-${randomUUID()}`;
  const first: DemoSessionState = { signedIn: true, appOwner: false, role: "owner", activeVenture: key as DemoSessionState["activeVenture"] };
  const other = { ...first, activeVenture: `b-${randomUUID()}` as DemoSessionState["activeVenture"] };
  const employee = { ...first, role: "employee" as const };
  const ventures = [{ ...pricingExamples[0].ventures[0], createdAt: "2026-01-01T00:00:00Z", blocks: [financialBlock] }];
  const withBook = <T>(work: (book: Awaited<ReturnType<typeof financeBook>>) => Promise<T>) =>
    demoTransaction(async (tx) => work(await financeBook(tx, first)));
  const commonEvent = { currency: "USD" as const, sourceModule: "test" };
  const invoiceEvent: FinancialEvent = {
    ...commonEvent, eventId: "invoice-created", eventType: "invoice.created",
    document: { kind: "invoice", reference: "JAN", party: "Sample buyer",
      issueDate: "2026-01-21", dueDate: "2026-02-20", items: [{ description: "Consulting", amountCents: 100000 }] },
  };

  const oldDemoNext = process.env.STEMWORKS_DEMO_NEXT;
  process.env.STEMWORKS_DEMO_NEXT = "true";
  try {
    await demoTransaction(async (tx) => {
      for (const accountKey of [key, other.activeVenture]) {
        await tx.demoCommercialAccount.create({ data: { key: accountKey, clock: new Date("2026-01-01Z") } });
        await tx.demoSubscription.create({ data: {
          accountKey, interval: "annual", catalogVersion: 0, status: "active", effective: ventures,
          periodStart: new Date("2026-01-01Z"), periodEnd: new Date("2027-01-01Z"),
        } });
        await ensureFinanceEntity(tx, accountKey, accountKey, demoCatalog, ventures);
        await tx.demoFinanceGrant.create({ data: { accountKey, email: "demo:owner", role: "admin" } });
      }
    });
    await assert.rejects(demoTransaction((tx) => financeBook(tx, { ...first, appOwner: true })), /permission/);
    await assert.rejects(demoTransaction((tx) => financeBook(tx, employee)), /permission/);
    await withBook((book) => enterOpening(book, { date: "2026-01-01", lines: [
      { accountCode: "1000", debitCents: 20000, creditCents: 0 },
      { accountCode: "3000", debitCents: 0, creditCents: 20000 },
    ], invoices: [{ ...invoiceEvent.document, reference: "OPEN", issueDate: "2025-12-15", items: [{ description: "Outstanding", amountCents: 5000 }] }] }));
    assert.equal((await withBook((book) => financialReport(book, { basis: "accrual", to: "2026-01-01" }))).receivablesCents, 5000);
    assert.equal((await processFinancialEvent(first, invoiceEvent)).status, "posted");
    assert.equal((await processFinancialEvent(first, invoiceEvent)).status, "duplicate");
    const invoice = await withBook((book) => book.tx.demoInvoice.findFirstOrThrow({ where: { entityId: book.entity.id, reference: "JAN" } }));
    await assert.rejects(processFinancialEvent(other, {
      ...commonEvent, eventType: "invoice.paid", eventId: "bad-cross-entity",
      payment: { invoiceId: invoice.id, date: "2026-02-02", amountCents: 1000, reference: "cross-payment" },
    }), /not found/);
    const payment = { invoiceId: invoice.id, date: "2026-02-02", amountCents: 25000, reference: "COMMON-1" };
    await Promise.all([
      processFinancialEvent(first, { ...commonEvent, eventType: "payment.completed", eventId: "pay-event", payment }),
      processFinancialEvent(first, { ...commonEvent, eventType: "invoice.paid", eventId: "related-event", payment }),
    ]);
    assert.equal((await withBook((book) => financialReport(book, { basis: "cash" }))).receivablesCents, 80000);
    await processFinancialEvent(first, {
      ...commonEvent, eventType: "invoice.paid", eventId: "final-payment",
      payment: { invoiceId: invoice.id, date: "2026-02-04", amountCents: 75000, reference: "COMMON-2" },
    });
    await processFinancialEvent(first, {
      ...commonEvent, eventType: "payment.refunded", eventId: "refund-event",
      payment: { originalRef: payment.reference, date: "2026-02-05", reference: "REF-1", amountCents: 5000 },
    });
    const accrualJanuary = await withBook((book) => financialReport(book, { basis: "accrual", to: "2026-01-31" }));
    const cashJanuary = await withBook((book) => financialReport(book, { basis: "cash", to: "2026-01-31" }));
    const cashFebruary = await withBook((book) => financialReport(book, { basis: "cash", from: "2026-02-01", to: "2026-02-28" }));
    assert.equal(accrualJanuary.netRevenueCents, 100000);
    assert.equal(cashJanuary.netRevenueCents, 0);
    assert.equal(cashFebruary.netRevenueCents, 95000);
    assert.equal(cashFebruary.receivablesCents, 5000); // Refund does not reopen the paid invoice.
    assert.equal(cashFebruary.balanceSheet.assetsCents, cashFebruary.balanceSheet.liabilitiesCents + cashFebruary.balanceSheet.equityCents);
    assert.equal(cashFebruary.cashFlow.changeCents, 95000);
    const bank = await withBook((book) => importBankItem(book, {
      reference: "BANK-1", paymentRef: payment.reference, date: "2026-02-02",
      amountCents: 25000, description: "Simulated deposit", status: "posted",
    }));
    const bankView = await withBook(bankOverview);
    assert.equal(bankView.items[0].state, "Exact match");
    await withBook((book) => matchBankItem(book, bank.id, bankView.items[0].candidates[0].id));
    const statement = await withBook((book) => reconcileStatement(book, { date: "2026-02-28", endingCents: 45000, confirm: true }));
    assert.equal(statement.differenceCents, 0);
    assert.equal(statement.timingCents, 70000);
    const manual = { description: "Manual journal", date: "2026-02-06", submit: true, lines: [
      { accountCode: "6000", debitCents: 1000, creditCents: 0 },
      { accountCode: "1000", debitCents: 0, creditCents: 1000 },
    ] };
    const invalid = { ...manual, lines: [manual.lines[0], { ...manual.lines[1], creditCents: 999 }] };
    await assert.rejects(withBook((book) => createManualEntry(book, invalid)), /balance/);
    const entry = await withBook((book) => createManualEntry(book, manual));
    await withBook((book) => transitionEntry(book, entry.id, "post"));
    await assert.rejects(withBook((book) => book.tx.demoJournalEntry.update({
      where: { entityId_id: { entityId: book.entity.id, id: entry.id } }, data: { description: "illegal edit" },
    })), /immutable/);
    await withBook((book) => reverseEntry(book, entry.id, "2026-02-07"));
    await assert.rejects(withBook((book) => reverseEntry(book, entry.id, "2026-02-07")), /already/);
    await withBook((book) => changePeriod(book, { month: "2026-01", status: "hard-closed" }));
    await assert.rejects(withBook((book) => createManualEntry(book, { ...manual, date: "2026-01-25" })), /hard-closed/);
    await withBook((book) => book.tx.demoFinanceGrant.create({ data: { accountKey: key, email: "demo:employee", role: "staff" } }));
    const submitted = { ...invoiceEvent, eventId: "staff-event", document: { ...invoiceEvent.document, reference: "STAFF", issueDate: "2026-02-03" } };
    assert.equal((await processFinancialEvent(employee, submitted)).status, "pending_approval");
    assert.equal((await reviewEvent(first, submitted.eventId, false)).status, "posted");
    await withBook((book) => book.tx.demoFinanceGrant.update({
      where: { accountKey_email: { accountKey: key, email: "demo:employee" } }, data: { role: "viewer" },
    }));
    await demoTransaction(async (tx) => {
      const viewer = await financeBook(tx, employee);
      assert.equal(viewer.role, "viewer");
      assert.ok((await financialReport(viewer, { basis: "cash" })).ledgerCashCents > 0);
      await assert.rejects(createManualEntry(viewer, manual), /write permission/);
    });
    await withBook((book) => book.tx.demoSubscription.update({ where: { accountKey: key }, data: { status: "expired" } }));
    assert.equal(await withBook(async (book) => book.historical), true);
    await assert.rejects(withBook((book) => createManualEntry(book, manual)), /read-only/);
  } finally {
    await demoDatabase().$disconnect();
    if (oldDemoNext === undefined) delete process.env.STEMWORKS_DEMO_NEXT;
    else process.env.STEMWORKS_DEMO_NEXT = oldDemoNext;
  }
});
