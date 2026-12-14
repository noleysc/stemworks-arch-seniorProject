/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { z } from "zod";
import { demoLoginAllowed } from "@/lib/auth/staff-memberships";
import { financeBook, requireFinanceWrite } from "@/lib/demo/finance-access";
import {
  accountInput, bankInput, dateInput, eventInput, financeRoles, journalInput, openingInput, periodInput, ref,
  reportsInput, signedCents,
} from "@/lib/demo/finance-input";
import { processFinancialEvent, reviewEvent } from "@/lib/demo/financial-events";
import { financialReport } from "@/lib/demo/financial-reports";
import { auditFinance, changePeriod, createLedgerAccount, createManualEntry, enterOpening, reverseEntry, transitionEntry } from "@/lib/demo/ledger";
import { bankOverview, importBankItem, matchBankItem, reconcileStatement } from "@/lib/demo/reconciliation";
import { customerActor, demoEndpoint, DemoError, demoTransaction, requireAccountOwner } from "@/lib/demo/server";

type Context = { params: { resource: string[] } };

export function GET(request: Request, { params }: Context) {
  return demoEndpoint(request, (session) => demoTransaction(async (tx) => {
    const path = params.resource.join("/");
    if (path === "permissions") {
      requireAccountOwner(session);
      const accountKey = session.activeVenture;
      return {
        actor: customerActor(session), demoPersonas: !session.staffEmail && demoLoginAllowed(),
        grants: await tx.demoFinanceGrant.findMany({ where: { accountKey }, orderBy: { email: "asc" } }),
      };
    }
    const book = await financeBook(tx, session);
    const entityId = book.entity.id;
    if (path === "overview" || path.startsWith("reports/")) {
      const query = reportsInput.parse(Object.fromEntries(new URL(request.url).searchParams));
      const report = await financialReport(book, query);
      switch (path) {
        case "reports/profit-loss": return report;
        case "reports/balance-sheet": return { basis: query.basis, ...report.balanceSheet, rows: report.rows, drilldown: report.drilldown };
        case "reports/cash-flow": return { ...report.cashFlow, drilldown: report.drilldown };
        case "overview": return {
          entity: book.entity, historical: book.historical, role: book.role, report,
          pendingEvents: await tx.demoFinancialEvent.count({ where: { entityId, status: "pending_approval" } }),
        };
        default: throw new DemoError("Report not found.", 404);
      }
    }
    if (path === "accounts") return { accounts: await tx.demoLedgerAccount.findMany({ where: { entityId }, orderBy: { code: "asc" } }) };
    if (path === "journal-entries") {
      return { entries: await tx.demoJournalEntry.findMany({
        where: { entityId, ...(book.role === "viewer" || book.historical ? { status: "posted" } : {}) },
        include: { lines: true, reversal: { select: { id: true } } }, orderBy: { number: "desc" },
      }) };
    }
    if (path === "events") {
      if (book.role !== "admin" || book.historical) throw new DemoError("Finance administration access required.", 403);
      return { events: await tx.demoFinancialEvent.findMany({ where: { entityId, status: { in: ["failed", "pending_approval"] } }, orderBy: { createdAt: "desc" } }) };
    }
    if (path === "documents") {
      const documents = await tx.demoInvoice.findMany({ where: { entityId }, include: { lines: true, payments: true }, orderBy: { issueDate: "desc" } });
      const payments = await tx.demoAccountingPayment.findMany({ where: { entityId }, orderBy: { date: "desc" } });
      return { documents: documents.map((row) => ({
        ...row, outstandingCents: row.amountCents - row.payments.filter((item) => item.kind !== "refund").reduce((sum, item) => sum + item.amountCents, 0),
      })), payments };
    }
    if (path === "periods") {
      return { periods: await tx.demoAccountingPeriod.findMany({ where: { entityId }, orderBy: { month: "desc" } }) };
    }
    if (path === "reconciliation") return bankOverview(book);
    if (path === "audit") return { audit: await tx.demoFinancialAudit.findMany({ where: { entityId }, orderBy: { createdAt: "desc" }, take: 100 }) };
    throw new DemoError("Financial resource not found.", 404);
  }));
}

