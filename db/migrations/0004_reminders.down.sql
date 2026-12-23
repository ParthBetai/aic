DROP POLICY reminders_insert ON reminders;
CREATE POLICY reminders_insert ON reminders FOR INSERT WITH CHECK (is_admin());
DROP POLICY reminders_select ON reminders;
CREATE POLICY reminders_select ON reminders FOR SELECT USING (is_admin() OR recipient_id = app_uid());

DROP VIEW session_facts;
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
REVOKE ALL ON session_facts FROM PUBLIC;
GRANT SELECT ON session_facts TO aic_app;

DELETE FROM schema_migrations WHERE version = '0004_reminders';
