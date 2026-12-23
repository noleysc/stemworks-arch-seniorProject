-- Install in the same Supabase database that owns auth.users.
BEGIN;
SELECT pg_advisory_xact_lock(62410025);

CREATE SCHEMA IF NOT EXISTS stemworks_accounts;
REVOKE ALL ON SCHEMA stemworks_accounts FROM PUBLIC, anon, authenticated;

-- Portal data is served only through the server's authenticated Prisma queries.
-- Standalone account fixtures may not have the main app schema installed.
DO $$
DECLARE
  relation_name text;
BEGIN
  FOREACH relation_name IN ARRAY ARRAY['CustomerProfile', 'Order', 'EventRegistration'] LOOP
    IF to_regclass(format('public.%I', relation_name)) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', relation_name);
    END IF;
  END LOOP;
END;
$$;

CREATE TABLE IF NOT EXISTS stemworks_accounts.members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_id uuid UNIQUE,
  email text NOT NULL CHECK (email = lower(btrim(email))),
  role text NOT NULL CHECK (role IN ('app_owner', 'owner', 'manager', 'employee', 'vendor', 'customer')),
  venture text NOT NULL CHECK (venture IN ('luminary', 'diaz_ventures', 'pampered_soul')),
  status text NOT NULL CHECK (status IN ('provisioning', 'pending', 'active', 'revoked')),
  invited_by uuid REFERENCES stemworks_accounts.members(id),
  temporary_secret text,
  manage_people boolean NOT NULL DEFAULT false CHECK (NOT manage_people OR role = 'manager'),
  can_remove_app_owners boolean NOT NULL DEFAULT false CHECK (NOT can_remove_app_owners OR role = 'app_owner'),
  auth_removed_at timestamptz,
  session_version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((temporary_secret IS NOT NULL) = (status IN ('provisioning', 'pending')))
);

ALTER TABLE stemworks_accounts.members
  ADD COLUMN IF NOT EXISTS session_version bigint NOT NULL DEFAULT 1;

CREATE UNIQUE INDEX IF NOT EXISTS members_current_email ON stemworks_accounts.members(email) WHERE status <> 'revoked';
CREATE INDEX IF NOT EXISTS members_email_history ON stemworks_accounts.members(email, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS members_protected_owner ON stemworks_accounts.members(can_remove_app_owners) WHERE can_remove_app_owners;

-- Bind platform offboarding to the verified project owner's existing Auth ID.
-- Never replace that ID based on an email match on a later deployment.
INSERT INTO stemworks_accounts.members (auth_id, email, role, venture, status, can_remove_app_owners)
SELECT u.id, lower(btrim(u.email)), 'app_owner', 'diaz_ventures', 'active', true
FROM auth.users u
WHERE lower(btrim(u.email)) = 'jadeflowers@jadeflowers.com'
  AND u.email_confirmed_at IS NOT NULL AND NOT u.is_sso_user AND u.deleted_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM stemworks_accounts.members m WHERE m.can_remove_app_owners)
ORDER BY u.created_at
LIMIT 1
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS stemworks_accounts.activity (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid NOT NULL REFERENCES stemworks_accounts.members(id),
  target_id uuid NOT NULL REFERENCES stemworks_accounts.members(id),
  action text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS stemworks_accounts.vendor_profiles (
  member_id uuid PRIMARY KEY REFERENCES stemworks_accounts.members(id),
  venture text NOT NULL,
  business_key text NOT NULL,
  name text NOT NULL,
  services text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (venture, business_key)
);

-- Auth writes app metadata inside the same transactions as account creation
-- and password updates. Only the Auth admin API can set these markers.
CREATE OR REPLACE FUNCTION stemworks_accounts.sync_auth_account() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.raw_app_meta_data ? 'stemworks_invite_id' THEN
    UPDATE stemworks_accounts.members
       SET auth_id = NEW.id, status = 'pending'
     WHERE id::text = NEW.raw_app_meta_data ->> 'stemworks_invite_id'
       AND email = lower(btrim(NEW.email)) AND status = 'provisioning';
  END IF;
  IF NEW.raw_app_meta_data ? 'stemworks_setup_completed' THEN
    UPDATE stemworks_accounts.members
       SET status = 'active', temporary_secret = NULL
     WHERE auth_id = NEW.id AND status = 'pending'
       AND id::text = NEW.raw_app_meta_data ->> 'stemworks_setup_completed';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION stemworks_accounts.sync_auth_account() FROM PUBLIC;

DROP TRIGGER IF EXISTS stemworks_sync_account ON auth.users;
CREATE TRIGGER stemworks_sync_account
  AFTER INSERT OR UPDATE OF raw_app_meta_data ON auth.users
  FOR EACH ROW EXECUTE FUNCTION stemworks_accounts.sync_auth_account();

-- A password change must revoke every independently signed Stemworks desk
-- session, including sessions on other devices. This runs in the same Auth
-- transaction as the password update, so the version cannot be skipped by an
-- application failure after Auth accepts the new password.
CREATE OR REPLACE FUNCTION stemworks_accounts.bump_password_session_version() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF OLD.encrypted_password IS DISTINCT FROM NEW.encrypted_password THEN
    UPDATE stemworks_accounts.members
       SET session_version = session_version + 1
     WHERE auth_id = NEW.id AND status = 'active';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION stemworks_accounts.bump_password_session_version() FROM PUBLIC;

DROP TRIGGER IF EXISTS stemworks_bump_password_session_version ON auth.users;
CREATE TRIGGER stemworks_bump_password_session_version
  AFTER UPDATE OF encrypted_password ON auth.users
  FOR EACH ROW EXECUTE FUNCTION stemworks_accounts.bump_password_session_version();

-- Edge middleware only needs the status and identity, never invitation secrets.
DROP FUNCTION IF EXISTS public.stemworks_account_access(text, uuid);
CREATE OR REPLACE FUNCTION public.stemworks_account_access(account_email text, account_id uuid DEFAULT NULL)
RETURNS TABLE(auth_id uuid, status text, session_version bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT m.auth_id, m.status, m.session_version FROM stemworks_accounts.members m
  WHERE m.email = account_email OR m.auth_id = account_id
  ORDER BY (m.auth_id = account_id) DESC NULLS LAST, (m.status <> 'revoked') DESC, m.created_at DESC LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.stemworks_account_access(text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.stemworks_account_access(text, uuid) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
