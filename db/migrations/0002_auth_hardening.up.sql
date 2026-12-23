-- 0002_auth_hardening: dedicated least-privilege aic_auth role, TOTP replay step tracking,
-- content-free audit triggers, strict TO aic_app policy scoping on shared auth tables,
-- and admin write grants on notices.

-- 1. Restricted auth role (separate from aic_app and never owner/superuser/bypassrls).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'aic_auth') THEN
    CREATE ROLE aic_auth LOGIN PASSWORD 'local_dev_auth_change_me'
      NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END
$$;

-- 2. Track last accepted TOTP 30-second step to prevent code replay.
ALTER TABLE auth_mfa
  ADD COLUMN IF NOT EXISTS last_used_totp_step bigint;

-- 3. Grant admins write access to notices (RLS already enforces is_admin()).
GRANT INSERT, UPDATE, DELETE ON notices TO aic_app;

-- 4. Block aic_auth as well as aic_app from mutating or deleting audit_log.
CREATE OR REPLACE FUNCTION protect_audit_log() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF current_user IN ('aic_app', 'aic_auth') THEN
    RAISE EXCEPTION 'Audit log cannot be altered or deleted' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

-- 5. Automatic content-free audit logging for role changes and key domain record changes.
-- Stores ONLY actor_id, action, record_type, record_id, occurred_at (never old/new field values).
CREATE OR REPLACE FUNCTION audit_record_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_action text;
  v_record_id uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_action := 'record_created';
    v_record_id := NEW.id;
  ELSIF TG_OP = 'UPDATE' THEN
    v_record_id := NEW.id;
    IF TG_TABLE_NAME = 'profiles' THEN
      IF NEW.role IS DISTINCT FROM OLD.role THEN
        v_action := 'role_changed';
      ELSIF NEW.status = 'closed' AND OLD.status <> 'closed' THEN
        v_action := 'account_closed';
      ELSE
        v_action := 'record_updated';
      END IF;
    ELSE
      v_action := 'record_updated';
    END IF;
  ELSE
    v_action := 'record_deleted';
    v_record_id := OLD.id;
  END IF;

  INSERT INTO public.audit_log (actor_id, action, record_type, record_id)
  VALUES (public.app_uid(), v_action, TG_TABLE_NAME, v_record_id);

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'profiles', 'startups', 'startup_finances', 'mentor_assignments',
    'sessions', 'session_notes', 'next_actions', 'specialist_requests',
    'data_requests', 'consents'
  ] LOOP
    EXECUTE format(
      'CREATE TRIGGER trg_%s_audit AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION audit_record_change()',
      tbl, tbl
    );
  END LOOP;
END
$$;

-- 6. Scope existing domain policies on shared auth tables strictly TO aic_app so aic_auth
-- never evaluates is_admin()/app_uid() policies and needs zero EXECUTE grants on RLS helpers.
ALTER POLICY profiles_select ON profiles TO aic_app;
ALTER POLICY profiles_insert ON profiles TO aic_app;
ALTER POLICY profiles_update ON profiles TO aic_app;
ALTER POLICY profiles_delete ON profiles TO aic_app;

ALTER POLICY contact_emails_select ON contact_emails TO aic_app;
ALTER POLICY contact_emails_insert ON contact_emails TO aic_app;
ALTER POLICY contact_emails_update ON contact_emails TO aic_app;
ALTER POLICY contact_emails_delete ON contact_emails TO aic_app;

ALTER POLICY contact_phones_select ON contact_phones TO aic_app;
ALTER POLICY contact_phones_insert ON contact_phones TO aic_app;
ALTER POLICY contact_phones_update ON contact_phones TO aic_app;
ALTER POLICY contact_phones_delete ON contact_phones TO aic_app;

ALTER POLICY consents_select ON consents TO aic_app;
ALTER POLICY consents_insert ON consents TO aic_app;
ALTER POLICY consents_update ON consents TO aic_app;
ALTER POLICY consents_delete ON consents TO aic_app;

ALTER POLICY startup_members_select ON startup_members TO aic_app;
ALTER POLICY startup_members_insert ON startup_members TO aic_app;
ALTER POLICY startup_members_update ON startup_members TO aic_app;
ALTER POLICY startup_members_delete ON startup_members TO aic_app;

ALTER POLICY invitations_select ON invitations TO aic_app;
ALTER POLICY invitations_insert ON invitations TO aic_app;
ALTER POLICY invitations_update ON invitations TO aic_app;
ALTER POLICY invitations_delete ON invitations TO aic_app;

ALTER POLICY audit_log_select ON audit_log TO aic_app;
ALTER POLICY audit_log_insert ON audit_log TO aic_app;
ALTER POLICY audit_log_update ON audit_log TO aic_app;
ALTER POLICY audit_log_delete ON audit_log TO aic_app;

ALTER POLICY auth_sessions_select ON auth_sessions TO aic_app;
ALTER POLICY auth_sessions_insert ON auth_sessions TO aic_app;
ALTER POLICY auth_sessions_update ON auth_sessions TO aic_app;
ALTER POLICY auth_sessions_delete ON auth_sessions TO aic_app;

