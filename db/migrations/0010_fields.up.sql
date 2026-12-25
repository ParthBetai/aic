-- 0010_fields: the database holds the fields too, not only the records, and says who wrote what.

-- 1. A mentor who is assigned to the same startup again gets their own earlier sessions and open actions back.
CREATE OR REPLACE FUNCTION mentor_owns_active_assignment(p_assignment_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.mentor_assignments ma
    WHERE ma.id = p_assignment_id AND ma.mentor_id = public.app_uid()
      AND ma.status IN ('active', 'ended') AND public.mentor_has_active_assignment(ma.startup_id)
  );
$$;
CREATE OR REPLACE FUNCTION mentor_owns_active_session(p_session_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.sessions ses
    WHERE ses.id = p_session_id AND public.mentor_owns_active_assignment(ses.assignment_id)
  );
$$;

-- 2. Phone numbers and requests for help close on the last day too, whether or not anyone pressed End.
CREATE OR REPLACE FUNCTION pm_manages_person(p_person_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.startup_members sm JOIN public.startups s ON s.id = sm.startup_id
    WHERE sm.founder_id = p_person_id AND s.portfolio_manager_id = public.app_uid()
  ) OR EXISTS (
    SELECT 1 FROM public.mentor_assignments ma JOIN public.startups s ON s.id = ma.startup_id
    WHERE ma.mentor_id = p_person_id AND s.portfolio_manager_id = public.app_uid()
      AND (ma.status = 'invited' OR public.assignment_is_live(ma.status, ma.ends_on))
  );
$$;
CREATE OR REPLACE FUNCTION mentor_invited_for_request(p_request_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.mentor_assignments ma
    WHERE ma.specialist_request_id = p_request_id AND ma.mentor_id = public.app_uid()
      AND (ma.status = 'invited' OR public.assignment_is_live(ma.status, ma.ends_on))
  );
