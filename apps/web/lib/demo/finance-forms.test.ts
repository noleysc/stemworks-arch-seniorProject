/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import { parseDollarsToCents } from "./currency";
import { documentEvent, paymentEvent } from "./finance-forms";
import { eventInput } from "./finance-input";

function dollars(value: string) {
  const result = parseDollarsToCents(value);
  if (!result.ok) throw new Error(result.error);
  return result.cents;
}

const invoiceId = "5f0b3c1e-8a7d-4c2b-9e61-3d2f4a5b6c7d";

test("$125.50 on an invoice produces exactly 12550 cents in a valid events request", () => {
  const payload = documentEvent("invoice", {
    reference: "INV-1001", party: "Acme Co", issueDate: "2026-01-15", dueDate: "2026-02-14", description: "Consulting",
  }, dollars("125.50"), "evt-1");
  assert.deepEqual(payload, {
    eventId: "evt-1", eventType: "invoice.created", currency: "USD", sourceModule: "demo-operations",
    document: {
      kind: "invoice", reference: "INV-1001", party: "Acme Co", issueDate: "2026-01-15", dueDate: "2026-02-14",
      items: [{ description: "Consulting", amountCents: 12550 }],
    },
  });
  const parsed = eventInput.parse(JSON.parse(JSON.stringify(payload)));
  assert.equal("document" in parsed && parsed.document.items[0].amountCents, 12550);
});

test("bills use the bill.created event with the converted amount", () => {
  const payload = documentEvent("bill", {
    reference: "B-7", party: "Supplier", issueDate: "2026-01-15", dueDate: "2026-01-30", description: "Stock",
  }, dollars("$1,250.00"));
  assert.equal(payload.eventType, "bill.created");
  assert.equal(payload.document.items[0].amountCents, 125000);
  assert.equal(eventInput.safeParse(JSON.parse(JSON.stringify(payload))).success, true);
});

test("payment, expense and refund events keep the existing payload contract with $125.50 = 12550", () => {
  const base = { reference: "PAY-1", date: "2026-02-01", invoiceId: "", originalRef: "", eventId: "" };
  const cases = [
    { type: "payment.completed", values: { ...base, invoiceId } },
    { type: "payment.completed", values: base },
    { type: "invoice.paid", values: { ...base, invoiceId } },
    { type: "bill.paid", values: { ...base, invoiceId } },
    { type: "expense.created", values: base },
    { type: "payment.refunded", values: { ...base, originalRef: "PAY-0" } },
  ];
  for (const { type, values } of cases) {
    const payload = paymentEvent(type, values, dollars("125.50"));
    const wire = JSON.parse(JSON.stringify(payload));
    assert.equal(wire.payment.amountCents, 12550, type);
    assert.equal(Number.isInteger(wire.payment.amountCents), true);
    // Empty optional form fields are omitted, exactly as before.
    assert.equal("invoiceId" in wire.payment, Boolean(values.invoiceId), type);
    assert.equal("originalRef" in wire.payment, Boolean(values.originalRef), type);
    assert.equal(eventInput.safeParse(wire).success, true, `${type} should satisfy the API schema`);
  }
});

test("a supplied event identifier is reused for replay testing, otherwise a new one is generated", () => {
  const values = { reference: "PAY-2", date: "2026-02-01", eventId: "replay-1" };
  assert.equal(paymentEvent("payment.completed", values, 100).eventId, "replay-1");
  const first = paymentEvent("payment.completed", { ...values, eventId: "" }, 100).eventId;
  const second = paymentEvent("payment.completed", { ...values, eventId: "" }, 100).eventId;
  assert.match(first, /^[0-9a-f-]{36}$/);
  assert.notEqual(first, second);
});
