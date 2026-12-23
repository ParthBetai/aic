-- 0003_mentoring: assignments end on their last day, session and stage history the app cannot skip,
-- clash checks across startups, notification recipients, and one definition of every session count.

-- 1. An assignment is live until its last day ends in India, whether or not anyone pressed "End".
CREATE FUNCTION assignment_is_live(p_status text, p_ends_on date) RETURNS boolean
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT p_status = 'active' AND p_ends_on >= (now() AT TIME ZONE 'Asia/Kolkata')::date;
$$;

CREATE OR REPLACE FUNCTION mentor_has_active_assignment(p_startup_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.mentor_assignments ma
    WHERE ma.startup_id = p_startup_id
      AND ma.mentor_id = public.app_uid()
      AND public.assignment_is_live(ma.status, ma.ends_on)
  );
$$;

CREATE OR REPLACE FUNCTION mentor_is_active_anchor(p_startup_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.mentor_assignments ma
    WHERE ma.startup_id = p_startup_id
      AND ma.mentor_id = public.app_uid()
      AND ma.kind = 'anchor'
      AND public.assignment_is_live(ma.status, ma.ends_on)
  );
$$;

CREATE OR REPLACE FUNCTION mentor_owns_active_assignment(p_assignment_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.mentor_assignments ma
    WHERE ma.id = p_assignment_id
      AND ma.mentor_id = public.app_uid()
      AND public.assignment_is_live(ma.status, ma.ends_on)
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
      AND public.assignment_is_live(ma.status, ma.ends_on)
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
        AND ma.status IN ('active', 'ended')
        AND COALESCE(ma.ended_at, (ma.ends_on + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')
            + INTERVAL '30 days' > now()
    );
$$;

CREATE OR REPLACE FUNCTION founder_sees_mentor(p_mentor_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.mentor_assignments ma
    JOIN public.startup_members sm ON sm.startup_id = ma.startup_id
    WHERE ma.mentor_id = p_mentor_id
      AND public.assignment_is_live(ma.status, ma.ends_on)
      AND sm.founder_id = public.app_uid()
  );
$$;

CREATE OR REPLACE FUNCTION mentor_shares_startup_with_person(p_person_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.mentor_assignments ma
    JOIN public.startups s ON s.id = ma.startup_id
    LEFT JOIN public.startup_members sm ON sm.startup_id = ma.startup_id
    WHERE ma.mentor_id = public.app_uid()
      AND public.assignment_is_live(ma.status, ma.ends_on)
      AND p_person_id IN (sm.founder_id, s.portfolio_manager_id)
  );
$$;

CREATE OR REPLACE FUNCTION founder_shares_startup_with_person(p_person_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.startup_members me
    JOIN public.startups s ON s.id = me.startup_id
    LEFT JOIN public.startup_members sm ON sm.startup_id = me.startup_id
    LEFT JOIN public.mentor_assignments ma
      ON ma.startup_id = me.startup_id AND public.assignment_is_live(ma.status, ma.ends_on)
    WHERE me.founder_id = public.app_uid()
      AND p_person_id IN (sm.founder_id, s.portfolio_manager_id, ma.mentor_id)
  );
$$;

-- 2. Assignment rules: only active mentors, and only live assignments count towards the limit of three.
CREATE UNIQUE INDEX uq_active_anchor_pair ON mentor_assignments(startup_id, mentor_id)
  WHERE kind = 'anchor' AND status = 'active';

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
      AND public.assignment_is_live(ma.status, ma.ends_on)
      AND ma.id <> NEW.id;

    IF v_active_anchors >= 3 AND public.assignment_is_live(NEW.status, NEW.ends_on) THEN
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

-- 3. Sessions.
ALTER TABLE sessions ADD COLUMN suggested_starts_at timestamptz;

CREATE OR REPLACE FUNCTION enforce_session_rules() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_assignment record;
  v_mentor_may_change text[] := ARRAY['status', 'suggested_starts_at', 'updated_at'];
BEGIN
  IF TG_OP = 'INSERT' OR NEW.starts_at IS DISTINCT FROM OLD.starts_at
     OR NEW.assignment_id IS DISTINCT FROM OLD.assignment_id THEN
    SELECT ma.status, ma.ends_on INTO v_assignment
    FROM public.mentor_assignments ma
    WHERE ma.id = NEW.assignment_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Not allowed to schedule for this startup' USING ERRCODE = '42501';
    END IF;
    IF v_assignment.status <> 'active' THEN
      RAISE EXCEPTION 'session_requires_active_assignment: Sessions can only be scheduled for active mentor assignments'
        USING ERRCODE = '23514';
    END IF;
    IF (NEW.starts_at AT TIME ZONE 'Asia/Kolkata')::date > v_assignment.ends_on THEN
      RAISE EXCEPTION 'session_after_assignment: A session cannot be later than the last day of the assignment'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF current_user = 'aic_app' AND public.app_role() = 'mentor' AND (
         to_jsonb(NEW) - v_mentor_may_change IS DISTINCT FROM to_jsonb(OLD) - v_mentor_may_change
         OR (NEW.status IS DISTINCT FROM OLD.status
             AND (OLD.status = 'cancelled' OR NEW.status NOT IN ('held', 'missed')))) THEN
      RAISE EXCEPTION 'Mentors can only record whether a session happened' USING ERRCODE = '42501';
    END IF;
    IF NEW.starts_at IS DISTINCT FROM OLD.starts_at AND OLD.status <> 'planned' THEN
      RAISE EXCEPTION 'session_not_planned: Only a planned session can be moved' USING ERRCODE = '23514';
    END IF;
    IF NEW.status IN ('held', 'missed') AND OLD.status NOT IN ('held', 'missed') AND NEW.starts_at > now() THEN
      RAISE EXCEPTION 'session_not_started: A session cannot be recorded before it starts' USING ERRCODE = '23514';
    END IF;
    -- A suggested time is answered by a move, an outcome or a cancellation.
    IF NEW.starts_at IS DISTINCT FROM OLD.starts_at OR NEW.status <> 'planned' THEN
      NEW.suggested_starts_at := NULL;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- Every move writes its own history row, so no code path can forget it.
CREATE FUNCTION record_session_move() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_reason text := NULLIF(trim(COALESCE(current_setting('app.change_reason', true), '')), '');
BEGIN
  IF NEW.starts_at IS DISTINCT FROM OLD.starts_at AND public.app_uid() IS NOT NULL THEN
    IF v_reason IS NULL THEN
      RAISE EXCEPTION 'move_requires_reason: Moving a session needs a reason' USING ERRCODE = '23514';
    END IF;
    INSERT INTO public.session_changes (session_id, old_starts_at, new_starts_at, changed_by, reason)
    VALUES (NEW.id, OLD.starts_at, NEW.starts_at, public.app_uid(), v_reason);
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_sessions_record_move AFTER UPDATE OF starts_at ON sessions
  FOR EACH ROW EXECUTE FUNCTION record_session_move();

CREATE FUNCTION record_stage_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF public.app_uid() IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.stage IS DISTINCT FROM OLD.stage) THEN
    INSERT INTO public.startup_stage_history (startup_id, from_stage, to_stage, changed_by)
    VALUES (NEW.id, CASE WHEN TG_OP = 'UPDATE' THEN OLD.stage END, NEW.stage, public.app_uid());
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_startups_record_stage AFTER INSERT OR UPDATE OF stage ON startups
  FOR EACH ROW EXECUTE FUNCTION record_stage_change();

-- 4. Clashes with startups a portfolio manager cannot see: says who is busy, never with whom or when.
CREATE FUNCTION session_clashes(p_assignment uuid, p_starts timestamptz, p_minutes integer, p_exclude uuid)
RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT COALESCE(array_agg(DISTINCT CASE WHEN other.mentor_id = mine.mentor_id THEN 'mentor' ELSE 'startup' END), '{}')
  FROM public.mentor_assignments mine
  JOIN public.mentor_assignments other
    ON other.mentor_id = mine.mentor_id OR other.startup_id = mine.startup_id
  JOIN public.sessions s ON s.assignment_id = other.id
  WHERE mine.id = p_assignment
    AND (public.is_admin() OR (public.is_pm() AND public.pm_manages_assignment(mine.id)))
    AND s.status = 'planned'
    AND s.id IS DISTINCT FROM p_exclude
    AND s.starts_at < p_starts + make_interval(mins => p_minutes)
    AND s.starts_at + make_interval(mins => s.duration_minutes) > p_starts;
$$;

-- 5. Who to tell about a session. Only aic_auth, which already reads addresses to send codes, may call it.
CREATE FUNCTION session_recipients(p_session uuid) RETURNS TABLE (person_id uuid, email text, language text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT DISTINCT p.id, ce.email, p.language
  FROM public.sessions s
  JOIN public.mentor_assignments ma ON ma.id = s.assignment_id
  JOIN public.startups st ON st.id = ma.startup_id
  LEFT JOIN public.startup_members sm ON sm.startup_id = st.id
  JOIN public.profiles p ON p.id IN (sm.founder_id, st.portfolio_manager_id)
    OR (p.id = ma.mentor_id AND public.assignment_is_live(ma.status, ma.ends_on))
  JOIN public.contact_emails ce ON ce.person_id = p.id
  WHERE s.id = p_session AND p.status = 'active';
$$;

-- 6. The one place every session count is defined. security_invoker keeps row level security in force.
CREATE VIEW session_facts WITH (security_invoker = true) AS
SELECT
  s.id, s.title, s.starts_at, s.duration_minutes, s.status, s.suggested_starts_at, s.assignment_id,
  st.id AS startup_id, st.name AS startup_name, st.cohort_id, c.name AS cohort_name, st.stage, st.vertical,
  ma.mentor_id, ma.kind AS assignment_kind,
  to_char(s.starts_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM') AS month,
  CASE
    WHEN s.status <> 'planned' THEN s.status
    WHEN s.starts_at + make_interval(mins => s.duration_minutes) > now() THEN 'to_come'
    ELSE 'needs_update'
  END AS outcome,
  s.status = 'held'
    AND s.starts_at + make_interval(mins => s.duration_minutes) + INTERVAL '48 hours' <= now()
    AND NOT EXISTS (
      SELECT 1 FROM session_notes n
      WHERE n.session_id = s.id
        AND trim(n.body) <> ''
        AND (n.nothing_to_follow_up OR EXISTS (SELECT 1 FROM next_actions a WHERE a.session_id = s.id))
    ) AS notes_overdue
FROM sessions s
JOIN mentor_assignments ma ON ma.id = s.assignment_id
JOIN startups st ON st.id = ma.startup_id
JOIN cohorts c ON c.id = st.cohort_id;

-- 7. Record changes that were not yet audited.
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['cohorts', 'startup_members', 'mentor_profiles', 'mentor_availability', 'session_changes'] LOOP
    EXECUTE format(
      'CREATE TRIGGER trg_%s_audit AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION audit_record_change()',
      tbl, tbl
    );
  END LOOP;
END
$$;

-- 8. Grants.
REVOKE ALL ON FUNCTION assignment_is_live(text, date), record_session_move(), record_stage_change(),
  session_clashes(uuid, timestamptz, integer, uuid), session_recipients(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION assignment_is_live(text, date), session_clashes(uuid, timestamptz, integer, uuid) TO aic_app;
GRANT EXECUTE ON FUNCTION session_recipients(uuid) TO aic_auth;
GRANT SELECT ON session_facts TO aic_app;
