-- Reverses 0003_mentoring, restoring the 0001 function bodies.
DROP VIEW session_facts;
DROP FUNCTION session_recipients(uuid);
DROP FUNCTION session_clashes(uuid, timestamptz, integer, uuid);
DROP TRIGGER trg_startups_record_stage ON startups;
DROP FUNCTION record_stage_change();
DROP TRIGGER trg_sessions_record_move ON sessions;
DROP FUNCTION record_session_move();
DROP TRIGGER trg_cohorts_audit ON cohorts;
DROP TRIGGER trg_startup_members_audit ON startup_members;
DROP TRIGGER trg_mentor_profiles_audit ON mentor_profiles;
DROP TRIGGER trg_mentor_availability_audit ON mentor_availability;
DROP TRIGGER trg_session_changes_audit ON session_changes;
DROP INDEX uq_active_anchor_pair;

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

CREATE OR REPLACE FUNCTION mentor_owns_active_assignment(p_assignment_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.mentor_assignments ma
    WHERE ma.id = p_assignment_id
      AND ma.mentor_id = public.app_uid()
      AND ma.status = 'active'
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

ALTER TABLE sessions DROP COLUMN suggested_starts_at;
DROP FUNCTION assignment_is_live(text, date);
DELETE FROM schema_migrations WHERE version = '0003_mentoring';
