-- AIC Workspace v1 initial schema
-- All timestamps stored in UTC (timestamptz). Display in Asia/Kolkata in application layer.
-- All money stored as whole rupees (bigint). Format in Indian grouping in application layer.
-- Every table enables and forces Row Level Security with explicit policies per action.

-- 1. Restricted application role (cannot bypass RLS, does not own tables).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'aic_app') THEN
    CREATE ROLE aic_app LOGIN PASSWORD 'local_dev_app_change_me'
      NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END
$$;

-- Shared trigger for updated_at maintenance.
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- 2. Schema migrations bookkeeping table (also RLS-protected).
CREATE TABLE schema_migrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version text NOT NULL UNIQUE,
  applied_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Profiles (no email or phone stored here; PII lives in contact_emails / contact_phones).
CREATE TABLE profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL CHECK (length(trim(full_name)) > 0),
  role text NOT NULL CHECK (role IN ('admin', 'portfolio_manager', 'mentor', 'founder')),
  status text NOT NULL DEFAULT 'invited' CHECK (status IN ('invited', 'active', 'closed')),
  language text NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'hi', 'bn')),
  adult_confirmed_at timestamptz,
  accepted_notice_version text,
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT profiles_active_requires_adult CHECK (status <> 'active' OR adult_confirmed_at IS NOT NULL)
);

-- 4. Split PII tables.
CREATE TABLE contact_emails (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  person_id uuid NOT NULL UNIQUE REFERENCES profiles(id) ON DELETE CASCADE,
  email text NOT NULL CHECK (length(trim(email)) > 0),
  email_normalized text NOT NULL UNIQUE CHECK (email_normalized = lower(trim(email_normalized))),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE contact_phones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  person_id uuid NOT NULL UNIQUE REFERENCES profiles(id) ON DELETE CASCADE,
  phone text NOT NULL CHECK (length(trim(phone)) > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 5. Cohorts and startups.
CREATE TABLE cohorts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE CHECK (length(trim(name)) > 0),
  starts_on date NOT NULL,
  ends_on date NOT NULL CHECK (ends_on >= starts_on),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE startups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(trim(name)) > 0),
  cohort_id uuid NOT NULL REFERENCES cohorts(id),
  stage text NOT NULL CHECK (stage IN ('pre-incubation', 'incubation', 'acceleration')),
  vertical text NOT NULL CHECK (vertical IN ('Emerging Tech', 'Social Business', 'Media and Entertainment')),
  synopsis text NOT NULL DEFAULT '',
  product_status text NOT NULL CHECK (product_status IN ('prototype', 'market ready')),
  portfolio_manager_id uuid REFERENCES profiles(id),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'graduated', 'paused', 'closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_startups_pm ON startups(portfolio_manager_id);
CREATE INDEX idx_startups_cohort ON startups(cohort_id);
CREATE INDEX idx_startups_stage_vertical ON startups(stage, vertical);

-- 6. Invitations (token stored hashed only).
CREATE TABLE invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email_normalized text NOT NULL CHECK (email_normalized = lower(trim(email_normalized))),
  token_hash text NOT NULL UNIQUE,
  role text NOT NULL CHECK (role IN ('admin', 'portfolio_manager', 'mentor', 'founder')),
  startup_id uuid REFERENCES startups(id) ON DELETE SET NULL,
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  revoked_at timestamptz,
  invited_by uuid NOT NULL REFERENCES profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_invitations_email ON invitations(email_normalized);

-- 7. Startup history, finances (split table), and founder membership.
CREATE TABLE startup_stage_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  startup_id uuid NOT NULL REFERENCES startups(id) ON DELETE CASCADE,
  from_stage text CHECK (from_stage IS NULL OR from_stage IN ('pre-incubation', 'incubation', 'acceleration')),
  to_stage text NOT NULL CHECK (to_stage IN ('pre-incubation', 'incubation', 'acceleration')),
  changed_by uuid NOT NULL REFERENCES profiles(id),
  changed_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_stage_history_startup ON startup_stage_history(startup_id, changed_at DESC);

CREATE TABLE startup_finances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  startup_id uuid NOT NULL REFERENCES startups(id) ON DELETE CASCADE,
  financial_year text NOT NULL CHECK (financial_year ~ '^\d{4}-\d{2}$'),
  annual_revenue_inr bigint NOT NULL DEFAULT 0 CHECK (annual_revenue_inr >= 0),
  external_funding_to_date_inr bigint NOT NULL DEFAULT 0 CHECK (external_funding_to_date_inr >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (startup_id, financial_year)
);

CREATE TABLE startup_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  startup_id uuid NOT NULL REFERENCES startups(id) ON DELETE CASCADE,
  founder_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (startup_id, founder_id)
);

CREATE INDEX idx_startup_members_founder ON startup_members(founder_id);

-- 8. Mentors, availability, specialist requests, assignments.
CREATE TABLE mentor_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mentor_id uuid NOT NULL UNIQUE REFERENCES profiles(id) ON DELETE CASCADE,
  headline text NOT NULL DEFAULT '',
  expertise text[] NOT NULL DEFAULT '{}',
  verticals text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT mentor_verticals_valid CHECK (
    verticals <@ ARRAY['Emerging Tech', 'Social Business', 'Media and Entertainment']::text[]
  )
);

CREATE TABLE mentor_availability (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mentor_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'recurring' CHECK (kind IN ('recurring', 'available_override', 'unavailable_override')),
  weekday smallint CHECK (weekday BETWEEN 0 AND 6),
  specific_date date,
  start_time time NOT NULL,
  end_time time NOT NULL CHECK (end_time > start_time),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT mentor_availability_shape CHECK (
    (kind = 'recurring' AND weekday IS NOT NULL AND specific_date IS NULL)
    OR (kind <> 'recurring' AND weekday IS NULL AND specific_date IS NOT NULL)
  )
);

CREATE INDEX idx_mentor_availability_mentor ON mentor_availability(mentor_id);

CREATE TABLE specialist_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  startup_id uuid NOT NULL REFERENCES startups(id) ON DELETE CASCADE,
  need text NOT NULL CHECK (length(trim(need)) > 0),
  requested_by uuid NOT NULL REFERENCES profiles(id),
  proposed_mentor_id uuid REFERENCES profiles(id),
  status text NOT NULL DEFAULT 'submitted' CHECK (
    status IN ('submitted', 'mentor proposed', 'approved', 'declined', 'withdrawn')
  ),
  decided_by uuid REFERENCES profiles(id),
  decided_at timestamptz,
  decline_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_specialist_requests_startup ON specialist_requests(startup_id);

