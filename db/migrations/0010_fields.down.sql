CREATE OR REPLACE FUNCTION enforce_session_rules()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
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
$function$;
CREATE OR REPLACE FUNCTION enforce_mentor_assignment_rules()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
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

    IF (NEW.ends_on < (NEW.starts_on + INTERVAL '6 months' - INTERVAL '1 day')::date
        OR NEW.ends_on > (NEW.starts_on + INTERVAL '8 months')::date)
       AND NULLIF(trim(COALESCE(NEW.override_reason, '')), '') IS NULL THEN
      RAISE EXCEPTION 'anchor_duration_requires_override: Anchor assignments outside 6 to 8 months require a written override reason'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION enforce_specialist_request_permissions()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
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
$function$;
CREATE OR REPLACE FUNCTION has_phone_consent(p_person_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
$function$;
CREATE OR REPLACE FUNCTION mentor_invited_for_request(p_request_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.mentor_assignments ma
    WHERE ma.specialist_request_id = p_request_id
      AND ma.mentor_id = public.app_uid()
      AND ma.status IN ('invited', 'active', 'declined by mentor')
  );
$function$;
CREATE OR REPLACE FUNCTION pm_manages_person(p_person_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
$function$;
CREATE OR REPLACE FUNCTION mentor_owns_active_session(p_session_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.sessions ses
    JOIN public.mentor_assignments ma ON ma.id = ses.assignment_id
    WHERE ses.id = p_session_id
      AND ma.mentor_id = public.app_uid()
      AND public.assignment_is_live(ma.status, ma.ends_on)
  );
$function$;
CREATE OR REPLACE FUNCTION mentor_owns_active_assignment(p_assignment_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.mentor_assignments ma
    WHERE ma.id = p_assignment_id
      AND ma.mentor_id = public.app_uid()
      AND public.assignment_is_live(ma.status, ma.ends_on)
  );
$function$;
ALTER TABLE sessions DROP COLUMN suggested_at;
DROP TRIGGER trg_session_notes_fields ON session_notes;
DROP FUNCTION enforce_note_fields();
REVOKE UPDATE (revoked_at) ON auth_sessions FROM aic_app;
GRANT UPDATE ON auth_sessions TO aic_app;
ALTER POLICY session_changes_insert ON session_changes WITH CHECK ((is_admin() OR (is_pm() AND pm_manages_session(session_id))));
ALTER POLICY session_changes_update ON session_changes USING (is_admin()) WITH CHECK (is_admin());
ALTER POLICY session_changes_delete ON session_changes USING (is_admin());
ALTER POLICY startup_stage_history_insert ON startup_stage_history WITH CHECK ((is_admin() OR (is_pm() AND pm_manages_startup(startup_id))));
ALTER POLICY startup_stage_history_update ON startup_stage_history USING (is_admin()) WITH CHECK (is_admin());
ALTER POLICY startup_stage_history_delete ON startup_stage_history USING (is_admin());
ALTER POLICY profiles_delete ON profiles USING (is_admin());
ALTER POLICY audit_log_insert ON audit_log WITH CHECK ((is_admin() OR (actor_id = app_uid())));
ALTER POLICY auth_sessions_update ON auth_sessions USING ((is_admin() OR (person_id = app_uid()))) WITH CHECK ((is_admin() OR (person_id = app_uid())));
ALTER POLICY session_notes_insert ON session_notes WITH CHECK ((is_admin() OR (is_pm() AND pm_manages_session(session_id)) OR (is_mentor() AND mentor_owns_active_session(session_id) AND (author_id = app_uid()))));
ALTER POLICY session_note_conflicts_insert ON session_note_conflicts WITH CHECK ((is_admin() OR (is_pm() AND pm_manages_session(session_id)) OR (is_mentor() AND mentor_owns_active_session(session_id) AND (author_id = app_uid()))));
ALTER POLICY sessions_insert ON sessions WITH CHECK ((is_admin() OR (is_pm() AND pm_manages_assignment(assignment_id))));
ALTER POLICY data_requests_insert ON data_requests WITH CHECK ((is_admin() OR (person_id = app_uid())));
ALTER POLICY specialist_requests_insert ON specialist_requests WITH CHECK ((is_admin() OR (is_pm() AND pm_manages_startup(startup_id) AND (requested_by = app_uid())) OR (is_founder() AND founder_in_startup(startup_id) AND (requested_by = app_uid()) AND (status = 'submitted'::text))));
DELETE FROM schema_migrations WHERE version = '0010_fields';
