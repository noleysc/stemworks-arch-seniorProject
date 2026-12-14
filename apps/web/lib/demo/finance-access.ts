/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import type { DemoLegalEntity, Prisma } from "@/generated/demo-client";
import type { DemoSessionState } from "@/lib/auth/session";
import type { financeRoles } from "./finance-input";
import { financialBlock, hasBlock } from "./pricing";
import { customerActor, DemoError } from "./server";
import { currentVentures, getCatalog, utcDay } from "./subscription";

export type FinanceBook = {
  tx: Prisma.TransactionClient;
  entity: DemoLegalEntity;
  actor: string;
  role: typeof financeRoles[number];
  historical: boolean;
};

export async function financeBook(tx: Prisma.TransactionClient, session: DemoSessionState): Promise<FinanceBook> {
  if (!session.signedIn) throw new DemoError("Sign in to continue.", 401);
  if (session.appOwner || (session.role !== "owner" && session.role !== "employee")) {
    throw new DemoError("A customer finance permission is required.", 403);
  }
  const actor = customerActor(session);
  const account = await tx.demoCommercialAccount.findUnique({
    where: { key: session.activeVenture }, include: { finance: true, subscription: true, grants: { where: { email: actor } } },
  });
  const role = account?.grants[0]?.role;
  if (role !== "admin" && role !== "staff" && role !== "viewer") throw new DemoError("A customer finance permission is required.", 403);
  if (!account?.finance) throw new DemoError("Activate Financial Management for this account first.", 403);
  const subscription = account.subscription;
  const active = Boolean(subscription?.status === "active" && utcDay(account.clock ?? undefined) < subscription.periodEnd &&
    hasBlock((await getCatalog(tx, subscription.catalogVersion)).rules, currentVentures(subscription.effective), financialBlock));
  return { tx, entity: account.finance, actor, role, historical: !active };
}

export function requireFinanceWrite(book: FinanceBook, admin = false) {
  if (book.historical) throw new DemoError("Financial Management is in historical read-only mode.", 403);
  if (book.role === "viewer" || (admin && book.role !== "admin")) {
    throw new DemoError(admin ? "A finance administrator must perform that action." : "A finance write permission is required.", 403);
  }
}