CREATE TABLE mentor_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  startup_id uuid NOT NULL REFERENCES startups(id) ON DELETE CASCADE,
  mentor_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('anchor', 'specialist')),
  starts_on date NOT NULL,
  ends_on date NOT NULL CHECK (ends_on >= starts_on),
  status text NOT NULL CHECK (status IN ('invited', 'active', 'ended', 'declined by mentor')),
  invited_at timestamptz,
  ended_at timestamptz,
  override_reason text,
  specialist_request_id uuid REFERENCES specialist_requests(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_assignments_startup_mentor ON mentor_assignments(startup_id, mentor_id, status);
CREATE INDEX idx_assignments_mentor_kind_status ON mentor_assignments(mentor_id, kind, status);

-- 9. Sessions, history, notes, offline conflicts, next actions, reminders.
CREATE TABLE sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id uuid NOT NULL REFERENCES mentor_assignments(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(trim(title)) > 0),
  starts_at timestamptz NOT NULL,
  duration_minutes integer NOT NULL CHECK (duration_minutes BETWEEN 15 AND 480),
  mode text NOT NULL CHECK (mode IN ('online', 'in person')),
  place_or_link text NOT NULL CHECK (length(trim(place_or_link)) > 0),
  plan text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'held', 'missed', 'cancelled')),
  cancel_reason text,
  scheduled_by uuid NOT NULL REFERENCES profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sessions_cancel_requires_reason CHECK (
    status <> 'cancelled' OR NULLIF(trim(COALESCE(cancel_reason, '')), '') IS NOT NULL
  )
);

CREATE INDEX idx_sessions_assignment_starts ON sessions(assignment_id, starts_at);
CREATE INDEX idx_sessions_status_starts ON sessions(status, starts_at);

CREATE TABLE session_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  old_starts_at timestamptz NOT NULL,
  new_starts_at timestamptz NOT NULL,
  changed_by uuid NOT NULL REFERENCES profiles(id),
  reason text NOT NULL CHECK (length(trim(reason)) > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE session_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL UNIQUE REFERENCES sessions(id) ON DELETE CASCADE,
  body text NOT NULL DEFAULT '',
  language text NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'hi', 'bn')),
  nothing_to_follow_up boolean NOT NULL DEFAULT false,
  author_id uuid NOT NULL REFERENCES profiles(id),
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE session_note_conflicts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  body text NOT NULL,
  language text NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'hi', 'bn')),
  author_id uuid NOT NULL REFERENCES profiles(id),
  base_version integer NOT NULL CHECK (base_version >= 1),
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE next_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  action text NOT NULL CHECK (length(trim(action)) > 0),
  owner_id uuid NOT NULL REFERENCES profiles(id),
  due_on date NOT NULL,
  done_at timestamptz,
  carried_from uuid REFERENCES next_actions(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_next_actions_session ON next_actions(session_id);
CREATE INDEX idx_next_actions_owner_open ON next_actions(owner_id) WHERE done_at IS NULL;

CREATE TABLE reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (length(trim(kind)) > 0),
  sent_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_id, recipient_id, kind)
);

-- 10. Report notes, notices, consents, data requests, audit log, retention.
CREATE TABLE report_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  month date NOT NULL CHECK (EXTRACT(DAY FROM month) = 1),
  scope text NOT NULL CHECK (length(trim(scope)) > 0),
  body text NOT NULL,
  author_id uuid NOT NULL REFERENCES profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (month, scope)
);

CREATE TABLE notices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version text NOT NULL CHECK (length(trim(version)) > 0),
  language text NOT NULL CHECK (language IN ('en', 'hi', 'bn')),
  body text NOT NULL,
  published_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (version, language)
);

CREATE TABLE consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  person_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('phone_reminders', 'speech_to_text')),
  notice_version text NOT NULL,
  choice text NOT NULL CHECK (choice IN ('granted', 'withdrawn')),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_consents_person_purpose ON consents(person_id, purpose, recorded_at DESC);

CREATE TABLE data_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  person_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('correct', 'export', 'delete')),
  detail text NOT NULL CHECK (length(trim(detail)) > 0),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'completed', 'rejected')),
  due_on date NOT NULL,
  handled_by uuid REFERENCES profiles(id),
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (length(trim(action)) > 0),
  record_type text NOT NULL CHECK (length(trim(record_type)) > 0),
  record_id uuid,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_log_occurred ON audit_log(occurred_at DESC);

CREATE TABLE retention_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  record_type text NOT NULL UNIQUE CHECK (length(trim(record_type)) > 0),
  keep_for text NOT NULL,
  keep_days integer NOT NULL CHECK (keep_days > 0),
  then_do text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE retention_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_name text NOT NULL,
  dry_run boolean NOT NULL,
  removed_counts jsonb NOT NULL DEFAULT '{}'::jsonb,
  ran_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 11. Auth support tables (OTP, MFA, server sessions, rate limits).
CREATE TABLE auth_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  person_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  mfa_verified_at timestamptz,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  user_agent_summary text NOT NULL DEFAULT 'Browser session',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_auth_sessions_person ON auth_sessions(person_id);

CREATE TABLE auth_otp_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email_normalized text NOT NULL CHECK (email_normalized = lower(trim(email_normalized))),
  code_hash text NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_auth_otp_email ON auth_otp_codes(email_normalized, created_at DESC);

CREATE TABLE auth_mfa (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  person_id uuid NOT NULL UNIQUE REFERENCES profiles(id) ON DELETE CASCADE,
  secret_encrypted text NOT NULL,
  recovery_code_hashes text[] NOT NULL DEFAULT '{}',
  enrolled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE auth_rate_limits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket_key text NOT NULL UNIQUE,
  count integer NOT NULL DEFAULT 0 CHECK (count >= 0),
  window_started_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Attach updated_at triggers across every table.
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'schema_migrations','profiles','contact_emails','contact_phones','cohorts','startups',
    'invitations','startup_stage_history','startup_finances','startup_members','mentor_profiles',
    'mentor_availability','specialist_requests','mentor_assignments','sessions','session_changes',
    'session_notes','session_note_conflicts','next_actions','reminders','report_notes','notices',
    'consents','data_requests','audit_log','retention_rules','retention_runs',
    'auth_sessions','auth_otp_codes','auth_mfa','auth_rate_limits'
  ] LOOP
    EXECUTE format(
      'CREATE TRIGGER trg_%s_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()',
      tbl, tbl
    );
  END LOOP;
END
$$;

-- ============================================================================
-- SECURITY DEFINER RLS HELPER FUNCTIONS (locked search_path = public, pg_temp)
-- ============================================================================

CREATE OR REPLACE FUNCTION app_uid() RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT NULLIF(current_setting('app.user_id', true), '')::uuid;
$$;

CREATE OR REPLACE FUNCTION app_role() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT p.role
  FROM public.profiles p
  WHERE p.id = public.app_uid()
    AND p.status = 'active';
$$;

CREATE OR REPLACE FUNCTION is_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT public.app_role() = 'admin';
$$;

