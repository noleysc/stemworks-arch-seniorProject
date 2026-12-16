/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { z } from "zod";

export const accountTypes = ["asset", "liability", "equity", "revenue", "cogs", "expense"] as const;
export const financeRoles = ["admin", "staff", "viewer"] as const;
export const dateInput = z.iso.date();
export const ref = z.string().trim().min(1).max(100);
export const code = z.string().regex(/^[A-Za-z0-9-]{1,18}$/);
const memo = z.string().trim().min(1).max(200);
const maxAmount = 100_000_000;
export const signedCents = z.number().int().min(-maxAmount).max(maxAmount);
const amountCents = z.number().int().positive().max(maxAmount);
const debitCredit = amountCents.or(z.literal(0));
export const linesInput = z.array(z.object({
  accountCode: code, debitCents: debitCredit, creditCents: debitCredit,
  description: z.string().trim().max(200).optional(),
})).min(2).max(20);

export const documentInput = z.object({
  kind: z.enum(["invoice", "bill"]), reference: ref, party: memo,
  issueDate: dateInput, dueDate: dateInput,
  items: z.array(z.object({ description: memo, amountCents })).min(1).max(20)
    .refine((items) => items.reduce((sum, item) => sum + item.amountCents, 0) <= maxAmount, "Document total exceeds the supported amount."),
});

const paymentInput = z.object({
  reference: ref, date: dateInput, amountCents, invoiceId: z.uuid().optional(),
});
export const bankInput = z.object({
  reference: ref, paymentRef: ref.optional(), date: dateInput, description: memo,
  amountCents: signedCents.refine((value) => value !== 0, "Bank transaction cannot be zero."),
  status: z.enum(["pending", "posted"]).default("posted"),
});
const sourceEvent = z.object({
  eventId: ref, currency: z.literal("USD"), sourceModule: z.string().trim().min(1).max(60),
});
export const eventInput = z.discriminatedUnion("eventType", [
  sourceEvent.extend({ eventType: z.enum(["invoice.created", "bill.created"]), document: documentInput }),
  sourceEvent.extend({ eventType: z.enum(["payment.completed", "invoice.paid", "bill.paid", "expense.created"]), payment: paymentInput }),
  sourceEvent.extend({ eventType: z.literal("payment.refunded"), payment: paymentInput.extend({ originalRef: ref }) }),
  sourceEvent.extend({ eventType: z.literal("transaction.imported"), bank: bankInput }),
]);

export const openingInput = z.object({
  date: dateInput, lines: linesInput.or(z.tuple([])),
  invoices: z.array(documentInput).max(20),
}).refine((data) => data.lines.length > 0 || data.invoices.length > 0, "Provide balances or outstanding documents.");
export const journalInput = z.object({
  date: dateInput, description: memo, lines: linesInput, submit: z.boolean().default(false),
});
export const accountInput = z.object({
  code, name: memo, type: z.enum(accountTypes), parentCode: code.optional(), description: memo.optional(),
  taxClass: code.optional(), cashFlowClass: z.enum(["operating", "investing", "financing"]).optional(),
});
export const periodInput = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  status: z.enum(["open", "soft-closed", "hard-closed"]),
});
export const basisInput = z.enum(["cash", "accrual"]);
export const reportsInput = z.object({
  basis: basisInput.default("cash"), from: dateInput.optional(), to: dateInput.optional(),
}).refine((value) => !value.from || !value.to || value.from <= value.to, "Start date must be before end date.");
export type FinancialEvent = z.infer<typeof eventInput>;