$$;
-- Whether someone agreed is told only to those who may then see the number.
CREATE OR REPLACE FUNCTION has_phone_consent(p_person_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT (public.is_admin() OR p_person_id = public.app_uid() OR public.pm_manages_person(p_person_id)) AND COALESCE(
    (
      SELECT c.choice = 'granted' AND p.status <> 'closed'
      FROM public.consents c JOIN public.profiles p ON p.id = c.person_id
      WHERE c.person_id = p_person_id AND c.purpose = 'phone_reminders'
      ORDER BY c.recorded_at DESC, c.created_at DESC
      LIMIT 1
    ),
    false
  );
$$;

-- 3. History is written by the triggers alone. They run as the owner, so these rules do not stop them.
ALTER POLICY session_changes_insert ON session_changes WITH CHECK (false);
ALTER POLICY session_changes_update ON session_changes USING (false) WITH CHECK (false);
ALTER POLICY session_changes_delete ON session_changes USING (false);
ALTER POLICY startup_stage_history_insert ON startup_stage_history WITH CHECK (false);
ALTER POLICY startup_stage_history_update ON startup_stage_history USING (false) WITH CHECK (false);
ALTER POLICY startup_stage_history_delete ON startup_stage_history USING (false);

-- 4. Nobody signs with another person's name, and nobody who appears in the log can be removed from it.
ALTER POLICY audit_log_insert ON audit_log WITH CHECK (actor_id = app_uid());
ALTER POLICY profiles_delete ON profiles USING (false);
ALTER POLICY session_notes_insert ON session_notes WITH CHECK (
  is_admin() OR (author_id = app_uid() AND ((is_pm() AND pm_manages_session(session_id)) OR (is_mentor() AND mentor_owns_active_session(session_id)))));
ALTER POLICY session_note_conflicts_insert ON session_note_conflicts WITH CHECK (
  is_admin() OR (author_id = app_uid() AND ((is_pm() AND pm_manages_session(session_id)) OR (is_mentor() AND mentor_owns_active_session(session_id)))));
ALTER POLICY sessions_insert ON sessions WITH CHECK (
  is_admin() OR (is_pm() AND pm_manages_assignment(assignment_id) AND scheduled_by = app_uid() AND status = 'planned'));
ALTER POLICY data_requests_insert ON data_requests WITH CHECK (
  is_admin() OR (person_id = app_uid() AND status = 'open' AND handled_by IS NULL AND closed_at IS NULL
                 AND due_on <= (now() AT TIME ZONE 'Asia/Kolkata')::date + 30));
-- A request starts undecided, whoever asks.
ALTER POLICY specialist_requests_insert ON specialist_requests WITH CHECK (
  is_admin() OR (requested_by = app_uid() AND ((is_pm() AND pm_manages_startup(startup_id)) OR (is_founder() AND founder_in_startup(startup_id)))
                 AND status = 'submitted' AND proposed_mentor_id IS NULL AND decided_by IS NULL AND decided_at IS NULL AND decline_reason IS NULL));

-- The author changes only when the mentor writes in notes someone else began. The rest never does.
CREATE FUNCTION enforce_note_fields() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF current_user = 'aic_app' AND (
       NEW.session_id IS DISTINCT FROM OLD.session_id OR NEW.recorded_at IS DISTINCT FROM OLD.recorded_at
       OR (NEW.author_id IS DISTINCT FROM OLD.author_id AND NOT (public.is_mentor() AND NEW.author_id = public.app_uid()))) THEN
    RAISE EXCEPTION 'Notes keep their session, their date and who wrote them' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_session_notes_fields BEFORE UPDATE ON session_notes FOR EACH ROW EXECUTE FUNCTION enforce_note_fields();

-- 5. A sign-in can be ended here and never brought back. Everything else about it belongs to aic_auth.
REVOKE UPDATE ON auth_sessions FROM aic_app;
GRANT UPDATE (revoked_at) ON auth_sessions TO aic_app;
ALTER POLICY auth_sessions_update ON auth_sessions WITH CHECK ((is_admin() OR person_id = app_uid()) AND revoked_at IS NOT NULL);

-- 6. A decided request stays decided. Only an admin opens one again.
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
         OR NEW.status NOT IN ('submitted', 'mentor proposed', 'withdrawn')
         OR OLD.status IN ('declined', 'withdrawn')
         OR EXISTS (SELECT 1 FROM public.mentor_assignments ma
                    WHERE ma.specialist_request_id = OLD.id AND ma.status IN ('active', 'ended')) THEN
        RAISE EXCEPTION 'Portfolio managers cannot approve or decline specialist requests' USING ERRCODE = '42501';
      END IF;
    ELSIF v_role IS DISTINCT FROM 'admin' THEN
      RAISE EXCEPTION 'Not allowed to update specialist requests' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

-- 7. A mentor who accepts changes nothing but the answer, and eight months end on their last day too.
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
       OR NEW.invited_at IS DISTINCT FROM OLD.invited_at
       OR NEW.ended_at IS DISTINCT FROM OLD.ended_at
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
        OR NEW.ends_on > (NEW.starts_on + INTERVAL '8 months' - INTERVAL '1 day')::date)
       AND NULLIF(trim(COALESCE(NEW.override_reason, '')), '') IS NULL THEN
      RAISE EXCEPTION 'anchor_duration_requires_override: Anchor assignments outside 6 to 8 months require a written override reason'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

-- 8. A session keeps its mentor and who scheduled it, and a suggested time keeps the moment it was made.
ALTER TABLE sessions ADD COLUMN suggested_at timestamptz;
UPDATE sessions SET suggested_at = updated_at WHERE suggested_starts_at IS NOT NULL;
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
    IF current_user = 'aic_app' AND (NEW.assignment_id IS DISTINCT FROM OLD.assignment_id
                                     OR NEW.scheduled_by IS DISTINCT FROM OLD.scheduled_by) THEN
      RAISE EXCEPTION 'A session stays with its mentor and with who scheduled it' USING ERRCODE = '42501';
    END IF;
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
    -- How long a suggestion has waited. Other changes to the session do not start it again.
    IF NEW.suggested_starts_at IS DISTINCT FROM OLD.suggested_starts_at THEN
      NEW.suggested_at := CASE WHEN NEW.suggested_starts_at IS NOT NULL THEN now() END;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;
