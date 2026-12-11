-- 1. Flight status checks get their own daily allowance.
--    Before this, rate_ok refused every unknown kind, so flight lookups always failed.
CREATE OR REPLACE FUNCTION public.rate_ok(p_kind text,p_limit integer,p_window text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE cap integer; allowed boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN RETURN false; END IF;
  cap:=CASE p_kind WHEN 'scan_itinerary' THEN 40 WHEN 'automation' THEN 40 WHEN 'send_invite' THEN 20
    WHEN 'flight_status' THEN 200 ELSE 0 END;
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

-- 2. Tables, sequences and functions created later must not be open to signed-out visitors by default.
--    Row level security still applies, but anon should start with no access at all.
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM anon;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;

-- 3. Invite codes come from a cryptographically secure source instead of random().
--    gen_random_uuid() is secure; bytes 0-5 and 9-15 carry no fixed version bits.
--    32 symbols divide 256 evenly, so every symbol is equally likely.
CREATE OR REPLACE FUNCTION public.generate_invite_code()
RETURNS text LANGUAGE plpgsql VOLATILE SET search_path = '' AS $$
DECLARE
  chars constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  positions constant int[] := ARRAY[0,1,2,3,4,5,9,10,11,12,13,14,15];
  bytes bytea;
  result text;
  i int;
  tries int := 0;
BEGIN
  LOOP
    bytes := decode(replace(pg_catalog.gen_random_uuid()::text,'-',''),'hex');
    result := '';
    FOR i IN 1..8 LOOP
      result := result || substr(chars, 1 + (get_byte(bytes, positions[i]) % 32), 1);
    END LOOP;
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.organisation_invites
      WHERE upper(invite_code) = upper(result)
        AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now()
    );
    tries := tries + 1;
    IF tries > 25 THEN RAISE EXCEPTION 'Could not generate invite code'; END IF;
  END LOOP;
  RETURN result;
END $$;
