-- 0009_corrections: what a review of every rule against the brief found.

-- 1. Each person changes only their own choices, and a notice stays the way people read it. The clean-up job is not bound by this.
ALTER POLICY consents_insert ON consents WITH CHECK (person_id = app_uid());
ALTER POLICY consents_update ON consents USING (false) WITH CHECK (false);
ALTER POLICY consents_delete ON consents USING (false);
ALTER POLICY notices_update ON notices USING (false) WITH CHECK (false);
ALTER POLICY notices_delete ON notices USING (false);

-- 2. The last day counts: six months from 1 January end on 30 June, not on 1 July.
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

    IF (NEW.ends_on < (NEW.starts_on + INTERVAL '6 months' - INTERVAL '1 day')::date
        OR NEW.ends_on > (NEW.starts_on + INTERVAL '8 months')::date)
       AND NULLIF(trim(COALESCE(NEW.override_reason, '')), '') IS NULL THEN
      RAISE EXCEPTION 'anchor_duration_requires_override: Anchor assignments outside 6 to 8 months require a written override reason'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 3. Taken before a mentor answers, so that a yes and a change of mentor at the same moment wait for each other.
CREATE FUNCTION hold_request(p_assignment uuid) RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT 1 FROM public.specialist_requests r
  WHERE r.id = (SELECT ma.specialist_request_id FROM public.mentor_assignments ma
                WHERE ma.id = p_assignment AND ma.mentor_id = public.app_uid())
  FOR UPDATE;
$$;

-- 4. Everyone who appears in a startup's records is told how long those are kept, also when they no longer see the startup.
CREATE FUNCTION last_cohort_day(p_person uuid) RETURNS date
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT max(c.ends_on) FROM public.cohorts c JOIN public.startups s ON s.cohort_id = c.id
  WHERE (p_person = public.app_uid() OR public.is_admin()) AND (
    s.portfolio_manager_id = p_person
    OR EXISTS (SELECT 1 FROM public.startup_members m WHERE m.startup_id = s.id AND m.founder_id = p_person)
    OR EXISTS (SELECT 1 FROM public.specialist_requests r WHERE r.startup_id = s.id AND r.requested_by = p_person)
    OR EXISTS (SELECT 1 FROM public.mentor_assignments ma WHERE ma.startup_id = s.id AND (
      ma.mentor_id = p_person OR EXISTS (SELECT 1 FROM public.sessions x WHERE x.assignment_id = ma.id AND (
        x.scheduled_by = p_person
        OR EXISTS (SELECT 1 FROM public.session_notes n WHERE n.session_id = x.id AND n.author_id = p_person)
        OR EXISTS (SELECT 1 FROM public.next_actions a WHERE a.session_id = x.id AND a.owner_id = p_person)))))
  );
$$;

REVOKE ALL ON FUNCTION hold_request(uuid), last_cohort_day(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION hold_request(uuid), last_cohort_day(uuid) TO aic_app;
