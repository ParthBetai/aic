-- 0004_reminders: when a wrap-up is late, and who may see or send a nudge about it.

-- 1. A session needs a wrap-up from its end until the mentor has answered "Did you meet?" and, if they met,
-- the notes and next actions are in. It is late after 48 hours. A suggested new time waits for AIC, not the mentor.
-- The dashboard's "notes overdue" keeps counting held sessions only.
CREATE OR REPLACE VIEW session_facts WITH (security_invoker = true) AS
SELECT
  s.id, s.title, s.starts_at, s.duration_minutes, s.status, s.suggested_starts_at, s.assignment_id,
  st.id AS startup_id, st.name AS startup_name, st.cohort_id, c.name AS cohort_name, st.stage, st.vertical,
  ma.mentor_id, ma.kind AS assignment_kind,
  to_char(s.starts_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM') AS month,
  CASE
    WHEN s.status <> 'planned' THEN s.status
    WHEN t.ends_at > now() THEN 'to_come'
    ELSE 'needs_update'
  END AS outcome,
  s.status = 'held' AND t.unwritten AND t.ends_at + INTERVAL '48 hours' <= now() AS notes_overdue,
  t.ends_at,
  w.needed AS needs_wrap_up,
  w.needed AND t.ends_at + INTERVAL '48 hours' <= now() AS wrap_up_late
FROM sessions s
JOIN mentor_assignments ma ON ma.id = s.assignment_id
JOIN startups st ON st.id = ma.startup_id
JOIN cohorts c ON c.id = st.cohort_id
CROSS JOIN LATERAL (
  SELECT s.starts_at + make_interval(mins => s.duration_minutes) AS ends_at,
    NOT EXISTS (
      SELECT 1 FROM session_notes n
      WHERE n.session_id = s.id
        AND trim(n.body) <> ''
        AND (n.nothing_to_follow_up OR EXISTS (SELECT 1 FROM next_actions a WHERE a.session_id = s.id))
    ) AS unwritten
) t
CROSS JOIN LATERAL (
  SELECT t.ends_at <= now() AND s.suggested_starts_at IS NULL
    AND (s.status = 'planned' OR (s.status = 'held' AND t.unwritten)) AS needed
) w;

-- 2. A portfolio manager may nudge the mentor of a session they manage, and see what was already sent.
DROP POLICY reminders_select ON reminders;
CREATE POLICY reminders_select ON reminders FOR SELECT USING (
  is_admin() OR recipient_id = app_uid() OR (is_pm() AND pm_manages_session(session_id))
);
DROP POLICY reminders_insert ON reminders;
CREATE POLICY reminders_insert ON reminders FOR INSERT WITH CHECK (
  is_admin() OR (is_pm() AND pm_manages_session(session_id) AND kind LIKE 'nudge:%')
);
