-- Enforce posting invariants regardless of whether writes originate in the UI or API.
BEGIN;

CREATE OR REPLACE FUNCTION demo_guard_journal_entry() RETURNS trigger LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE
  line_count integer;
  difference bigint;
  period_status text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'posted' THEN RAISE EXCEPTION 'Create and validate the journal lines before posting'; END IF;
    RETURN NEW;
  END IF;
  IF OLD.status = 'posted' THEN RAISE EXCEPTION 'Posted journal entries are immutable'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  IF NEW.status = 'posted' THEN
    SELECT status INTO period_status FROM "DemoAccountingPeriod"
      WHERE "entityId" = NEW."entityId" AND month = to_char(NEW."postingDate", 'YYYY-MM');
    IF period_status = 'hard-closed' THEN RAISE EXCEPTION 'Accounting period is hard-closed'; END IF;
    IF period_status = 'soft-closed' AND NEW."approvedBy" IS NULL THEN RAISE EXCEPTION 'Approval required'; END IF;
    SELECT count(*), coalesce(sum("debitCents"::bigint - "creditCents"::bigint), 0)
      INTO line_count, difference FROM "DemoJournalLine"
      WHERE "entityId" = NEW."entityId" AND "entryId" = NEW.id;
    IF line_count < 2 OR difference <> 0 THEN RAISE EXCEPTION 'Journal must balance'; END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER demo_guard_journal_entry
BEFORE INSERT OR UPDATE OR DELETE ON "DemoJournalEntry"
FOR EACH ROW EXECUTE FUNCTION demo_guard_journal_entry();

CREATE OR REPLACE FUNCTION demo_guard_journal_line() RETURNS trigger LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
  IF TG_OP <> 'INSERT' AND EXISTS (SELECT 1 FROM "DemoJournalEntry"
    WHERE "entityId" = OLD."entityId" AND id = OLD."entryId" AND status = 'posted') THEN
    RAISE EXCEPTION 'Posted journal lines are immutable';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  IF EXISTS (SELECT 1 FROM "DemoJournalEntry"
    WHERE "entityId" = NEW."entityId" AND id = NEW."entryId" AND status = 'posted') THEN
    RAISE EXCEPTION 'Cannot modify a posted journal';
  END IF;
  IF NEW."debitCents" < 0 OR NEW."creditCents" < 0 OR (NEW."debitCents" > 0) = (NEW."creditCents" > 0) THEN
    RAISE EXCEPTION 'Provide exactly one positive debit or credit';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER demo_guard_journal_line
BEFORE INSERT OR UPDATE OR DELETE ON "DemoJournalLine"
FOR EACH ROW EXECUTE FUNCTION demo_guard_journal_line();

CREATE OR REPLACE FUNCTION demo_guard_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Audit and pricing publication history is append-only';
END;
$$;

CREATE OR REPLACE TRIGGER demo_guard_financial_audit
BEFORE UPDATE OR DELETE ON "DemoFinancialAudit"
FOR EACH ROW EXECUTE FUNCTION demo_guard_history();

CREATE OR REPLACE TRIGGER demo_guard_pricing_catalog
BEFORE UPDATE OR DELETE ON "DemoPricingCatalog"
FOR EACH ROW EXECUTE FUNCTION demo_guard_history();

COMMIT;
