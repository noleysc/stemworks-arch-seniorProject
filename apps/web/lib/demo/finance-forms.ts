/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

/*
 * Builds the existing POST /api/v1/financial/events payloads from the Transactions forms.
 * The shapes are unchanged from the original inline form handlers; only the amount now
 * arrives as integer cents already converted from the dollar field.
 */

type Values = Record<string, string>;

export function eventPayload<T extends object>(eventType: string, details: T, eventId: string = crypto.randomUUID()) {
  return { eventId, eventType, currency: "USD", sourceModule: "demo-operations", ...details };
}

export function documentEvent(kind: string, values: Values, amountCents: number, eventId?: string) {
  return eventPayload(kind === "invoice" ? "invoice.created" : "bill.created", {
    document: {
      kind, reference: values.reference, party: values.party, issueDate: values.issueDate, dueDate: values.dueDate,
      items: [{ description: values.description, amountCents }],
    },
  }, eventId);
}

export function paymentEvent(eventType: string, values: Values, amountCents: number) {
  return eventPayload(eventType, { payment: {
    reference: values.reference, date: values.date, amountCents,
    invoiceId: values.invoiceId || undefined, originalRef: values.originalRef || undefined,
  } }, values.eventId || undefined);
}
