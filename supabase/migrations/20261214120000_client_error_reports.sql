-- Error reports from the app, so failures on people's devices reach us.
-- Stored in the private schema: users can add reports through the function
-- below but can never read or change any, theirs or anyone else's.
CREATE TABLE IF NOT EXISTS operate_private.client_errors (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  kind text NOT NULL,
  message text NOT NULL,
  location text,
  screen text,
  app_version text,
  user_agent text
);
CREATE INDEX IF NOT EXISTS client_errors_created_idx ON operate_private.client_errors (created_at DESC);
ALTER TABLE operate_private.client_errors ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON operate_private.client_errors FROM PUBLIC, anon, authenticated;

-- Allow 100 reports per user per day.
CREATE OR REPLACE FUNCTION public.rate_ok(p_kind text,p_limit integer,p_window text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE cap integer; allowed boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN RETURN false; END IF;
  cap:=CASE p_kind WHEN 'scan_itinerary' THEN 40 WHEN 'automation' THEN 40 WHEN 'send_invite' THEN 20
    WHEN 'flight_status' THEN 200 WHEN 'client_error' THEN 100 ELSE 0 END;
  cap:=least(cap,coalesce(p_limit,0));
  IF cap<=0 OR p_window IS DISTINCT FROM '24 hours' THEN RETURN false; END IF;
  INSERT INTO operate_private.request_usage AS usage(user_id,kind,day,attempts)
    VALUES(auth.uid(),p_kind,(now() AT TIME ZONE 'UTC')::date,1)
    ON CONFLICT (user_id,kind,day) DO UPDATE SET attempts=usage.attempts+1 WHERE usage.attempts<cap
    RETURNING true INTO allowed;
  RETURN coalesce(allowed,false);
END $$;
REVOKE EXECUTE ON FUNCTION public.rate_ok(text,integer,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rate_ok(text,integer,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.report_client_error(
  p_kind text, p_message text, p_location text, p_screen text, p_app_version text, p_user_agent text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN false; END IF;
  IF NOT public.rate_ok('client_error', 100, '24 hours') THEN RETURN false; END IF;
  INSERT INTO operate_private.client_errors(user_id, kind, message, location, screen, app_version, user_agent)
  VALUES (
    auth.uid(),
    left(coalesce(p_kind, 'error'), 20),
    left(coalesce(p_message, ''), 500),
    left(p_location, 200),
    left(p_screen, 40),
    left(p_app_version, 40),
    left(p_user_agent, 200)
  );
  RETURN true;
END $$;
REVOKE EXECUTE ON FUNCTION public.report_client_error(text,text,text,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_client_error(text,text,text,text,text,text) TO authenticated;
