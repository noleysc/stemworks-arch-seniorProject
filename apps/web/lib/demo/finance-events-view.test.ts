/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import { bankImportPayload } from "./finance-bank";
import { describeEvent, type ReviewEvent } from "./finance-events-view";
import { documentEvent, eventPayload, paymentEvent } from "./finance-forms";
import { eventInput } from "./finance-input";

// Payloads are built with the app's own builders and checked against the API schema, so they match what is stored.
const stored = (payload: { eventId: string; eventType: string }, status = "pending_approval", error: string | null = null): ReviewEvent => {
  const parsed = eventInput.parse(JSON.parse(JSON.stringify(payload)));
  return { eventId: parsed.eventId, eventType: parsed.eventType, status, error, payload: parsed };
};
const fields = (event: ReviewEvent) => {
  const view = describeEvent(event);
  return [view.typeLabel, view.reference, view.amountCents, view.date, view.detail, view.statusLabel];
};

test("standalone expenses show their reference, exact amount and date", () => {
  const event = stored(paymentEvent("expense.created", { reference: "EXP-003", date: "2026-12-22" }, 2500));
  assert.deepEqual(fields(event), ["Standalone expense", "EXP-003", 2500, "2026-12-22", null, "Awaiting approval"]);
  assert.equal(describeEvent(event).eventId, event.eventId, "event ID kept for traceability");
});

test("every supported payment event uses the payment fields", () => {
  const invoiceId = "5f0b3c1e-8a7d-4c2b-9e61-3d2f4a5b6c7d";
  const base = { reference: "PAY-1", date: "2026-02-01" };
  assert.deepEqual(fields(stored(paymentEvent("payment.completed", base, 12550))), ["Customer payment", "PAY-1", 12550, "2026-02-01", null, "Awaiting approval"]);
  assert.deepEqual(fields(stored(paymentEvent("invoice.paid", { ...base, invoiceId }, 7500))), ["Invoice payment", "PAY-1", 7500, "2026-02-01", null, "Awaiting approval"]);
  assert.deepEqual(fields(stored(paymentEvent("bill.paid", { ...base, invoiceId }, 9000))), ["Bill payment", "PAY-1", 9000, "2026-02-01", null, "Awaiting approval"]);
  assert.deepEqual(fields(stored(paymentEvent("payment.refunded", { ...base, reference: "REF-1", originalRef: "PAY-0" }, 1000))),
    ["Sales refund", "REF-1", 1000, "2026-02-01", "Refund of payment PAY-0", "Awaiting approval"]);
});

test("invoices and bills show the document reference, total of their items, issue date and party", () => {
  const invoice = stored(documentEvent("invoice", { reference: "INV-9", party: "Acme Co", issueDate: "2026-01-15", dueDate: "2026-02-14", description: "Work" }, 12550));
  assert.deepEqual(fields(invoice), ["Customer invoice", "INV-9", 12550, "2026-01-15", "Acme Co", "Awaiting approval"]);
  // A multi-line document (as the API allows) totals its items exactly.
  const multi = stored(eventPayload("bill.created", { document: { kind: "bill", reference: "B-2", party: "Supplier", issueDate: "2026-01-05", dueDate: "2026-01-20",
    items: [{ description: "Paper", amountCents: 1999 }, { description: "Ink", amountCents: 1 }] } }, "evt-bill"));
  assert.deepEqual(fields(multi), ["Vendor bill", "B-2", 2000, "2026-01-05", "Supplier", "Awaiting approval"]);
});

test("simulated bank imports keep the signed amount (negative is money out)", () => {
  const out = stored(eventPayload("transaction.imported", { bank: bankImportPayload(
    { reference: "BANK-7", paymentRef: "", date: "2026-03-01", description: "Bank fee", status: "posted" }, "out", 500) }, "evt-bank"));
  assert.deepEqual(fields(out), ["Simulated bank import", "BANK-7", -500, "2026-03-01", "Bank fee", "Awaiting approval"]);
  const matched = stored(eventPayload("transaction.imported", { bank: bankImportPayload(
    { reference: "BANK-8", paymentRef: "PAY-1", date: "2026-03-02", description: "Deposit", status: "posted" }, "in", 12550) }, "evt-bank-2"));
  assert.equal(describeEvent(matched).detail, "Payment reference PAY-1");
  assert.equal(describeEvent(matched).amountCents, 12550);
});

test("failed events show the failure and keep their status", () => {
  const failed = stored(paymentEvent("invoice.paid", { reference: "PAY-9", date: "2026-02-01", invoiceId: "5f0b3c1e-8a7d-4c2b-9e61-3d2f4a5b6c7d" }, 100),
    "failed", "Payment exceeds the outstanding balance or predates the document.");
  const view = describeEvent(failed);
  assert.equal(view.statusLabel, "Failed");
  assert.equal(view.error, "Payment exceeds the outstanding balance or predates the document.");
});

test("missing or invalid payload fields are reported as unavailable, never guessed", () => {
  const event = (payload: unknown, eventType = "expense.created"): ReviewEvent => ({ eventId: "e1", eventType, status: "pending_approval", error: null, payload });
  for (const payload of [undefined, null, "text", [], {}, { payment: null }, { payment: [] }]) {
    assert.deepEqual(fields(event(payload)).slice(1, 5), [null, null, null, null], JSON.stringify(payload));
  }
  const bad = describeEvent(event({ payment: { reference: "   ", date: "2026-02-30", amountCents: 12.5 } }));
  assert.deepEqual([bad.reference, bad.date, bad.amountCents], [null, null, null]);
  assert.equal(describeEvent(event({ payment: { reference: "X", date: "2026-01-01", amountCents: -5 } })).amountCents, null, "payments are positive");
  assert.equal(describeEvent(event({ payment: { reference: "X", date: "2026-01-01", amountCents: "2500" } })).amountCents, null, "no string coercion");
  assert.equal(describeEvent(event({ bank: { amountCents: 0 } }, "transaction.imported")).amountCents, null, "bank amounts are non-zero");
  // One bad line item makes the document total unavailable rather than partial.
  const doc = describeEvent(event({ document: { reference: "INV-1", issueDate: "2026-01-01", party: "A", items: [{ amountCents: 100 }, { amountCents: "x" }] } }, "invoice.created"));
  assert.deepEqual([doc.reference, doc.amountCents], ["INV-1", null]);
  assert.equal(describeEvent(event({ document: { reference: "INV-1", items: [] } }, "invoice.created")).amountCents, null);
});

test("unknown event types and statuses are labeled without reading their payload", () => {
  const view = describeEvent({ eventId: "e2", eventType: "inventory.adjusted", status: "queued", error: null, payload: { payment: { reference: "SECRET", amountCents: 999 } } });
  assert.deepEqual([view.typeLabel, view.reference, view.amountCents, view.statusLabel], ["Other event (inventory.adjusted)", null, null, "queued"]);
});

test("only selected fields are returned, and long text is shortened", () => {
  const view = describeEvent({ eventId: "e3", eventType: "expense.created", status: "pending_approval", error: null,
    payload: { payment: { reference: "R".repeat(150), date: "2026-01-01", amountCents: 100, internalNote: "do not show" }, sourceModule: "demo-operations" } });
  assert.deepEqual(Object.keys(view).sort(), ["amountCents", "date", "detail", "error", "eventId", "reference", "statusLabel", "typeLabel"]);
  assert.equal(view.reference!.length, 100);
  assert.ok(view.reference!.endsWith("…"));
  assert.ok(!JSON.stringify(view).includes("do not show"));
  assert.ok(!JSON.stringify(view).includes("demo-operations"));
});
