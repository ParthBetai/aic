-- One person may repeat a costly action only so often. The sign-in role already counts attempts in this table.
CREATE FUNCTION take_attempt(p_kind text, p_most integer, p_within interval) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  INSERT INTO public.auth_rate_limits AS a (bucket_key, count, window_started_at)
  VALUES (p_kind || ':' || public.app_uid(), 1, now())
  ON CONFLICT (bucket_key) DO UPDATE SET
    count = CASE WHEN a.window_started_at + p_within <= now() THEN 1 ELSE a.count + 1 END,
    window_started_at = CASE WHEN a.window_started_at + p_within <= now() THEN now() ELSE a.window_started_at END
  RETURNING count <= p_most;
$$;

REVOKE ALL ON FUNCTION take_attempt(text, integer, interval) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION take_attempt(text, integer, interval) TO aic_app;
