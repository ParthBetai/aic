-- Reverses 0002_auth_hardening.up.sql cleanly.

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM aic_auth;
REVOKE USAGE ON SCHEMA public FROM aic_auth;
REVOKE INSERT, UPDATE, DELETE ON notices FROM aic_app;

DROP POLICY IF EXISTS aic_auth_audit_log_insert ON audit_log;
DROP POLICY IF EXISTS aic_auth_startup_members_insert ON startup_members;
DROP POLICY IF EXISTS aic_auth_consents_insert ON consents;
DROP POLICY IF EXISTS aic_auth_contact_phones_insert ON contact_phones;
DROP POLICY IF EXISTS aic_auth_contact_emails_insert ON contact_emails;
DROP POLICY IF EXISTS aic_auth_contact_emails_select ON contact_emails;
DROP POLICY IF EXISTS aic_auth_profiles_insert ON profiles;
DROP POLICY IF EXISTS aic_auth_profiles_select ON profiles;
DROP POLICY IF EXISTS aic_auth_invitations_update ON invitations;
DROP POLICY IF EXISTS aic_auth_invitations_insert ON invitations;
DROP POLICY IF EXISTS aic_auth_invitations_select ON invitations;
DROP POLICY IF EXISTS aic_auth_sessions_update ON auth_sessions;
DROP POLICY IF EXISTS aic_auth_sessions_insert ON auth_sessions;
DROP POLICY IF EXISTS aic_auth_sessions_select ON auth_sessions;
DROP POLICY IF EXISTS aic_auth_rate_limits_update ON auth_rate_limits;
DROP POLICY IF EXISTS aic_auth_rate_limits_insert ON auth_rate_limits;
DROP POLICY IF EXISTS aic_auth_rate_limits_select ON auth_rate_limits;
DROP POLICY IF EXISTS aic_auth_mfa_delete ON auth_mfa;
DROP POLICY IF EXISTS aic_auth_mfa_update ON auth_mfa;
DROP POLICY IF EXISTS aic_auth_mfa_insert ON auth_mfa;
DROP POLICY IF EXISTS aic_auth_mfa_select ON auth_mfa;
DROP POLICY IF EXISTS aic_auth_otp_update ON auth_otp_codes;
DROP POLICY IF EXISTS aic_auth_otp_insert ON auth_otp_codes;
DROP POLICY IF EXISTS aic_auth_otp_select ON auth_otp_codes;

ALTER POLICY profiles_select ON profiles TO PUBLIC;
ALTER POLICY profiles_insert ON profiles TO PUBLIC;
ALTER POLICY profiles_update ON profiles TO PUBLIC;
ALTER POLICY profiles_delete ON profiles TO PUBLIC;

ALTER POLICY contact_emails_select ON contact_emails TO PUBLIC;
ALTER POLICY contact_emails_insert ON contact_emails TO PUBLIC;
ALTER POLICY contact_emails_update ON contact_emails TO PUBLIC;
ALTER POLICY contact_emails_delete ON contact_emails TO PUBLIC;

ALTER POLICY contact_phones_select ON contact_phones TO PUBLIC;
ALTER POLICY contact_phones_insert ON contact_phones TO PUBLIC;
ALTER POLICY contact_phones_update ON contact_phones TO PUBLIC;
ALTER POLICY contact_phones_delete ON contact_phones TO PUBLIC;

ALTER POLICY consents_select ON consents TO PUBLIC;
ALTER POLICY consents_insert ON consents TO PUBLIC;
ALTER POLICY consents_update ON consents TO PUBLIC;
ALTER POLICY consents_delete ON consents TO PUBLIC;

ALTER POLICY startup_members_select ON startup_members TO PUBLIC;
ALTER POLICY startup_members_insert ON startup_members TO PUBLIC;
ALTER POLICY startup_members_update ON startup_members TO PUBLIC;
ALTER POLICY startup_members_delete ON startup_members TO PUBLIC;

ALTER POLICY invitations_select ON invitations TO PUBLIC;
ALTER POLICY invitations_insert ON invitations TO PUBLIC;
ALTER POLICY invitations_update ON invitations TO PUBLIC;
ALTER POLICY invitations_delete ON invitations TO PUBLIC;

ALTER POLICY audit_log_select ON audit_log TO PUBLIC;
ALTER POLICY audit_log_insert ON audit_log TO PUBLIC;
ALTER POLICY audit_log_update ON audit_log TO PUBLIC;
ALTER POLICY audit_log_delete ON audit_log TO PUBLIC;

ALTER POLICY auth_sessions_select ON auth_sessions TO PUBLIC;
ALTER POLICY auth_sessions_insert ON auth_sessions TO PUBLIC;
ALTER POLICY auth_sessions_update ON auth_sessions TO PUBLIC;
ALTER POLICY auth_sessions_delete ON auth_sessions TO PUBLIC;

ALTER POLICY auth_otp_codes_select ON auth_otp_codes TO PUBLIC;
ALTER POLICY auth_otp_codes_insert ON auth_otp_codes TO PUBLIC;
ALTER POLICY auth_otp_codes_update ON auth_otp_codes TO PUBLIC;
ALTER POLICY auth_otp_codes_delete ON auth_otp_codes TO PUBLIC;

ALTER POLICY auth_mfa_select ON auth_mfa TO PUBLIC;
ALTER POLICY auth_mfa_insert ON auth_mfa TO PUBLIC;
ALTER POLICY auth_mfa_update ON auth_mfa TO PUBLIC;
ALTER POLICY auth_mfa_delete ON auth_mfa TO PUBLIC;

ALTER POLICY auth_rate_limits_select ON auth_rate_limits TO PUBLIC;
ALTER POLICY auth_rate_limits_insert ON auth_rate_limits TO PUBLIC;
ALTER POLICY auth_rate_limits_update ON auth_rate_limits TO PUBLIC;
ALTER POLICY auth_rate_limits_delete ON auth_rate_limits TO PUBLIC;

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'profiles', 'startups', 'startup_finances', 'mentor_assignments',
    'sessions', 'session_notes', 'next_actions', 'specialist_requests',
    'data_requests', 'consents'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%s_audit ON %I', tbl, tbl);
  END LOOP;
END
$$;

DROP FUNCTION IF EXISTS audit_record_change() CASCADE;

CREATE OR REPLACE FUNCTION protect_audit_log() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF current_user = 'aic_app' THEN
    RAISE EXCEPTION 'Audit log cannot be altered or deleted' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

ALTER TABLE auth_mfa DROP COLUMN IF EXISTS last_used_totp_step;

DELETE FROM schema_migrations WHERE version = '0002_auth_hardening';