export function POST(request: Request, { params }: Context) {
  return demoEndpoint(request, async (session) => {
    const path = params.resource.join("/");
    const body = await request.json();
    if (path === "events") return processFinancialEvent(session, eventInput.parse(body));
    if (path === "events/review") {
      const input = z.object({ eventId: ref, reject: z.boolean().default(false) }).parse(body);
      return reviewEvent(session, input.eventId, input.reject);
    }
    return demoTransaction(async (tx) => {
      if (path === "permissions") {
        requireAccountOwner(session);
        const input = z.object({
          email: z.string().trim().toLowerCase().refine((identity) => z.email().safeParse(identity).success ||
            (!session.staffEmail && demoLoginAllowed() && ["demo:owner", "demo:employee"].includes(identity)), "Enter a staff email or an available demo persona."),
          role: z.enum([...financeRoles, "none"]),
        }).parse(body);
        const accountKey = session.activeVenture;
        await tx.demoCommercialAccount.upsert({ where: { key: accountKey }, create: { key: accountKey }, update: {} });
        if (input.role === "none") await tx.demoFinanceGrant.deleteMany({ where: { accountKey, email: input.email } });
        else await tx.demoFinanceGrant.upsert({
          where: { accountKey_email: { accountKey, email: input.email } },
          create: { accountKey, ...input }, update: { role: input.role },
        });
        const entity = await tx.demoLegalEntity.findUnique({ where: { accountKey } });
        if (entity) await tx.demoFinancialAudit.create({ data: {
          entityId: entity.id, actor: customerActor(session), action: `permission.${input.role}`, target: input.email,
        } });
        return { success: true };
      }
      const book = await financeBook(tx, session);
      if (path === "accounts") return createLedgerAccount(book, accountInput.parse(body));
      if (path === "opening") return enterOpening(book, openingInput.parse(body));
      if (path === "journal-entries") return createManualEntry(book, journalInput.parse(body));
      if (path === "periods") return changePeriod(book, periodInput.parse(body));
      if (path === "reconciliation/import") return importBankItem(book, bankInput.parse(body));
      if (path === "reconciliation/match") {
        const input = z.object({ itemId: z.uuid(), paymentId: z.uuid() }).parse(body);
        return matchBankItem(book, input.itemId, input.paymentId);
      }
      if (path === "reconciliation/statement") {
        const input = z.object({ date: dateInput, endingCents: signedCents, confirm: z.boolean().default(false) }).parse(body);
        return reconcileStatement(book, input);
      }
      const [resource, id, action] = params.resource;
      if (resource === "journal-entries" && params.resource.length === 3) {
        const entryId = z.uuid().parse(id);
        if (action === "post" || action === "submit" || action === "reject") return transitionEntry(book, entryId, action);
        if (action === "reverse") return reverseEntry(book, entryId, z.object({ date: dateInput }).parse(body).date);
      }
      if (path === "settings") {
        requireFinanceWrite(book, true);
        const input = z.object({
          name: z.string().trim().min(1).max(120), fiscalMonth: z.number().int().min(1).max(12),
          fiscalDay: z.number().int().min(1).max(31), timeZone: z.string().refine((value) => {
            try { new Intl.DateTimeFormat("en-US", { timeZone: value }); return true; } catch { return false; }
          }, "Choose a valid IANA time zone."),
        }).refine((value) => value.fiscalDay <= new Date(Date.UTC(2001, value.fiscalMonth, 0)).getUTCDate(), "Invalid fiscal start date.").parse(body);
        await auditFinance(book, "settings.updated", book.entity.id);
        return tx.demoLegalEntity.update({ where: { id: book.entity.id }, data: input });
      }
      throw new DemoError("Financial resource not found.", 404);
    });
  });
}
