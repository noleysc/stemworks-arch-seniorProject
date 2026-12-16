BEGIN;

REVOKE ALL ON SCHEMA stemworks_pricing_finance FROM PUBLIC;

CREATE TABLE "DemoPricingCatalog" (
    "version" INTEGER NOT NULL,
    "rules" JSONB NOT NULL,
    "actor" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "restoredFromVersion" INTEGER,
    CONSTRAINT "DemoPricingCatalog_pkey" PRIMARY KEY ("version")
);

CREATE TABLE "DemoCommercialAccount" (
    "key" TEXT NOT NULL,
    "clock" TIMESTAMP(3),
    CONSTRAINT "DemoCommercialAccount_pkey" PRIMARY KEY ("key")
);

CREATE TABLE "DemoSubscription" (
    "accountKey" TEXT NOT NULL,
    "catalogVersion" INTEGER NOT NULL,
    "interval" TEXT NOT NULL,
    "effective" JSONB NOT NULL,
    "pending" JSONB,
    "pendingInterval" TEXT,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    CONSTRAINT "DemoSubscription_pkey" PRIMARY KEY ("accountKey")
);

CREATE TABLE "DemoSubscriptionChange" (
    "id" TEXT NOT NULL,
    "accountKey" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "details" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DemoSubscriptionChange_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "DemoNegotiatedQuote" (
    "id" TEXT NOT NULL,
    "accountName" TEXT NOT NULL,
    "notes" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "interval" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DemoNegotiatedQuote_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "DemoFinanceGrant" (
    "accountKey" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    CONSTRAINT "DemoFinanceGrant_pkey" PRIMARY KEY ("accountKey","email")
);

CREATE TABLE "DemoLegalEntity" (
    "id" TEXT NOT NULL,
    "accountKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "baseCurrency" TEXT NOT NULL DEFAULT 'USD',
    "timeZone" TEXT NOT NULL DEFAULT 'UTC',
    "fiscalMonth" INTEGER NOT NULL DEFAULT 1,
    "fiscalDay" INTEGER NOT NULL DEFAULT 1,
    "openingDate" DATE,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DemoLegalEntity_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "DemoLedgerAccount" (
    "entityId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "parentCode" TEXT,
    "description" TEXT,
    "taxClass" TEXT,
    "cashFlowClass" TEXT,
    CONSTRAINT "DemoLedgerAccount_pkey" PRIMARY KEY ("entityId","code")
);

CREATE TABLE "DemoJournalEntry" (
    "id" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "source" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "transactionDate" DATE NOT NULL,
    "postingDate" DATE NOT NULL,
    "description" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "approvedBy" TEXT,
    "reversalOfId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DemoJournalEntry_pkey" PRIMARY KEY ("entityId","id")
);

CREATE TABLE "DemoJournalLine" (
    "id" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "accountCode" TEXT NOT NULL,
    "debitCents" INTEGER NOT NULL,
    "creditCents" INTEGER NOT NULL,
    "description" TEXT,
    "ventureRef" TEXT,
    CONSTRAINT "DemoJournalLine_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "DemoInvoice" (
    "id" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "party" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "issueDate" DATE NOT NULL,
    "dueDate" DATE NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "opening" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "DemoInvoice_pkey" PRIMARY KEY ("entityId","id")
);

CREATE TABLE "DemoInvoiceLine" (
    "id" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    CONSTRAINT "DemoInvoiceLine_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "DemoAccountingPayment" (
    "id" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "invoiceId" TEXT,
    "originalId" TEXT,
    CONSTRAINT "DemoAccountingPayment_pkey" PRIMARY KEY ("entityId","id")
);

CREATE TABLE "DemoFinancialEvent" (
    "entityId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" TEXT NOT NULL,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DemoFinancialEvent_pkey" PRIMARY KEY ("entityId","eventId")
);

CREATE TABLE "DemoAccountingPeriod" (
    "entityId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    CONSTRAINT "DemoAccountingPeriod_pkey" PRIMARY KEY ("entityId","month")
);

CREATE TABLE "DemoBankAccount" (
    "entityId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    CONSTRAINT "DemoBankAccount_pkey" PRIMARY KEY ("entityId","key")
);

CREATE TABLE "DemoBankItem" (
    "id" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "accountKey" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "paymentRef" TEXT,
    "description" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'posted',
    "matchedPaymentId" TEXT,
    "matchedBy" TEXT,
    "matchedAt" TIMESTAMP(3),
    CONSTRAINT "DemoBankItem_pkey" PRIMARY KEY ("entityId","id")
);

CREATE TABLE "DemoBankStatement" (
    "entityId" TEXT NOT NULL,
    "accountKey" TEXT NOT NULL,
    "endingDate" DATE NOT NULL,
    "endingCents" INTEGER NOT NULL,
    "adjustedLedgerCents" INTEGER NOT NULL,
    "actor" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DemoBankStatement_pkey" PRIMARY KEY ("entityId","accountKey","endingDate")
);

CREATE TABLE "DemoFinancialAudit" (
    "id" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "target" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DemoFinancialAudit_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "DemoSubscriptionChange_accountKey_createdAt_idx" ON "DemoSubscriptionChange"("accountKey", "createdAt");
CREATE UNIQUE INDEX "DemoLegalEntity_accountKey_key" ON "DemoLegalEntity"("accountKey");
CREATE INDEX "DemoJournalEntry_entityId_postingDate_idx" ON "DemoJournalEntry"("entityId", "postingDate");
CREATE UNIQUE INDEX "DemoJournalEntry_entityId_number_key" ON "DemoJournalEntry"("entityId", "number");
CREATE UNIQUE INDEX "DemoJournalEntry_entityId_source_sourceId_key" ON "DemoJournalEntry"("entityId", "source", "sourceId");
CREATE INDEX "DemoJournalLine_entityId_entryId_idx" ON "DemoJournalLine"("entityId", "entryId");
CREATE UNIQUE INDEX "DemoInvoice_entityId_kind_reference_key" ON "DemoInvoice"("entityId", "kind", "reference");
CREATE INDEX "DemoInvoiceLine_entityId_invoiceId_idx" ON "DemoInvoiceLine"("entityId", "invoiceId");
CREATE UNIQUE INDEX "DemoAccountingPayment_entityId_reference_key" ON "DemoAccountingPayment"("entityId", "reference");
CREATE UNIQUE INDEX "DemoBankItem_entityId_reference_key" ON "DemoBankItem"("entityId", "reference");
CREATE UNIQUE INDEX "DemoBankItem_entityId_matchedPaymentId_key" ON "DemoBankItem"("entityId", "matchedPaymentId");
CREATE INDEX "DemoFinancialAudit_entityId_createdAt_idx" ON "DemoFinancialAudit"("entityId", "createdAt");

ALTER TABLE "DemoSubscription" ADD CONSTRAINT "DemoSubscription_accountKey_fkey" FOREIGN KEY ("accountKey") REFERENCES "DemoCommercialAccount"("key") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DemoSubscriptionChange" ADD CONSTRAINT "DemoSubscriptionChange_accountKey_fkey" FOREIGN KEY ("accountKey") REFERENCES "DemoCommercialAccount"("key") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DemoFinanceGrant" ADD CONSTRAINT "DemoFinanceGrant_accountKey_fkey" FOREIGN KEY ("accountKey") REFERENCES "DemoCommercialAccount"("key") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DemoLegalEntity" ADD CONSTRAINT "DemoLegalEntity_accountKey_fkey" FOREIGN KEY ("accountKey") REFERENCES "DemoCommercialAccount"("key") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DemoLedgerAccount" ADD CONSTRAINT "DemoLedgerAccount_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "DemoLegalEntity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DemoLedgerAccount" ADD CONSTRAINT "DemoLedgerAccount_entityId_parentCode_fkey" FOREIGN KEY ("entityId", "parentCode") REFERENCES "DemoLedgerAccount"("entityId", "code") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DemoJournalEntry" ADD CONSTRAINT "DemoJournalEntry_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "DemoLegalEntity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DemoJournalEntry" ADD CONSTRAINT "DemoJournalEntry_entityId_reversalOfId_fkey" FOREIGN KEY ("entityId", "reversalOfId") REFERENCES "DemoJournalEntry"("entityId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DemoJournalLine" ADD CONSTRAINT "DemoJournalLine_entityId_entryId_fkey" FOREIGN KEY ("entityId", "entryId") REFERENCES "DemoJournalEntry"("entityId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DemoJournalLine" ADD CONSTRAINT "DemoJournalLine_entityId_accountCode_fkey" FOREIGN KEY ("entityId", "accountCode") REFERENCES "DemoLedgerAccount"("entityId", "code") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DemoInvoice" ADD CONSTRAINT "DemoInvoice_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "DemoLegalEntity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DemoInvoiceLine" ADD CONSTRAINT "DemoInvoiceLine_entityId_invoiceId_fkey" FOREIGN KEY ("entityId", "invoiceId") REFERENCES "DemoInvoice"("entityId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DemoAccountingPayment" ADD CONSTRAINT "DemoAccountingPayment_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "DemoLegalEntity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DemoAccountingPayment" ADD CONSTRAINT "DemoAccountingPayment_entityId_invoiceId_fkey" FOREIGN KEY ("entityId", "invoiceId") REFERENCES "DemoInvoice"("entityId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DemoAccountingPayment" ADD CONSTRAINT "DemoAccountingPayment_entityId_originalId_fkey" FOREIGN KEY ("entityId", "originalId") REFERENCES "DemoAccountingPayment"("entityId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DemoFinancialEvent" ADD CONSTRAINT "DemoFinancialEvent_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "DemoLegalEntity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DemoAccountingPeriod" ADD CONSTRAINT "DemoAccountingPeriod_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "DemoLegalEntity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DemoBankAccount" ADD CONSTRAINT "DemoBankAccount_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "DemoLegalEntity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DemoBankItem" ADD CONSTRAINT "DemoBankItem_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "DemoLegalEntity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DemoBankItem" ADD CONSTRAINT "DemoBankItem_entityId_accountKey_fkey" FOREIGN KEY ("entityId", "accountKey") REFERENCES "DemoBankAccount"("entityId", "key") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DemoBankItem" ADD CONSTRAINT "DemoBankItem_entityId_matchedPaymentId_fkey" FOREIGN KEY ("entityId", "matchedPaymentId") REFERENCES "DemoAccountingPayment"("entityId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DemoBankStatement" ADD CONSTRAINT "DemoBankStatement_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "DemoLegalEntity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DemoBankStatement" ADD CONSTRAINT "DemoBankStatement_entityId_accountKey_fkey" FOREIGN KEY ("entityId", "accountKey") REFERENCES "DemoBankAccount"("entityId", "key") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DemoFinancialAudit" ADD CONSTRAINT "DemoFinancialAudit_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "DemoLegalEntity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

COMMIT;