CREATE OR REPLACE FUNCTION is_pm() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT public.app_role() = 'portfolio_manager';
$$;

CREATE OR REPLACE FUNCTION is_mentor() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT public.app_role() = 'mentor';
$$;

CREATE OR REPLACE FUNCTION is_founder() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT public.app_role() = 'founder';
$$;

CREATE OR REPLACE FUNCTION pm_manages_startup(p_startup_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.startups s
    WHERE s.id = p_startup_id
      AND s.portfolio_manager_id = public.app_uid()
  );
$$;

CREATE OR REPLACE FUNCTION founder_in_startup(p_startup_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.startup_members sm
    WHERE sm.startup_id = p_startup_id
      AND sm.founder_id = public.app_uid()
  );
$$;

CREATE OR REPLACE FUNCTION mentor_has_active_assignment(p_startup_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.mentor_assignments ma
    WHERE ma.startup_id = p_startup_id
      AND ma.mentor_id = public.app_uid()
      AND ma.status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION mentor_is_active_anchor(p_startup_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.mentor_assignments ma
    WHERE ma.startup_id = p_startup_id
      AND ma.mentor_id = public.app_uid()
      AND ma.kind = 'anchor'
      AND ma.status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION pm_manages_assignment(p_assignment_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.mentor_assignments ma
    JOIN public.startups s ON s.id = ma.startup_id
    WHERE ma.id = p_assignment_id
      AND s.portfolio_manager_id = public.app_uid()
  );
$$;

CREATE OR REPLACE FUNCTION mentor_owns_active_assignment(p_assignment_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.mentor_assignments ma
    WHERE ma.id = p_assignment_id
      AND ma.mentor_id = public.app_uid()
      AND ma.status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION founder_in_assignment_startup(p_assignment_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.mentor_assignments ma
    JOIN public.startup_members sm ON sm.startup_id = ma.startup_id
    WHERE ma.id = p_assignment_id
      AND sm.founder_id = public.app_uid()
  );
$$;

CREATE OR REPLACE FUNCTION pm_manages_session(p_session_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.sessions ses
    JOIN public.mentor_assignments ma ON ma.id = ses.assignment_id
    JOIN public.startups s ON s.id = ma.startup_id
    WHERE ses.id = p_session_id
      AND s.portfolio_manager_id = public.app_uid()
  );
$$;

CREATE OR REPLACE FUNCTION mentor_owns_active_session(p_session_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.sessions ses
    JOIN public.mentor_assignments ma ON ma.id = ses.assignment_id
    WHERE ses.id = p_session_id
      AND ma.mentor_id = public.app_uid()
      AND ma.status = 'active'
  );
$$;

-- Ended assignment: mentor can read notes they authored for 30 more days, then lose access.
CREATE OR REPLACE FUNCTION mentor_can_read_ended_note(p_session_id uuid, p_author_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT p_author_id = public.app_uid()
    AND EXISTS (
      SELECT 1
      FROM public.sessions ses
      JOIN public.mentor_assignments ma ON ma.id = ses.assignment_id
      WHERE ses.id = p_session_id
        AND ma.mentor_id = public.app_uid()
        AND ma.status = 'ended'
        AND ma.ended_at IS NOT NULL
        AND ma.ended_at + INTERVAL '30 days' > now()
    );
$$;

CREATE OR REPLACE FUNCTION founder_in_session_startup(p_session_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.sessions ses
    JOIN public.mentor_assignments ma ON ma.id = ses.assignment_id
    JOIN public.startup_members sm ON sm.startup_id = ma.startup_id
    WHERE ses.id = p_session_id
      AND sm.founder_id = public.app_uid()
  );
$$;

CREATE OR REPLACE FUNCTION founder_sees_mentor(p_mentor_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.mentor_assignments ma
    JOIN public.startup_members sm ON sm.startup_id = ma.startup_id
    WHERE ma.mentor_id = p_mentor_id
      AND ma.status = 'active'
      AND sm.founder_id = public.app_uid()
  );
$$;

CREATE OR REPLACE FUNCTION mentor_invited_for_request(p_request_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.mentor_assignments ma
    WHERE ma.specialist_request_id = p_request_id
      AND ma.mentor_id = public.app_uid()
      AND ma.status IN ('invited', 'active', 'declined by mentor')
  );
$$;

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

CREATE OR REPLACE FUNCTION pm_manages_person(p_person_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.startup_members sm
    JOIN public.startups s ON s.id = sm.startup_id
    WHERE sm.founder_id = p_person_id
      AND s.portfolio_manager_id = public.app_uid()
  ) OR EXISTS (
    SELECT 1
    FROM public.mentor_assignments ma
    JOIN public.startups s ON s.id = ma.startup_id
    WHERE ma.mentor_id = p_person_id
      AND ma.status IN ('invited', 'active')
      AND s.portfolio_manager_id = public.app_uid()
  );
$$;

CREATE OR REPLACE FUNCTION mentor_shares_startup_with_person(p_person_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.mentor_assignments ma
    JOIN public.startup_members sm ON sm.startup_id = ma.startup_id
    WHERE ma.mentor_id = public.app_uid()
      AND ma.status = 'active'
      AND sm.founder_id = p_person_id
  ) OR EXISTS (
    SELECT 1
    FROM public.mentor_assignments ma
    JOIN public.startups s ON s.id = ma.startup_id
    WHERE ma.mentor_id = public.app_uid()
      AND ma.status = 'active'
      AND s.portfolio_manager_id = p_person_id
  );
$$;

CREATE OR REPLACE FUNCTION founder_shares_startup_with_person(p_person_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.startup_members sm1
    JOIN public.startup_members sm2 ON sm2.startup_id = sm1.startup_id
    WHERE sm1.founder_id = public.app_uid()
      AND sm2.founder_id = p_person_id
  ) OR EXISTS (
    SELECT 1
    FROM public.startup_members sm
    JOIN public.mentor_assignments ma ON ma.startup_id = sm.startup_id
    WHERE sm.founder_id = public.app_uid()
      AND ma.status = 'active'
      AND ma.mentor_id = p_person_id
  ) OR EXISTS (
    SELECT 1
    FROM public.startup_members sm
    JOIN public.startups s ON s.id = sm.startup_id
    WHERE sm.founder_id = public.app_uid()
      AND s.portfolio_manager_id = p_person_id
  );
$$;

CREATE OR REPLACE FUNCTION can_see_cohort(p_cohort_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT public.is_admin()
    OR public.is_pm()
    OR (public.is_mentor() AND EXISTS (
      SELECT 1 FROM public.startups s
      WHERE s.cohort_id = p_cohort_id
        AND public.mentor_has_active_assignment(s.id)
    ))
    OR (public.is_founder() AND EXISTS (
      SELECT 1 FROM public.startups s
      WHERE s.cohort_id = p_cohort_id
        AND public.founder_in_startup(s.id)
    ));
$$;

-- ============================================================================
-- FIELD-LEVEL & BUSINESS-RULE TRIGGERS
-- ============================================================================

-- Profiles: non-admins cannot alter role, status, adult_confirmed_at, or closed_at.
-- Changing role or closing account immediately revokes all active auth sessions.
CREATE OR REPLACE FUNCTION enforce_profile_field_permissions() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_role text := public.app_role();
BEGIN
  IF current_user = 'aic_app' AND v_role IS DISTINCT FROM 'admin' THEN
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.status IS DISTINCT FROM OLD.status
       OR NEW.adult_confirmed_at IS DISTINCT FROM OLD.adult_confirmed_at
       OR NEW.accepted_notice_version IS DISTINCT FROM OLD.accepted_notice_version
       OR NEW.closed_at IS DISTINCT FROM OLD.closed_at THEN
      RAISE EXCEPTION 'Only an admin can change account role or status' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_profiles_field_perms
  BEFORE UPDATE ON profiles
  FOR EACH ROW EXECUTE FUNCTION enforce_profile_field_permissions();

CREATE OR REPLACE FUNCTION revoke_sessions_on_profile_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role
     OR (NEW.status = 'closed' AND OLD.status <> 'closed') THEN
    UPDATE public.auth_sessions
    SET revoked_at = now(), updated_at = now()
    WHERE person_id = NEW.id AND revoked_at IS NULL;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_profiles_revoke_sessions
  AFTER UPDATE ON profiles
  FOR EACH ROW EXECUTE FUNCTION revoke_sessions_on_profile_change();

-- Startups: founders can change synopsis and product_status only; PM cannot reassign portfolio_manager_id.
CREATE OR REPLACE FUNCTION enforce_startup_field_permissions() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_role text := public.app_role();
BEGIN
  IF current_user = 'aic_app' THEN
    IF v_role = 'founder' THEN
      IF NEW.name IS DISTINCT FROM OLD.name
         OR NEW.cohort_id IS DISTINCT FROM OLD.cohort_id
         OR NEW.stage IS DISTINCT FROM OLD.stage
         OR NEW.vertical IS DISTINCT FROM OLD.vertical
         OR NEW.portfolio_manager_id IS DISTINCT FROM OLD.portfolio_manager_id
         OR NEW.status IS DISTINCT FROM OLD.status THEN
        RAISE EXCEPTION 'Founders can edit only synopsis and product status' USING ERRCODE = '42501';
      END IF;
    ELSIF v_role = 'portfolio_manager' THEN
      IF NEW.portfolio_manager_id IS DISTINCT FROM OLD.portfolio_manager_id THEN
        RAISE EXCEPTION 'Only an admin can reassign the portfolio manager' USING ERRCODE = '42501';
      END IF;
    ELSIF v_role IS DISTINCT FROM 'admin' THEN
      RAISE EXCEPTION 'Not allowed to edit startup records' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_startups_field_perms
  BEFORE UPDATE ON startups
  FOR EACH ROW EXECUTE FUNCTION enforce_startup_field_permissions();

-- Specialist requests: field transitions strictly match role.
CREATE OR REPLACE FUNCTION enforce_specialist_request_permissions() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_role text := public.app_role();
BEGIN
  IF current_user = 'aic_app' THEN
    IF v_role = 'founder' THEN
      IF NEW.startup_id IS DISTINCT FROM OLD.startup_id
         OR NEW.need IS DISTINCT FROM OLD.need
         OR NEW.requested_by IS DISTINCT FROM OLD.requested_by
         OR NEW.proposed_mentor_id IS DISTINCT FROM OLD.proposed_mentor_id
         OR NEW.decided_by IS DISTINCT FROM OLD.decided_by
         OR NEW.decided_at IS DISTINCT FROM OLD.decided_at
         OR NEW.decline_reason IS DISTINCT FROM OLD.decline_reason
         OR NOT (OLD.status IN ('submitted', 'mentor proposed') AND NEW.status = 'withdrawn') THEN
        RAISE EXCEPTION 'Founders can only withdraw their open specialist requests' USING ERRCODE = '42501';
      END IF;
    ELSIF v_role = 'portfolio_manager' THEN
      IF NEW.startup_id IS DISTINCT FROM OLD.startup_id
         OR NEW.requested_by IS DISTINCT FROM OLD.requested_by
         OR NEW.decided_by IS DISTINCT FROM OLD.decided_by
         OR NEW.decided_at IS DISTINCT FROM OLD.decided_at
         OR NEW.decline_reason IS DISTINCT FROM OLD.decline_reason
         OR NEW.status NOT IN ('submitted', 'mentor proposed', 'withdrawn') THEN
        RAISE EXCEPTION 'Portfolio managers cannot approve or decline specialist requests' USING ERRCODE = '42501';
      END IF;
    ELSIF v_role IS DISTINCT FROM 'admin' THEN
      RAISE EXCEPTION 'Not allowed to update specialist requests' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_specialist_requests_perms
  BEFORE UPDATE ON specialist_requests
  FOR EACH ROW EXECUTE FUNCTION enforce_specialist_request_permissions();

-- Anchor mentor rules: hard block 4th active anchor assignment; require override_reason outside 6-8 months.
-- Stamp ended_at automatically when status changes to 'ended'.
-- Mentors may only accept/decline their own invited specialist assignments.
CREATE OR REPLACE FUNCTION enforce_mentor_assignment_rules() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_role text := public.app_role();
  v_active_anchors integer;
BEGIN
  IF TG_OP = 'UPDATE' AND current_user = 'aic_app' AND v_role = 'mentor' THEN
    IF NEW.startup_id IS DISTINCT FROM OLD.startup_id
       OR NEW.mentor_id IS DISTINCT FROM OLD.mentor_id
       OR NEW.kind IS DISTINCT FROM OLD.kind
       OR NEW.starts_on IS DISTINCT FROM OLD.starts_on
       OR NEW.ends_on IS DISTINCT FROM OLD.ends_on
       OR NEW.override_reason IS DISTINCT FROM OLD.override_reason
       OR NEW.specialist_request_id IS DISTINCT FROM OLD.specialist_request_id
       OR OLD.status <> 'invited'
       OR OLD.kind <> 'specialist'
       OR NEW.status NOT IN ('active', 'declined by mentor') THEN
      RAISE EXCEPTION 'Mentors can only accept or decline their invited specialist assignment' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF NEW.status = 'ended' AND NEW.ended_at IS NULL THEN
    NEW.ended_at := now();
  END IF;

  IF NEW.kind = 'anchor' AND NEW.status = 'active' THEN
    PERFORM pg_advisory_xact_lock(hashtext('anchor:' || NEW.mentor_id::text));

    SELECT count(*) INTO v_active_anchors
    FROM public.mentor_assignments ma
    WHERE ma.mentor_id = NEW.mentor_id
      AND ma.kind = 'anchor'
      AND ma.status = 'active'
      AND ma.id <> NEW.id;

    IF v_active_anchors >= 3 THEN
      RAISE EXCEPTION 'anchor_limit_exceeded: An anchor mentor cannot support more than 3 active startups'
        USING ERRCODE = '23514';
    END IF;

    IF (NEW.ends_on < (NEW.starts_on + INTERVAL '6 months')::date
        OR NEW.ends_on > (NEW.starts_on + INTERVAL '8 months')::date)
       AND NULLIF(trim(COALESCE(NEW.override_reason, '')), '') IS NULL THEN
      RAISE EXCEPTION 'anchor_duration_requires_override: Anchor assignments outside 6 to 8 months require a written override reason'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_mentor_assignments_rules
  BEFORE INSERT OR UPDATE ON mentor_assignments
  FOR EACH ROW EXECUTE FUNCTION enforce_mentor_assignment_rules();

-- Sessions: must use an active assignment on insert; mentors may only update status.
CREATE OR REPLACE FUNCTION enforce_session_rules() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_role text := public.app_role();
  v_status text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT ma.status INTO v_status
    FROM public.mentor_assignments ma
    WHERE ma.id = NEW.assignment_id;

    IF v_status IS DISTINCT FROM 'active' THEN
      RAISE EXCEPTION 'session_requires_active_assignment: Sessions can only be scheduled for active mentor assignments'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' AND current_user = 'aic_app' AND v_role = 'mentor' THEN
    IF NEW.assignment_id IS DISTINCT FROM OLD.assignment_id
       OR NEW.title IS DISTINCT FROM OLD.title
       OR NEW.starts_at IS DISTINCT FROM OLD.starts_at
       OR NEW.duration_minutes IS DISTINCT FROM OLD.duration_minutes
       OR NEW.mode IS DISTINCT FROM OLD.mode
       OR NEW.place_or_link IS DISTINCT FROM OLD.place_or_link
       OR NEW.plan IS DISTINCT FROM OLD.plan
       OR NEW.cancel_reason IS DISTINCT FROM OLD.cancel_reason
       OR NEW.scheduled_by IS DISTINCT FROM OLD.scheduled_by
       OR NEW.status NOT IN ('planned', 'held', 'missed') THEN
      RAISE EXCEPTION 'Mentors can only record whether a session happened' USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sessions_rules
  BEFORE INSERT OR UPDATE ON sessions
  FOR EACH ROW EXECUTE FUNCTION enforce_session_rules();

-- Next actions: founders can only mark their own actions done.
CREATE OR REPLACE FUNCTION enforce_next_action_permissions() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_role text := public.app_role();
BEGIN
  IF current_user = 'aic_app' AND v_role = 'founder' THEN
    IF NEW.session_id IS DISTINCT FROM OLD.session_id
       OR NEW.action IS DISTINCT FROM OLD.action
       OR NEW.owner_id IS DISTINCT FROM OLD.owner_id
       OR NEW.due_on IS DISTINCT FROM OLD.due_on
       OR NEW.carried_from IS DISTINCT FROM OLD.carried_from THEN
      RAISE EXCEPTION 'Founders can only mark their own actions done' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_next_actions_perms
  BEFORE UPDATE ON next_actions
  FOR EACH ROW EXECUTE FUNCTION enforce_next_action_permissions();

-- Audit log is append-only for application role.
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

CREATE TRIGGER trg_audit_log_immutable
  BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION protect_audit_log();

-- ============================================================================
-- ENABLE + FORCE ROW LEVEL SECURITY ON EVERY SINGLE TABLE
-- ============================================================================

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'schema_migrations','profiles','contact_emails','contact_phones','cohorts','startups',
    'invitations','startup_stage_history','startup_finances','startup_members','mentor_profiles',
    'mentor_availability','specialist_requests','mentor_assignments','sessions','session_changes',
    'session_notes','session_note_conflicts','next_actions','reminders','report_notes','notices',
    'consents','data_requests','audit_log','retention_rules','retention_runs',
    'auth_sessions','auth_otp_codes','auth_mfa','auth_rate_limits'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
  END LOOP;
END
$$;

-- ============================================================================
-- RLS POLICIES (every table has SELECT, INSERT, UPDATE, DELETE policies)
-- ============================================================================

-- schema_migrations
CREATE POLICY schema_migrations_select ON schema_migrations FOR SELECT USING (is_admin());
CREATE POLICY schema_migrations_insert ON schema_migrations FOR INSERT WITH CHECK (false);
CREATE POLICY schema_migrations_update ON schema_migrations FOR UPDATE USING (false) WITH CHECK (false);
CREATE POLICY schema_migrations_delete ON schema_migrations FOR DELETE USING (false);

-- profiles
CREATE POLICY profiles_select ON profiles FOR SELECT USING (
  is_admin()
  OR id = app_uid()
  OR (is_pm() AND (pm_manages_person(id) OR role = 'mentor'))
  OR (is_mentor() AND mentor_shares_startup_with_person(id))
  OR (is_founder() AND founder_shares_startup_with_person(id))
);
CREATE POLICY profiles_insert ON profiles FOR INSERT WITH CHECK (is_admin());
CREATE POLICY profiles_update ON profiles FOR UPDATE USING (is_admin() OR id = app_uid())
  WITH CHECK (is_admin() OR id = app_uid());
CREATE POLICY profiles_delete ON profiles FOR DELETE USING (is_admin());

-- contact_emails (founder never receives mentor email; PM never reads other users' email)
CREATE POLICY contact_emails_select ON contact_emails FOR SELECT USING (
  is_admin() OR person_id = app_uid()
);
CREATE POLICY contact_emails_insert ON contact_emails FOR INSERT WITH CHECK (is_admin());
CREATE POLICY contact_emails_update ON contact_emails FOR UPDATE USING (is_admin())
  WITH CHECK (is_admin());
CREATE POLICY contact_emails_delete ON contact_emails FOR DELETE USING (is_admin());

-- contact_phones (PM only for managed people with phone_reminders consent)
CREATE POLICY contact_phones_select ON contact_phones FOR SELECT USING (
  is_admin()
  OR person_id = app_uid()
  OR (is_pm() AND has_phone_consent(person_id) AND pm_manages_person(person_id))
);
CREATE POLICY contact_phones_insert ON contact_phones FOR INSERT WITH CHECK (
  is_admin() OR person_id = app_uid()
);
CREATE POLICY contact_phones_update ON contact_phones FOR UPDATE USING (
  is_admin() OR person_id = app_uid()
) WITH CHECK (
  is_admin() OR person_id = app_uid()
);
CREATE POLICY contact_phones_delete ON contact_phones FOR DELETE USING (
  is_admin() OR person_id = app_uid()
);

-- cohorts
CREATE POLICY cohorts_select ON cohorts FOR SELECT USING (can_see_cohort(id));
CREATE POLICY cohorts_insert ON cohorts FOR INSERT WITH CHECK (is_admin());
CREATE POLICY cohorts_update ON cohorts FOR UPDATE USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY cohorts_delete ON cohorts FOR DELETE USING (is_admin());

-- startups
CREATE POLICY startups_select ON startups FOR SELECT USING (
  is_admin()
  OR (is_pm() AND portfolio_manager_id = app_uid())
  OR (is_mentor() AND mentor_has_active_assignment(id))
  OR (is_founder() AND founder_in_startup(id))
);
CREATE POLICY startups_insert ON startups FOR INSERT WITH CHECK (is_admin());
CREATE POLICY startups_update ON startups FOR UPDATE USING (
  is_admin()
  OR (is_pm() AND portfolio_manager_id = app_uid())
  OR (is_founder() AND founder_in_startup(id))
) WITH CHECK (
  is_admin()
  OR (is_pm() AND portfolio_manager_id = app_uid())
  OR (is_founder() AND founder_in_startup(id))
);
CREATE POLICY startups_delete ON startups FOR DELETE USING (is_admin());

-- invitations
CREATE POLICY invitations_select ON invitations FOR SELECT USING (is_admin());
CREATE POLICY invitations_insert ON invitations FOR INSERT WITH CHECK (is_admin());
CREATE POLICY invitations_update ON invitations FOR UPDATE USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY invitations_delete ON invitations FOR DELETE USING (is_admin());

-- startup_stage_history
CREATE POLICY startup_stage_history_select ON startup_stage_history FOR SELECT USING (
  is_admin()
  OR (is_pm() AND pm_manages_startup(startup_id))
  OR (is_mentor() AND mentor_has_active_assignment(startup_id))
  OR (is_founder() AND founder_in_startup(startup_id))
);
CREATE POLICY startup_stage_history_insert ON startup_stage_history FOR INSERT WITH CHECK (
  is_admin() OR (is_pm() AND pm_manages_startup(startup_id))
);
CREATE POLICY startup_stage_history_update ON startup_stage_history FOR UPDATE USING (is_admin())
  WITH CHECK (is_admin());
CREATE POLICY startup_stage_history_delete ON startup_stage_history FOR DELETE USING (is_admin());

-- startup_finances (anchor mentor only; specialists NEVER)
CREATE POLICY startup_finances_select ON startup_finances FOR SELECT USING (
  is_admin()
  OR (is_pm() AND pm_manages_startup(startup_id))
  OR (is_mentor() AND mentor_is_active_anchor(startup_id))
  OR (is_founder() AND founder_in_startup(startup_id))
);
CREATE POLICY startup_finances_insert ON startup_finances FOR INSERT WITH CHECK (
  is_admin()
  OR (is_pm() AND pm_manages_startup(startup_id))
  OR (is_founder() AND founder_in_startup(startup_id))
);
CREATE POLICY startup_finances_update ON startup_finances FOR UPDATE USING (
  is_admin()
  OR (is_pm() AND pm_manages_startup(startup_id))
  OR (is_founder() AND founder_in_startup(startup_id))
) WITH CHECK (
  is_admin()
  OR (is_pm() AND pm_manages_startup(startup_id))
  OR (is_founder() AND founder_in_startup(startup_id))
);
CREATE POLICY startup_finances_delete ON startup_finances FOR DELETE USING (is_admin());

-- startup_members
CREATE POLICY startup_members_select ON startup_members FOR SELECT USING (
  is_admin()
  OR (is_pm() AND pm_manages_startup(startup_id))
  OR (is_mentor() AND mentor_has_active_assignment(startup_id))
  OR (is_founder() AND founder_in_startup(startup_id))
);
CREATE POLICY startup_members_insert ON startup_members FOR INSERT WITH CHECK (is_admin());
CREATE POLICY startup_members_update ON startup_members FOR UPDATE USING (is_admin())
  WITH CHECK (is_admin());
CREATE POLICY startup_members_delete ON startup_members FOR DELETE USING (is_admin());

-- mentor_profiles
CREATE POLICY mentor_profiles_select ON mentor_profiles FOR SELECT USING (
  is_admin()
  OR is_pm()
  OR (is_mentor() AND mentor_id = app_uid())
  OR (is_founder() AND founder_sees_mentor(mentor_id))
);
CREATE POLICY mentor_profiles_insert ON mentor_profiles FOR INSERT WITH CHECK (
  is_admin() OR (is_mentor() AND mentor_id = app_uid())
);
CREATE POLICY mentor_profiles_update ON mentor_profiles FOR UPDATE USING (
  is_admin() OR (is_mentor() AND mentor_id = app_uid())
) WITH CHECK (
  is_admin() OR (is_mentor() AND mentor_id = app_uid())
);
CREATE POLICY mentor_profiles_delete ON mentor_profiles FOR DELETE USING (is_admin());

-- mentor_availability
CREATE POLICY mentor_availability_select ON mentor_availability FOR SELECT USING (
  is_admin() OR is_pm() OR (is_mentor() AND mentor_id = app_uid())
);
CREATE POLICY mentor_availability_insert ON mentor_availability FOR INSERT WITH CHECK (
  is_admin() OR (is_mentor() AND mentor_id = app_uid())
);
CREATE POLICY mentor_availability_update ON mentor_availability FOR UPDATE USING (
  is_admin() OR (is_mentor() AND mentor_id = app_uid())
) WITH CHECK (
  is_admin() OR (is_mentor() AND mentor_id = app_uid())
);
CREATE POLICY mentor_availability_delete ON mentor_availability FOR DELETE USING (
  is_admin() OR (is_mentor() AND mentor_id = app_uid())
);

-- specialist_requests
CREATE POLICY specialist_requests_select ON specialist_requests FOR SELECT USING (
  is_admin()
  OR (is_pm() AND pm_manages_startup(startup_id))
  OR (is_founder() AND founder_in_startup(startup_id))
  OR (is_mentor() AND mentor_invited_for_request(id))
);
CREATE POLICY specialist_requests_insert ON specialist_requests FOR INSERT WITH CHECK (
  is_admin()
  OR (is_pm() AND pm_manages_startup(startup_id) AND requested_by = app_uid())
  OR (is_founder() AND founder_in_startup(startup_id) AND requested_by = app_uid() AND status = 'submitted')
);
CREATE POLICY specialist_requests_update ON specialist_requests FOR UPDATE USING (
  is_admin()
  OR (is_pm() AND pm_manages_startup(startup_id))
  OR (is_founder() AND founder_in_startup(startup_id))
) WITH CHECK (
  is_admin()
  OR (is_pm() AND pm_manages_startup(startup_id))
  OR (is_founder() AND founder_in_startup(startup_id))
);
CREATE POLICY specialist_requests_delete ON specialist_requests FOR DELETE USING (is_admin());

-- mentor_assignments
CREATE POLICY mentor_assignments_select ON mentor_assignments FOR SELECT USING (
  is_admin()
  OR (is_pm() AND pm_manages_startup(startup_id))
  OR (is_mentor() AND mentor_id = app_uid())
  OR (is_founder() AND founder_in_startup(startup_id))
);
CREATE POLICY mentor_assignments_insert ON mentor_assignments FOR INSERT WITH CHECK (is_admin());
CREATE POLICY mentor_assignments_update ON mentor_assignments FOR UPDATE USING (
  is_admin() OR (is_mentor() AND mentor_id = app_uid() AND status = 'invited' AND kind = 'specialist')
) WITH CHECK (
  is_admin() OR (is_mentor() AND mentor_id = app_uid() AND kind = 'specialist' AND status IN ('active', 'declined by mentor'))
);
CREATE POLICY mentor_assignments_delete ON mentor_assignments FOR DELETE USING (is_admin());

-- sessions
CREATE POLICY sessions_select ON sessions FOR SELECT USING (
  is_admin()
  OR (is_pm() AND pm_manages_assignment(assignment_id))
  OR (is_mentor() AND mentor_owns_active_assignment(assignment_id))
  OR (is_founder() AND founder_in_assignment_startup(assignment_id))
);
CREATE POLICY sessions_insert ON sessions FOR INSERT WITH CHECK (
  is_admin() OR (is_pm() AND pm_manages_assignment(assignment_id))
);
CREATE POLICY sessions_update ON sessions FOR UPDATE USING (
  is_admin()
  OR (is_pm() AND pm_manages_assignment(assignment_id))
  OR (is_mentor() AND mentor_owns_active_assignment(assignment_id))
) WITH CHECK (
  is_admin()
  OR (is_pm() AND pm_manages_assignment(assignment_id))
  OR (is_mentor() AND mentor_owns_active_assignment(assignment_id))
);
CREATE POLICY sessions_delete ON sessions FOR DELETE USING (is_admin());

-- session_changes
CREATE POLICY session_changes_select ON session_changes FOR SELECT USING (
  is_admin()
  OR (is_pm() AND pm_manages_session(session_id))
  OR (is_mentor() AND mentor_owns_active_session(session_id))
  OR (is_founder() AND founder_in_session_startup(session_id))
);
CREATE POLICY session_changes_insert ON session_changes FOR INSERT WITH CHECK (
  is_admin() OR (is_pm() AND pm_manages_session(session_id))
);
CREATE POLICY session_changes_update ON session_changes FOR UPDATE USING (is_admin())
  WITH CHECK (is_admin());
CREATE POLICY session_changes_delete ON session_changes FOR DELETE USING (is_admin());

-- session_notes (30-day read grace window for ended assignment author)
CREATE POLICY session_notes_select ON session_notes FOR SELECT USING (
  is_admin()
  OR (is_pm() AND pm_manages_session(session_id))
  OR (is_mentor() AND (mentor_owns_active_session(session_id) OR mentor_can_read_ended_note(session_id, author_id)))
  OR (is_founder() AND founder_in_session_startup(session_id))
);
CREATE POLICY session_notes_insert ON session_notes FOR INSERT WITH CHECK (
  is_admin()
  OR (is_pm() AND pm_manages_session(session_id))
  OR (is_mentor() AND mentor_owns_active_session(session_id) AND author_id = app_uid())
);
CREATE POLICY session_notes_update ON session_notes FOR UPDATE USING (
  is_admin()
  OR (is_pm() AND pm_manages_session(session_id))
  OR (is_mentor() AND mentor_owns_active_session(session_id))
) WITH CHECK (
  is_admin()
  OR (is_pm() AND pm_manages_session(session_id))
  OR (is_mentor() AND mentor_owns_active_session(session_id))
);
CREATE POLICY session_notes_delete ON session_notes FOR DELETE USING (is_admin());

-- session_note_conflicts
CREATE POLICY session_note_conflicts_select ON session_note_conflicts FOR SELECT USING (
  is_admin()
  OR (is_pm() AND pm_manages_session(session_id))
  OR (is_mentor() AND mentor_owns_active_session(session_id))
);
CREATE POLICY session_note_conflicts_insert ON session_note_conflicts FOR INSERT WITH CHECK (
  is_admin()
  OR (is_pm() AND pm_manages_session(session_id))
  OR (is_mentor() AND mentor_owns_active_session(session_id) AND author_id = app_uid())
);
CREATE POLICY session_note_conflicts_update ON session_note_conflicts FOR UPDATE USING (
  is_admin()
  OR (is_pm() AND pm_manages_session(session_id))
  OR (is_mentor() AND mentor_owns_active_session(session_id))
) WITH CHECK (
  is_admin()
  OR (is_pm() AND pm_manages_session(session_id))
  OR (is_mentor() AND mentor_owns_active_session(session_id))
);
CREATE POLICY session_note_conflicts_delete ON session_note_conflicts FOR DELETE USING (is_admin());

-- next_actions
CREATE POLICY next_actions_select ON next_actions FOR SELECT USING (
  is_admin()
  OR (is_pm() AND pm_manages_session(session_id))
  OR (is_mentor() AND mentor_owns_active_session(session_id))
  OR (is_founder() AND founder_in_session_startup(session_id))
);
CREATE POLICY next_actions_insert ON next_actions FOR INSERT WITH CHECK (
  is_admin()
  OR (is_pm() AND pm_manages_session(session_id))
  OR (is_mentor() AND mentor_owns_active_session(session_id))
);
CREATE POLICY next_actions_update ON next_actions FOR UPDATE USING (
  is_admin()
  OR (is_pm() AND pm_manages_session(session_id))
  OR (is_mentor() AND mentor_owns_active_session(session_id))
  OR (is_founder() AND owner_id = app_uid() AND founder_in_session_startup(session_id))
) WITH CHECK (
  is_admin()
  OR (is_pm() AND pm_manages_session(session_id))
  OR (is_mentor() AND mentor_owns_active_session(session_id))
  OR (is_founder() AND owner_id = app_uid() AND founder_in_session_startup(session_id))
);
CREATE POLICY next_actions_delete ON next_actions FOR DELETE USING (
  is_admin()
  OR (is_pm() AND pm_manages_session(session_id))
  OR (is_mentor() AND mentor_owns_active_session(session_id))
);

-- reminders
CREATE POLICY reminders_select ON reminders FOR SELECT USING (is_admin() OR recipient_id = app_uid());
CREATE POLICY reminders_insert ON reminders FOR INSERT WITH CHECK (is_admin());
CREATE POLICY reminders_update ON reminders FOR UPDATE USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY reminders_delete ON reminders FOR DELETE USING (is_admin());

-- report_notes
CREATE POLICY report_notes_select ON report_notes FOR SELECT USING (
  is_admin() OR (is_pm() AND scope = 'pm:' || app_uid()::text)
);
CREATE POLICY report_notes_insert ON report_notes FOR INSERT WITH CHECK (
  is_admin() OR (is_pm() AND scope = 'pm:' || app_uid()::text AND author_id = app_uid())
);
CREATE POLICY report_notes_update ON report_notes FOR UPDATE USING (
  is_admin() OR (is_pm() AND scope = 'pm:' || app_uid()::text)
) WITH CHECK (
  is_admin() OR (is_pm() AND scope = 'pm:' || app_uid()::text AND author_id = app_uid())
);
CREATE POLICY report_notes_delete ON report_notes FOR DELETE USING (is_admin());

-- notices (public read for privacy notice before joining)
CREATE POLICY notices_select ON notices FOR SELECT USING (true);
CREATE POLICY notices_insert ON notices FOR INSERT WITH CHECK (is_admin());
CREATE POLICY notices_update ON notices FOR UPDATE USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY notices_delete ON notices FOR DELETE USING (is_admin());

-- consents (own and admin only)
CREATE POLICY consents_select ON consents FOR SELECT USING (is_admin() OR person_id = app_uid());
CREATE POLICY consents_insert ON consents FOR INSERT WITH CHECK (is_admin() OR person_id = app_uid());
CREATE POLICY consents_update ON consents FOR UPDATE USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY consents_delete ON consents FOR DELETE USING (is_admin());

-- data_requests (own and admin only)
CREATE POLICY data_requests_select ON data_requests FOR SELECT USING (is_admin() OR person_id = app_uid());
CREATE POLICY data_requests_insert ON data_requests FOR INSERT WITH CHECK (is_admin() OR person_id = app_uid());
CREATE POLICY data_requests_update ON data_requests FOR UPDATE USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY data_requests_delete ON data_requests FOR DELETE USING (is_admin());

-- audit_log (view only for admin; immutable for everyone in app)
CREATE POLICY audit_log_select ON audit_log FOR SELECT USING (is_admin());
CREATE POLICY audit_log_insert ON audit_log FOR INSERT WITH CHECK (is_admin() OR actor_id = app_uid());
CREATE POLICY audit_log_update ON audit_log FOR UPDATE USING (false) WITH CHECK (false);
CREATE POLICY audit_log_delete ON audit_log FOR DELETE USING (false);

-- retention_rules and retention_runs (admin only)
CREATE POLICY retention_rules_select ON retention_rules FOR SELECT USING (is_admin());
CREATE POLICY retention_rules_insert ON retention_rules FOR INSERT WITH CHECK (is_admin());
CREATE POLICY retention_rules_update ON retention_rules FOR UPDATE USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY retention_rules_delete ON retention_rules FOR DELETE USING (is_admin());

CREATE POLICY retention_runs_select ON retention_runs FOR SELECT USING (is_admin());
CREATE POLICY retention_runs_insert ON retention_runs FOR INSERT WITH CHECK (false);
CREATE POLICY retention_runs_update ON retention_runs FOR UPDATE USING (false) WITH CHECK (false);
CREATE POLICY retention_runs_delete ON retention_runs FOR DELETE USING (false);

-- auth_sessions (users can view/revoke own; admin can view/revoke all)
CREATE POLICY auth_sessions_select ON auth_sessions FOR SELECT USING (is_admin() OR person_id = app_uid());
CREATE POLICY auth_sessions_insert ON auth_sessions FOR INSERT WITH CHECK (false);
CREATE POLICY auth_sessions_update ON auth_sessions FOR UPDATE USING (is_admin() OR person_id = app_uid())
  WITH CHECK (is_admin() OR person_id = app_uid());
CREATE POLICY auth_sessions_delete ON auth_sessions FOR DELETE USING (false);

-- Internal auth tables: strictly inaccessible to aic_app (owner/service jobs only).
CREATE POLICY auth_otp_codes_select ON auth_otp_codes FOR SELECT USING (false);
CREATE POLICY auth_otp_codes_insert ON auth_otp_codes FOR INSERT WITH CHECK (false);
CREATE POLICY auth_otp_codes_update ON auth_otp_codes FOR UPDATE USING (false) WITH CHECK (false);
CREATE POLICY auth_otp_codes_delete ON auth_otp_codes FOR DELETE USING (false);

CREATE POLICY auth_mfa_select ON auth_mfa FOR SELECT USING (false);
CREATE POLICY auth_mfa_insert ON auth_mfa FOR INSERT WITH CHECK (false);
CREATE POLICY auth_mfa_update ON auth_mfa FOR UPDATE USING (false) WITH CHECK (false);
CREATE POLICY auth_mfa_delete ON auth_mfa FOR DELETE USING (false);

CREATE POLICY auth_rate_limits_select ON auth_rate_limits FOR SELECT USING (false);
CREATE POLICY auth_rate_limits_insert ON auth_rate_limits FOR INSERT WITH CHECK (false);
CREATE POLICY auth_rate_limits_update ON auth_rate_limits FOR UPDATE USING (false) WITH CHECK (false);
CREATE POLICY auth_rate_limits_delete ON auth_rate_limits FOR DELETE USING (false);

-- ============================================================================
-- LEAST-PRIVILEGE GRANTS FOR aic_app
-- ============================================================================

REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO aic_app;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;

GRANT SELECT ON schema_migrations, notices, retention_runs TO aic_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  profiles, contact_emails, contact_phones, cohorts, startups, invitations,
  startup_stage_history, startup_finances, startup_members, mentor_profiles,
  mentor_availability, specialist_requests, mentor_assignments, sessions,
  session_changes, session_notes, session_note_conflicts, next_actions,
  reminders, report_notes, consents, data_requests, retention_rules
TO aic_app;
GRANT SELECT, INSERT ON audit_log TO aic_app;
GRANT SELECT, UPDATE ON auth_sessions TO aic_app;

-- Grant execute only on RLS helper functions needed by policies.
GRANT EXECUTE ON FUNCTION
  app_uid(), app_role(), is_admin(), is_pm(), is_mentor(), is_founder(),
  pm_manages_startup(uuid), founder_in_startup(uuid),
  mentor_has_active_assignment(uuid), mentor_is_active_anchor(uuid),
  pm_manages_assignment(uuid), mentor_owns_active_assignment(uuid),
  founder_in_assignment_startup(uuid), pm_manages_session(uuid),
  mentor_owns_active_session(uuid), mentor_can_read_ended_note(uuid, uuid),
  founder_in_session_startup(uuid), founder_sees_mentor(uuid),
  mentor_invited_for_request(uuid), has_phone_consent(uuid),
  pm_manages_person(uuid), mentor_shares_startup_with_person(uuid),
  founder_shares_startup_with_person(uuid), can_see_cohort(uuid)
TO aic_app;
