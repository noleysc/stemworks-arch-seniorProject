/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

/*
 * Readable descriptions for the "Review and retry financial events" list. Each event's stored
 * payload has the shape accepted by `eventInput` (lib/demo/finance-input.ts); only the fields
 * below are read, each is validated, and anything missing or malformed is reported as
 * unavailable rather than guessed. The raw payload is never returned for display.
 */

export type ReviewEvent = { eventId: string; eventType: string; status: string; error: string | null; payload?: unknown };

export type EventDescription = {
  eventId: string;
  typeLabel: string;
  reference: string | null;
  /** Integer cents as recorded; signed only for simulated bank imports (negative is money out). */
  amountCents: number | null;
  date: string | null;
  /** A short secondary detail from the payload, such as the customer or vendor, or the refunded payment. */
  detail: string | null;
  statusLabel: string;
  error: string | null;
};

const typeLabels: Record<string, string> = {
  "invoice.created": "Customer invoice",
  "bill.created": "Vendor bill",
  "payment.completed": "Customer payment",
  "invoice.paid": "Invoice payment",
  "bill.paid": "Bill payment",
  "expense.created": "Standalone expense",
  "payment.refunded": "Sales refund",
  "transaction.imported": "Simulated bank import",
};
const statusLabels: Record<string, string> = { pending_approval: "Awaiting approval", failed: "Failed" };

const maxText = 100;
const object = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
const text = (value: unknown) => {
  if (typeof value !== "string" || !value.trim()) return null;
  const trimmed = value.trim();
  return trimmed.length > maxText ? `${trimmed.slice(0, maxText - 1)}…` : trimmed;
};
const isoDate = (value: unknown) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? value : null;
};
const positiveCents = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : null;
const nonZeroCents = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value !== 0 ? value : null;

/** A document's total is the sum of its line items, as the API defines it; any invalid item makes it unavailable. */
function documentTotal(items: unknown): number | null {
  if (!Array.isArray(items) || !items.length) return null;
  let total = 0;
  for (const item of items) {
    const cents = positiveCents(object(item)?.amountCents);
    if (cents === null) return null;
    total += cents;
  }
  return Number.isSafeInteger(total) ? total : null;
}

export function describeEvent(event: ReviewEvent): EventDescription {
  const base = {
    eventId: event.eventId,
    typeLabel: typeLabels[event.eventType] ?? `Other event (${text(event.eventType) ?? "unknown type"})`,
    statusLabel: statusLabels[event.status] ?? text(event.status) ?? "Unknown status",
    error: text(event.error),
  };
  const payload = object(event.payload);
  const empty = { reference: null, amountCents: null, date: null, detail: null };
  if (!payload || !(event.eventType in typeLabels)) return { ...base, ...empty };

  if (event.eventType === "invoice.created" || event.eventType === "bill.created") {
    const document = object(payload.document);
    return { ...base, reference: text(document?.reference), amountCents: documentTotal(document?.items), date: isoDate(document?.issueDate), detail: text(document?.party) };
  }
  if (event.eventType === "transaction.imported") {
    const bank = object(payload.bank);
    const paymentRef = text(bank?.paymentRef);
    return { ...base, reference: text(bank?.reference), amountCents: nonZeroCents(bank?.amountCents), date: isoDate(bank?.date),
      detail: paymentRef ? `Payment reference ${paymentRef}` : text(bank?.description) };
  }
  const payment = object(payload.payment);
  const originalRef = text(payment?.originalRef);
  return { ...base, reference: text(payment?.reference), amountCents: positiveCents(payment?.amountCents), date: isoDate(payment?.date),
    detail: event.eventType === "payment.refunded" && originalRef ? `Refund of payment ${originalRef}` : null };
}