ALTER POLICY auth_otp_codes_select ON auth_otp_codes TO aic_app;
ALTER POLICY auth_otp_codes_insert ON auth_otp_codes TO aic_app;
ALTER POLICY auth_otp_codes_update ON auth_otp_codes TO aic_app;
ALTER POLICY auth_otp_codes_delete ON auth_otp_codes TO aic_app;

ALTER POLICY auth_mfa_select ON auth_mfa TO aic_app;
ALTER POLICY auth_mfa_insert ON auth_mfa TO aic_app;
ALTER POLICY auth_mfa_update ON auth_mfa TO aic_app;
ALTER POLICY auth_mfa_delete ON auth_mfa TO aic_app;

ALTER POLICY auth_rate_limits_select ON auth_rate_limits TO aic_app;
ALTER POLICY auth_rate_limits_insert ON auth_rate_limits TO aic_app;
ALTER POLICY auth_rate_limits_update ON auth_rate_limits TO aic_app;
ALTER POLICY auth_rate_limits_delete ON auth_rate_limits TO aic_app;

-- 7. Narrow RLS policies explicitly scoped TO aic_auth.
CREATE POLICY aic_auth_otp_select ON auth_otp_codes FOR SELECT TO aic_auth USING (true);
CREATE POLICY aic_auth_otp_insert ON auth_otp_codes FOR INSERT TO aic_auth WITH CHECK (true);
CREATE POLICY aic_auth_otp_update ON auth_otp_codes FOR UPDATE TO aic_auth USING (true) WITH CHECK (true);

CREATE POLICY aic_auth_mfa_select ON auth_mfa FOR SELECT TO aic_auth USING (true);
CREATE POLICY aic_auth_mfa_insert ON auth_mfa FOR INSERT TO aic_auth WITH CHECK (true);
CREATE POLICY aic_auth_mfa_update ON auth_mfa FOR UPDATE TO aic_auth USING (true) WITH CHECK (true);
CREATE POLICY aic_auth_mfa_delete ON auth_mfa FOR DELETE TO aic_auth USING (true);

CREATE POLICY aic_auth_rate_limits_select ON auth_rate_limits FOR SELECT TO aic_auth USING (true);
CREATE POLICY aic_auth_rate_limits_insert ON auth_rate_limits FOR INSERT TO aic_auth WITH CHECK (true);
CREATE POLICY aic_auth_rate_limits_update ON auth_rate_limits FOR UPDATE TO aic_auth USING (true) WITH CHECK (true);

CREATE POLICY aic_auth_sessions_select ON auth_sessions FOR SELECT TO aic_auth USING (true);
CREATE POLICY aic_auth_sessions_insert ON auth_sessions FOR INSERT TO aic_auth WITH CHECK (true);
CREATE POLICY aic_auth_sessions_update ON auth_sessions FOR UPDATE TO aic_auth USING (true) WITH CHECK (true);

CREATE POLICY aic_auth_invitations_select ON invitations FOR SELECT TO aic_auth USING (true);
CREATE POLICY aic_auth_invitations_insert ON invitations FOR INSERT TO aic_auth WITH CHECK (true);
CREATE POLICY aic_auth_invitations_update ON invitations FOR UPDATE TO aic_auth USING (true) WITH CHECK (true);

CREATE POLICY aic_auth_profiles_select ON profiles FOR SELECT TO aic_auth USING (true);
CREATE POLICY aic_auth_profiles_insert ON profiles FOR INSERT TO aic_auth WITH CHECK (status = 'active' AND adult_confirmed_at IS NOT NULL);

CREATE POLICY aic_auth_contact_emails_select ON contact_emails FOR SELECT TO aic_auth USING (true);
CREATE POLICY aic_auth_contact_emails_insert ON contact_emails FOR INSERT TO aic_auth WITH CHECK (true);

CREATE POLICY aic_auth_contact_phones_insert ON contact_phones FOR INSERT TO aic_auth WITH CHECK (true);
CREATE POLICY aic_auth_consents_insert ON consents FOR INSERT TO aic_auth WITH CHECK (true);
CREATE POLICY aic_auth_startup_members_insert ON startup_members FOR INSERT TO aic_auth WITH CHECK (true);
CREATE POLICY aic_auth_audit_log_insert ON audit_log FOR INSERT TO aic_auth WITH CHECK (true);

-- 8. Explicit least-privilege table grants for aic_auth.
GRANT USAGE ON SCHEMA public TO aic_auth;
GRANT SELECT, INSERT, UPDATE ON auth_otp_codes, auth_rate_limits, auth_sessions, invitations TO aic_auth;
GRANT SELECT, INSERT, UPDATE, DELETE ON auth_mfa TO aic_auth;
GRANT SELECT, INSERT ON profiles, contact_emails TO aic_auth;
GRANT INSERT ON contact_phones, consents, startup_members, audit_log TO aic_auth;
GRANT SELECT ON notices TO aic_auth;
