/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

/*
 * The Command Board's "Posted financials" summary. It reads the existing
 * GET /api/v1/financial/overview response for the signed-in account and selects six figures
 * from it unchanged. Nothing is summed, estimated or combined across accounts; the API scopes
 * the report to the session's account, and the summary refuses any report whose legal entity
 * does not belong to the account the dashboard is showing.
 */

import { localCalendarDate } from "./finance-records";

export const financeRoute = "/account/finance";
export const pricingRoute = "/account/pricing";

/** Month to date in the browser's local calendar, cash basis; balances are as of `to`. */
export function summaryPeriod(now: Date = new Date()) {
  const to = localCalendarDate(now);
  return { basis: "cash" as const, from: `${to.slice(0, 7)}-01`, to };
}
export type SummaryPeriod = ReturnType<typeof summaryPeriod>;

export function summaryUrl(period: SummaryPeriod) {
  return `/api/v1/financial/overview?${new URLSearchParams({ basis: period.basis, from: period.from, to: period.to })}`;
}

/** The parts of the overview response the summary reads (see app/api/v1/financial/[...resource]/route.ts). */
export type OverviewResponse = {
  role: string; historical: boolean; pendingEvents: number;
  entity: { accountKey: string; name: string };
  report: {
    query: { basis: string; from?: string; to?: string };
    netRevenueCents: number; cogsCents: number; expensesCents: number; netIncomeCents: number;
    ledgerCashCents: number; receivablesCents: number; payablesCents: number;
    drilldown: { withinPeriod: boolean }[];
  };
};

export type Figure = { key: string; label: string; cents: number; note?: string };
export type SummaryView = {
  entityName: string; role: string; historical: boolean; pendingEvents: number;
  period: { basis: string; from: string; to: string };
  /** Net revenue, operating expenses and net income for the period. */
  activity: Figure[];
  /** Ledger cash, receivables and payables as of the through date. */
  balances: Figure[];
  cogsCents: number;
  /** Posted journal entries dated within the period (cash basis), so zero totals are not read as "no activity". */
  periodEntries: number;
};

export type SummaryResult = { kind: "ready"; view: SummaryView } | { kind: "mismatch" } | { kind: "invalid" };

const cents = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value);

/**
 * Turns an overview response into the summary, only if it belongs to `tenantKey` and every figure
 * is a whole number of cents. Anything else yields no figures at all.
 */
export function buildSummary(response: unknown, tenantKey: string): SummaryResult {
  const body = response as Partial<OverviewResponse> | null;
  if (!body || typeof body !== "object" || !body.entity || !body.report) return { kind: "invalid" };
  if (body.entity.accountKey !== tenantKey) return { kind: "mismatch" };
  const report = body.report;
  const fields = ["netRevenueCents", "cogsCents", "expensesCents", "netIncomeCents", "ledgerCashCents", "receivablesCents", "payablesCents"] as const;
  if (!fields.every((field) => cents(report[field])) || !Array.isArray(report.drilldown) || typeof body.historical !== "boolean") return { kind: "invalid" };
  return { kind: "ready", view: {
    entityName: body.entity.name, role: String(body.role ?? ""), historical: body.historical,
    pendingEvents: cents(body.pendingEvents) ? body.pendingEvents : 0,
    period: { basis: report.query?.basis ?? "cash", from: report.query?.from ?? "", to: report.query?.to ?? "" },
    activity: [
      { key: "netRevenue", label: "Net revenue", cents: report.netRevenueCents },
      { key: "expenses", label: "Operating expenses", cents: report.expensesCents },
      { key: "netIncome", label: "Net income", cents: report.netIncomeCents, note: report.netIncomeCents < 0 ? "Net loss" : undefined },
    ],
    balances: [
      { key: "ledgerCash", label: "Ledger cash", cents: report.ledgerCashCents, note: report.ledgerCashCents < 0 ? "Negative balance" : undefined },
      { key: "receivables", label: "Receivables", cents: report.receivablesCents, note: report.receivablesCents < 0 ? "Negative balance" : undefined },
      { key: "payables", label: "Payables", cents: report.payablesCents, note: report.payablesCents < 0 ? "Negative balance" : undefined },
    ],
    cogsCents: report.cogsCents,
    periodEntries: report.drilldown.filter((row) => row?.withinPeriod === true).length,
  } };
}

// Exact messages from lib/demo/finance-access.ts (financeBook). Any other refusal is treated as unavailable.
export const noGrantMessage = "A customer finance permission is required.";
export const notActivatedMessage = "Activate Financial Management for this account first.";

export type SummaryFailure = {
  kind: "signed-out" | "no-access" | "not-activated" | "unavailable" | "error" | "mismatch";
  message: string; link?: { href: string; label: string }; retry: boolean;
};

/** Maps a failed request to a state that never includes financial figures. Unknown refusals are handled conservatively. */
export function classifyFailure(failure: { status?: number; message?: string }, accountOwner: boolean): SummaryFailure {
  if (failure.status === 401) return { kind: "signed-out", message: "Sign in again to see posted financials.", retry: false };
  if (failure.status === 403 && failure.message === noGrantMessage) {
    return accountOwner
      ? { kind: "no-access", message: "You don't have a finance role for this account yet. Grant yourself access in Financial Management.", link: { href: financeRoute, label: "Open Financial Management" }, retry: false }
      : { kind: "no-access", message: "You don't have a finance role for this account. Ask the account owner for access.", retry: false };
  }
  if (failure.status === 403 && failure.message === notActivatedMessage) {
    return accountOwner
      ? { kind: "not-activated", message: "Financial Management isn't active for this account.", link: { href: pricingRoute, label: "Open Subscription & pricing" }, retry: false }
      : { kind: "not-activated", message: "Financial Management isn't active for this account.", retry: false };
  }
  if (failure.status === 403) return { kind: "unavailable", message: "Posted financials aren't available for your account.", retry: false };
  return { kind: "error", message: "We couldn't load posted financials. Please try again.", retry: true };
}

export const mismatchFailure: SummaryFailure = {
  kind: "mismatch", message: "Your session now belongs to a different account than this dashboard. Reload the page to continue.", retry: false,
};

/** A response is used only if it answers the latest request and that request was not aborted. */
export function isCurrentResponse(requestId: number, latestRequestId: number, aborted: boolean) {
  return !aborted && requestId === latestRequestId;
}
