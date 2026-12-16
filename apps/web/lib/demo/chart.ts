/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import type { Prisma } from "@/generated/demo-client";

export const ledgerCodes = {
  cash: "1000", receivables: "1100", inventory: "1200", payables: "2000", salesTax: "2100",
  openingEquity: "3000", revenue: "4000", refunds: "4100", discounts: "4200", cogs: "5000", expense: "6000",
};

export async function seedChart(tx: Prisma.TransactionClient, entityId: string) {
  const defaults = [
    [ledgerCodes.cash, "Operating cash", "asset"], [ledgerCodes.receivables, "Accounts receivable", "asset"],
    [ledgerCodes.inventory, "Inventory", "asset"], [ledgerCodes.payables, "Accounts payable", "liability"],
    [ledgerCodes.salesTax, "Sales tax payable", "liability"], [ledgerCodes.openingEquity, "Opening balance equity", "equity"],
    [ledgerCodes.revenue, "Sales revenue", "revenue"], [ledgerCodes.refunds, "Sales returns", "revenue"],
    [ledgerCodes.discounts, "Sales discounts", "revenue"], [ledgerCodes.cogs, "Cost of goods sold", "cogs"],
    [ledgerCodes.expense, "Operating expense", "expense"],
  ];
  await tx.demoLedgerAccount.createMany({
    data: defaults.map(([code, name, type]) => ({ entityId, code, name, type })), skipDuplicates: true,
  });
  await tx.demoBankAccount.upsert({
    where: { entityId_key: { entityId, key: "operating" } },
    create: { entityId, key: "operating", name: "Simulated operating bank" }, update: {},
  });
}
