DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['contact_emails', 'contact_phones', 'retention_rules', 'notices'] LOOP
    EXECUTE format('DROP TRIGGER trg_%s_audit ON %I', tbl, tbl);
  END LOOP;
END
$$;
DROP FUNCTION retention_periods();
CREATE OR REPLACE FUNCTION has_phone_consent(p_person_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT COALESCE(
    (
      SELECT c.choice = 'granted'
      FROM public.consents c
      WHERE c.person_id = p_person_id
        AND c.purpose = 'phone_reminders'
      ORDER BY c.recorded_at DESC, c.created_at DESC
      LIMIT 1
    ),
    false
  );
$$;
ALTER POLICY profiles_select ON profiles USING (
  is_admin()
  OR id = app_uid()
  OR (is_pm() AND (pm_manages_person(id) OR role = 'mentor'))
  OR (is_mentor() AND mentor_shares_startup_with_person(id))
  OR (is_founder() AND founder_shares_startup_with_person(id))
);
DROP TRIGGER trg_profiles_account_rules ON profiles;
DROP FUNCTION enforce_account_rules();
-- An invitation with no inviter cannot exist in the older version.
DELETE FROM invitations WHERE invited_by IS NULL;
ALTER TABLE invitations ALTER COLUMN invited_by SET NOT NULL;
ALTER TABLE auth_sessions ALTER COLUMN user_agent_summary SET DEFAULT 'Browser session';
ALTER TABLE cohorts DROP COLUMN kept_counts;
ALTER TABLE data_requests DROP COLUMN answer;
DELETE FROM schema_migrations WHERE version = '0008_privacy';
