-- 0005_specialists: asking a specialist, and what each person may learn on the way.

-- 1. A mentor can accept only while AIC still wants them. Once another mentor is proposed, the old invitation is dead.
-- The agreed length counts from the day they accept.
CREATE FUNCTION enforce_specialist_answer() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF current_user = 'aic_app' AND public.app_role() = 'mentor' AND NEW.status = 'active' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.specialist_requests r
      WHERE r.id = NEW.specialist_request_id AND r.status = 'approved' AND r.proposed_mentor_id = NEW.mentor_id
    ) THEN
      RAISE EXCEPTION 'invitation_closed: This invitation is no longer open' USING ERRCODE = '23514';
    END IF;
    NEW.ends_on := (now() AT TIME ZONE 'Asia/Kolkata')::date + (OLD.ends_on - OLD.starts_on);
    NEW.starts_on := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  END IF;
  RETURN NEW;
END;
$$;

-- Named to run after trg_mentor_assignments_rules, which compares the dates the mentor sent.
CREATE TRIGGER trg_mentor_assignments_specialist_answer
  BEFORE UPDATE ON mentor_assignments
  FOR EACH ROW EXECUTE FUNCTION enforce_specialist_answer();

-- 2. Before accepting, a mentor learns the need, the stage and the vertical, and nothing that names the startup.
CREATE FUNCTION my_invitations()
RETURNS TABLE (assignment_id uuid, need text, stage text, vertical text, invited_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT ma.id, r.need, s.stage, s.vertical, ma.invited_at
  FROM public.mentor_assignments ma
  JOIN public.specialist_requests r ON r.id = ma.specialist_request_id
  JOIN public.startups s ON s.id = ma.startup_id
  WHERE public.is_mentor() AND ma.mentor_id = public.app_uid() AND ma.status = 'invited'
    AND r.status = 'approved' AND r.proposed_mentor_id = ma.mentor_id
  ORDER BY ma.invited_at;
$$;

-- 3. Staff choosing a mentor see how busy each one is across AIC, as two counts with no startup named.
CREATE FUNCTION mentor_workload() RETURNS TABLE (mentor_id uuid, startups_now integer, helped_before integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT ma.mentor_id,
         (count(DISTINCT ma.startup_id) FILTER (WHERE public.assignment_is_live(ma.status, ma.ends_on)))::int,
         (count(*) FILTER (WHERE ma.kind = 'specialist' AND ma.status IN ('active', 'ended')))::int
  FROM public.mentor_assignments ma
  WHERE public.is_admin() OR public.is_pm()
  GROUP BY ma.mentor_id;
$$;

-- 4. Who hears about a request, for the sign-in role only.
CREATE FUNCTION request_recipients(p_request uuid)
RETURNS TABLE (person_id uuid, email text, language text, role text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT DISTINCT p.id, ce.email, p.language, p.role
  FROM public.specialist_requests r
  JOIN public.startups s ON s.id = r.startup_id
  LEFT JOIN public.startup_members sm ON sm.startup_id = s.id
  JOIN public.profiles p ON p.id IN (sm.founder_id, s.portfolio_manager_id, r.proposed_mentor_id)
  JOIN public.contact_emails ce ON ce.person_id = p.id
  WHERE r.id = p_request AND p.status = 'active';
$$;

REVOKE ALL ON FUNCTION my_invitations(), mentor_workload(), request_recipients(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION my_invitations(), mentor_workload() TO aic_app;
GRANT EXECUTE ON FUNCTION request_recipients(uuid) TO aic_auth;
