DROP FUNCTION last_cohort_day(uuid);
DROP FUNCTION hold_request(uuid);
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
ALTER POLICY notices_delete ON notices USING (is_admin());
ALTER POLICY notices_update ON notices USING (is_admin()) WITH CHECK (is_admin());
ALTER POLICY consents_delete ON consents USING (is_admin());
ALTER POLICY consents_update ON consents USING (is_admin()) WITH CHECK (is_admin());
ALTER POLICY consents_insert ON consents WITH CHECK (is_admin() OR person_id = app_uid());
DELETE FROM schema_migrations WHERE version = '0009_corrections';
