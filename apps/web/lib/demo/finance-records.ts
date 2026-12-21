/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

/*
 * Presentation model for the Transactions records table. It only reshapes what
 * GET /api/v1/financial/documents already returns; nothing here posts, edits or
 * totals ledger amounts. Invoices/bills and the payments applied to them stay
 * separate rows, and the table never sums across rows, so revenue is not double-counted.
 */

export type SourceDocument = {
  id: string; kind: string; reference: string; party: string; issueDate: string; dueDate: string;
  amountCents: number; outstandingCents: number; opening: boolean; lines?: { description: string }[];
};
export type SourcePayment = {
  id: string; kind: string; reference: string; date: string; amountCents: number;
  invoiceId: string | null; originalId: string | null;
};

export const recordTypes = ["invoice", "bill", "receipt", "bill-payment", "expense", "refund"] as const;
export type RecordType = typeof recordTypes[number];
export const recordStatuses = ["open", "partially-paid", "overdue", "paid", "posted"] as const;
export type RecordStatus = typeof recordStatuses[number];

export const typeLabels: Record<RecordType, string> = {
  invoice: "Invoice", bill: "Bill", receipt: "Customer payment", "bill-payment": "Bill payment",
  expense: "Expense", refund: "Refund",
};
export const statusLabels: Record<RecordStatus, string> = {
  open: "Open", "partially-paid": "Partially paid", overdue: "Overdue", paid: "Paid", posted: "Posted",
};

export type FinanceRecord = {
  id: string; source: "document" | "payment"; date: string; reference: string; party: string;
  description: string; type: RecordType; status: RecordStatus; amountCents: number;
  /** Remaining balance for invoices and bills; null for payments. */
  balanceCents: number | null; dueDate: string | null;
};

const day = (value: string) => value.slice(0, 10);

/**
 * The viewer's local calendar date as YYYY-MM-DD, used as "today" for the Overdue status.
 * Deliberately not `toISOString()`, which returns the UTC date: in the evening west of UTC
 * that is already tomorrow and would mark invoices due today as overdue a few hours early.
 * Browser-local dates are used until the legal entity's business time zone is integrated.
 */
export function localCalendarDate(now: Date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
const isRecordType = (value: string): value is RecordType => (recordTypes as readonly string[]).includes(value);

export function documentStatus(doc: Pick<SourceDocument, "amountCents" | "outstandingCents" | "dueDate">, today: string): RecordStatus {
  if (doc.outstandingCents <= 0) return "paid";
  if (day(doc.dueDate) < today) return "overdue";
  return doc.outstandingCents < doc.amountCents ? "partially-paid" : "open";
}

/** Builds one row per posted invoice, bill and payment. `today` is a YYYY-MM-DD date used only for "Overdue". */
export function buildFinanceRecords(documents: SourceDocument[], payments: SourcePayment[], today: string): FinanceRecord[] {
  const docs = new Map(documents.map((doc) => [doc.id, doc]));
  const paymentsById = new Map(payments.map((payment) => [payment.id, payment]));
  const rows: FinanceRecord[] = [];
  for (const doc of documents) {
    if (!isRecordType(doc.kind)) continue;
    const lines = (doc.lines ?? []).map((line) => line.description).filter(Boolean).join("; ");
    rows.push({
      id: `document:${doc.id}`, source: "document", date: day(doc.issueDate), reference: doc.reference, party: doc.party,
      description: [doc.opening ? "Opening balance" : "", lines].filter(Boolean).join(" · "),
      type: doc.kind, status: documentStatus(doc, today), amountCents: doc.amountCents,
      balanceCents: Math.max(doc.outstandingCents, 0), dueDate: day(doc.dueDate),
    });
  }
  for (const payment of payments) {
    if (!isRecordType(payment.kind)) continue;
    const original = payment.originalId ? paymentsById.get(payment.originalId) : undefined;
    const doc = docs.get(payment.invoiceId ?? original?.invoiceId ?? "");
    rows.push({
      id: `payment:${payment.id}`, source: "payment", date: day(payment.date), reference: payment.reference,
      party: doc?.party ?? "", description: paymentDescription(payment.kind, doc, original), type: payment.kind,
      status: "posted", amountCents: payment.amountCents, balanceCents: null, dueDate: null,
    });
  }
  return rows;
}

function paymentDescription(kind: RecordType, doc?: SourceDocument, original?: SourcePayment) {
  if (kind === "refund") return original ? `Refund of payment ${original.reference}` : "Approved sales refund";
  if (kind === "expense") return "Standalone expense";
  if (!doc) return kind === "bill-payment" ? "Bill payment" : "Unapplied customer payment";
  return `Applied to ${doc.kind} ${doc.reference}`;
}

/** `from` and `to` are optional YYYY-MM-DD bounds on the record date; both are inclusive. */
export type RecordFilters = { query: string; type: RecordType | "all"; status: RecordStatus | "all"; from?: string; to?: string };
export const emptyFilters: RecordFilters = { query: "", type: "all", status: "all", from: "", to: "" };

const isCalendarDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, dayOfMonth] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, dayOfMonth));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === dayOfMonth;
};

/** Returns a message when the optional date range is unusable, otherwise null. Equal dates are a valid one-day range. */
export function dateRangeError(from = "", to = ""): string | null {
  if ((from && !isCalendarDate(from)) || (to && !isCalendarDate(to))) return "Enter dates as valid calendar dates (YYYY-MM-DD).";
  if (from && to && from > to) return "The start date must be on or before the end date.";
  return null;
}

/**
 * Case-insensitive search across reference, party, description and type (every word must match),
 * combined with type, status and inclusive date filters. An invalid date range matches nothing,
 * so the table never shows results for a range it could not apply.
 */
export function filterFinanceRecords(records: FinanceRecord[], filters: RecordFilters): FinanceRecord[] {
  const { from = "", to = "" } = filters;
  if (dateRangeError(from, to)) return [];
  const words = filters.query.toLowerCase().split(/\s+/).filter(Boolean);
  return records.filter((record) => {
    if (from && record.date < from) return false;
    if (to && record.date > to) return false;
    if (filters.type !== "all" && record.type !== filters.type) return false;
    if (filters.status !== "all" && record.status !== filters.status) return false;
    if (!words.length) return true;
    const haystack = [record.reference, record.party, record.description, typeLabels[record.type]].join(" ").toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}

export type SortKey = "date" | "amount";
export type RecordSort = { key: SortKey; direction: "asc" | "desc" };
export const defaultSort: RecordSort = { key: "date", direction: "desc" };

/** Returns a new array sorted by date or amount. Ties fall back to date, then reference, so order is stable. */
export function sortFinanceRecords(records: FinanceRecord[], sort: RecordSort): FinanceRecord[] {
  const sign = sort.direction === "asc" ? 1 : -1;
  return [...records].sort((a, b) => {
    const primary = sort.key === "amount" ? a.amountCents - b.amountCents : a.date.localeCompare(b.date);
    return sign * primary || sign * a.date.localeCompare(b.date) || a.reference.localeCompare(b.reference) || a.id.localeCompare(b.id);
  });
}
