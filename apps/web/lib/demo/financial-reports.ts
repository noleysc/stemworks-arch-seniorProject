/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import type { z } from "zod";
import { ledgerCodes as codes } from "./chart";
import type { FinanceBook } from "./finance-access";
import type { reportsInput } from "./finance-input";
import { dateKey, parseDate } from "./ledger";
import { multiplyAndRound } from "./pricing";

const cashExcluded = new Set(["invoice", "bill", "opening.invoice", "opening.bill"]);
const ratio = (part: number, whole: number) => whole === 0 ? null : multiplyAndRound(part, whole < 0 ? -10000 : 10000, Math.abs(whole));

function membershipSign(type: string) {
  return type === "liability" || type === "equity" || type === "revenue" ? -1 : 1;
}

export async function financialReport(book: FinanceBook, query: z.infer<typeof reportsInput>) {
  const entityId = book.entity.id;
  const to = query.to ? parseDate(query.to) : undefined;
  const [accounts, entries, documents, statement] = await Promise.all([
    book.tx.demoLedgerAccount.findMany({ where: { entityId }, orderBy: { code: "asc" } }),
    book.tx.demoJournalEntry.findMany({
      where: { entityId, status: "posted", postingDate: { lte: to } },
      include: { lines: true }, orderBy: [{ postingDate: "asc" }, { number: "asc" }],
    }),
    book.tx.demoInvoice.findMany({
      where: { entityId, issueDate: { lte: to }, ...(to && book.entity.openingDate && to < book.entity.openingDate ? { opening: false } : {}) },
      include: { payments: { where: { kind: { not: "refund" }, date: { lte: to } } } },
    }),
    book.tx.demoBankStatement.findFirst({
      where: { entityId, endingDate: { lte: to } }, orderBy: { endingDate: "desc" },
    }),
  ]);
  const totals = new Map<string, number>();
  const periodTotals = new Map<string, number>();
  const drilldown = [];
  const flow = {
    operating: { inflowsCents: 0, outflowsCents: 0 },
    investing: { inflowsCents: 0, outflowsCents: 0 },
    financing: { inflowsCents: 0, outflowsCents: 0 },
  };
  const accountMap = new Map(accounts.map((account) => [account.code, account]));
  let cashBeginning = 0;
  let cashEnding = 0;

  for (const entry of entries) {
    // Opening balances establish carrying values and are never reported as period revenue or cash flow.
    const date = dateKey(entry.postingDate);
    const withinPeriod = (!query.from || date >= query.from) && entry.type !== "opening";
    if (query.basis === "cash" && cashExcluded.has(entry.source)) continue;
    const reportLines = entry.lines.map((line) => {
      let accountCode = line.accountCode;
      if (query.basis === "cash" && entry.source === "receipt" && accountCode === codes.receivables) accountCode = codes.revenue;
      if (query.basis === "cash" && entry.source === "bill-payment" && accountCode === codes.payables) accountCode = codes.expense;
      const cents = line.debitCents - line.creditCents;
      totals.set(accountCode, (totals.get(accountCode) ?? 0) + cents);
      if (withinPeriod) periodTotals.set(accountCode, (periodTotals.get(accountCode) ?? 0) + cents);
      return { accountCode, debitCents: line.debitCents, creditCents: line.creditCents };
    });
    const cashMovement = entry.lines.filter((line) => line.accountCode === codes.cash)
      .reduce((sum, line) => sum + line.debitCents - line.creditCents, 0);
    cashEnding += cashMovement;
    if (!withinPeriod) cashBeginning += cashMovement;
    if (withinPeriod && cashMovement) {
      // Allocate cash movements by the corresponding noncash lines where their signs
      // account for the movement. Mixed compound entries fall back to operating.
      const opposite = entry.lines.filter((line) => line.accountCode !== codes.cash &&
        Math.sign(line.creditCents - line.debitCents) === Math.sign(cashMovement));
      const allocation = opposite.reduce((sum, line) => sum + line.creditCents - line.debitCents, 0);
      const shares = allocation === cashMovement ? opposite : [{ accountCode: "", creditCents: cashMovement, debitCents: 0 }];
      for (const line of shares) {
        const account = accountMap.get(line.accountCode);
        const label = account?.cashFlowClass ?? (account?.type === "equity" ? "financing" : "operating");
        const section = label === "investing" || label === "financing" ? label : "operating";
        const cents = line.creditCents - line.debitCents;
        if (cents > 0) flow[section].inflowsCents += cents;
        else flow[section].outflowsCents -= cents;
      }
    }
    drilldown.push({ id: entry.id, number: entry.number, date, description: entry.description, withinPeriod, lines: reportLines });
  }

  const rows = accounts.map((account) => ({
    code: account.code, name: account.name, type: account.type,
    balanceCents: (totals.get(account.code) ?? 0) * membershipSign(account.type),
    periodCents: (periodTotals.get(account.code) ?? 0) * membershipSign(account.type),
  }));
  const sum = (type: string, field: "balanceCents" | "periodCents") =>
    rows.filter((row) => row.type === type).reduce((value, row) => value + row[field], 0);
  const contra = rows.filter((row) => row.code === codes.refunds || row.code === codes.discounts)
    .reduce((value, row) => value - row.periodCents, 0);
  const netRevenueCents = sum("revenue", "periodCents");
  const grossRevenueCents = netRevenueCents + contra;
  const cogsCents = sum("cogs", "periodCents");
  const expensesCents = sum("expense", "periodCents");
  const grossProfitCents = netRevenueCents - cogsCents;
  const netIncomeCents = grossProfitCents - expensesCents;
  const balances = documents.map((document) => ({
    kind: document.kind, amountCents: document.amountCents - document.payments.reduce((sum, row) => sum + row.amountCents, 0),
  }));
  const subledger = (kind: string) => balances.filter((row) => row.kind === kind).reduce((sum, row) => sum + row.amountCents, 0);
  const retainedEarningsCents = sum("revenue", "balanceCents") - sum("expense", "balanceCents") - sum("cogs", "balanceCents");
  return {
    query, rows, drilldown, grossRevenueCents, netRevenueCents, adjustmentsCents: contra, cogsCents, expensesCents,
    grossProfitCents, operatingProfitCents: netIncomeCents, netIncomeCents,
    grossMarginBasisPoints: ratio(grossProfitCents, netRevenueCents),
    netMarginBasisPoints: ratio(netIncomeCents, netRevenueCents),
    receivablesCents: subledger("invoice"), payablesCents: subledger("bill"), ledgerCashCents: cashEnding,
    reconciledCashCents: statement?.endingCents ?? null, reconciledAsOf: statement ? dateKey(statement.endingDate) : null,
    balanceSheet: {
      assetsCents: sum("asset", "balanceCents"), liabilitiesCents: sum("liability", "balanceCents"),
      equityCents: sum("equity", "balanceCents") + retainedEarningsCents, retainedEarningsCents,
    },
    cashFlow: { ...flow, beginningCents: cashBeginning, endingCents: cashEnding, changeCents: cashEnding - cashBeginning },
  };
}
