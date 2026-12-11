CREATE OR REPLACE FUNCTION public.complete_account_setup(
  p_name text, p_action text, p_organisation_name text,
  p_account_type text, p_airport text, p_currency text, p_invite_token uuid
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  uid uuid := auth.uid();
  org_id uuid;
  invitation public.organisation_invites%ROWTYPE;
  email text;
BEGIN
  IF uid IS NULL OR NOT EXISTS (SELECT 1 FROM auth.users WHERE id=uid AND email_confirmed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Verify your email before completing setup';
  END IF;
  IF length(trim(coalesce(p_name,''))) = 0 THEN RAISE EXCEPTION 'Enter your name'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(uid::text, 0));
  SELECT organisation_id INTO org_id FROM public.organisation_members
    WHERE user_id=uid ORDER BY created_at LIMIT 1;
  IF org_id IS NOT NULL THEN RETURN org_id; END IF;
  IF p_action = 'create' THEN
    IF length(trim(coalesce(p_organisation_name,''))) = 0 THEN RAISE EXCEPTION 'Enter an organisation name'; END IF;
    IF p_account_type NOT IN ('dj','manager','tour_manager','agent') THEN RAISE EXCEPTION 'Choose an account type'; END IF;
    IF p_airport !~ '^[A-Z]{3}$' OR p_currency !~ '^[A-Z]{3}$' THEN RAISE EXCEPTION 'Enter a valid airport and currency code'; END IF;
    INSERT INTO public.organisations(organisation_name,created_by_user_id)
      VALUES(trim(p_organisation_name),uid) RETURNING id INTO org_id;
    INSERT INTO public.organisation_members(organisation_id,user_id,member_role) VALUES(org_id,uid,'owner');
    INSERT INTO public.organisation_settings(organisation_id,account_type,home_airport_iata,base_currency_code)
      VALUES(org_id,p_account_type,p_airport,p_currency);
  ELSIF p_action = 'join' THEN
    SELECT lower(email_address) INTO email FROM public.profiles WHERE id=uid;
    SELECT * INTO invitation FROM public.organisation_invites
      WHERE invite_token=p_invite_token AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at>now()
      FOR UPDATE;
    IF NOT FOUND OR lower(invitation.email_address) IS DISTINCT FROM email THEN
      RAISE EXCEPTION 'Invitation is invalid, expired, or for a different email';
    END IF;
    org_id := invitation.organisation_id;
    INSERT INTO public.organisation_members(organisation_id,user_id,member_role) VALUES(org_id,uid,'crew');
    UPDATE public.organisation_invites SET accepted_at=now(), accepted_by_user_id=uid WHERE id=invitation.id;
  ELSE RAISE EXCEPTION 'Choose create or join';
  END IF;
  UPDATE public.profiles SET display_name=trim(p_name) WHERE id=uid;
  RETURN org_id;
END;
$$;
REVOKE ALL ON FUNCTION public.complete_account_setup(text,text,text,text,text,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.complete_account_setup(text,text,text,text,text,text,uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.complete_account_setup(text,text,text,text,text,text,uuid) FROM anon;
