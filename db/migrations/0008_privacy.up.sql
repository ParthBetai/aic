-- 1. What AIC answered. The person reads it in My data.
ALTER TABLE data_requests ADD COLUMN answer text NOT NULL DEFAULT '';

-- 2. What stays of a cohort once its records are deleted: numbers only.
ALTER TABLE cohorts ADD COLUMN kept_counts jsonb;

-- 3. The very first admin is invited by nobody. See db/scripts/first-admin.ts.
ALTER TABLE invitations ALTER COLUMN invited_by DROP NOT NULL;

-- The page names an unknown browser in the reader's language.
ALTER TABLE auth_sessions ALTER COLUMN user_agent_summary SET DEFAULT '';
UPDATE auth_sessions SET user_agent_summary = '' WHERE user_agent_summary = 'Browser session';

-- 4. Closing is final, and AIC always keeps one admin.
CREATE FUNCTION enforce_account_rules() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF OLD.status = 'closed' AND (NEW.status <> 'closed' OR NEW.role <> OLD.role) THEN
    RAISE EXCEPTION 'account_closed: a closed account stays closed' USING ERRCODE = '23514';
  END IF;
  IF OLD.role = 'admin' AND OLD.status = 'active' AND (NEW.role <> 'admin' OR NEW.status <> 'active') THEN
    -- Locks the other admins, so two of them cannot remove each other at the same moment.
    PERFORM 1 FROM public.profiles WHERE role = 'admin' AND status = 'active' AND id <> OLD.id ORDER BY id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'last_admin: there must be one active admin' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF NEW.status = 'closed' AND OLD.status <> 'closed' THEN
    NEW.closed_at := now();
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_profiles_account_rules BEFORE UPDATE OF role, status ON profiles
  FOR EACH ROW EXECUTE FUNCTION enforce_account_rules();

-- 5. A closed account is hidden from everyone but admins at once. Pages say "a former member" instead of the name.
ALTER POLICY profiles_select ON profiles USING (
  is_admin()
  OR id = app_uid()
  OR (status <> 'closed' AND (
    (is_pm() AND (pm_manages_person(id) OR role = 'mentor'))
    OR (is_mentor() AND mentor_shares_startup_with_person(id))
    OR (is_founder() AND founder_shares_startup_with_person(id))
  ))
);

CREATE OR REPLACE FUNCTION has_phone_consent(p_person_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT COALESCE(
    (
      SELECT c.choice = 'granted' AND p.status <> 'closed'
      FROM public.consents c JOIN public.profiles p ON p.id = c.person_id
      WHERE c.person_id = p_person_id
        AND c.purpose = 'phone_reminders'
      ORDER BY c.recorded_at DESC, c.created_at DESC
      LIMIT 1
    ),
    false
  );
$$;

-- 6. How long each kind of record is kept. Proposals from the brief until AIC's adviser confirms them.
INSERT INTO retention_rules (record_type, keep_for, keep_days, then_do) VALUES
  ('cohort_records', '3 years after the cohort ends', 1095, 'Delete, keeping anonymous counts'),
  ('unactivated_accounts', '90 days', 90, 'Delete'),
  ('closed_accounts', '1 year after closing', 365, 'Delete name, email and phone'),
  ('consent_records', '3 years after the account closes', 1095, 'Delete'),
  ('audit_log', '1 year', 365, 'Delete')
ON CONFLICT (record_type) DO NOTHING;

-- Everyone may know how long their data is kept. Only admins read or change the table itself.
CREATE FUNCTION retention_periods() RETURNS TABLE (record_type text, keep_days integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT record_type, keep_days FROM public.retention_rules;
$$;
REVOKE ALL ON FUNCTION retention_periods(), enforce_account_rules() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION retention_periods() TO aic_app;

-- 7. Changes to these are records too.
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['contact_emails', 'contact_phones', 'retention_rules', 'notices'] LOOP
    EXECUTE format(
      'CREATE TRIGGER trg_%s_audit AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION audit_record_change()',
      tbl, tbl
    );
  END LOOP;
END
$$;
