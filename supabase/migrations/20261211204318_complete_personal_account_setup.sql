ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS account_type text
  CHECK(account_type IN ('dj','manager','tour_manager','agent'));
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS setup_completed_at timestamptz;
-- Existing teams keep their access; new accounts must finish personal setup.
UPDATE public.profiles p SET setup_completed_at=now()
  WHERE setup_completed_at IS NULL AND EXISTS(SELECT 1 FROM public.organisation_members m WHERE m.user_id=p.id);
DROP FUNCTION IF EXISTS public.complete_account_setup(text,text,text,text,text,text,uuid);
DROP FUNCTION IF EXISTS public.complete_account_setup(text, text, text, text, text, text, text, uuid);

CREATE OR REPLACE FUNCTION public.complete_account_setup(
  p_name text,
  p_artist_name text,
  p_action text,
  p_organisation_name text,
  p_account_type text,
  p_airport text,
  p_currency text,
  p_invite_ref text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  uid uuid := auth.uid();
  org_id uuid;
  invitation public.organisation_invites%ROWTYPE;
  email text;
  artist_label text;
  airport_iata text;
  invite_ref text := trim(coalesce(p_invite_ref, ''));
BEGIN
  IF uid IS NULL OR NOT EXISTS (SELECT 1 FROM auth.users WHERE id=uid AND email_confirmed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Verify your email before completing setup';
  END IF;
  IF length(trim(coalesce(p_name,''))) = 0 THEN RAISE EXCEPTION 'Enter your name'; END IF;

  artist_label := coalesce(nullif(trim(p_artist_name), ''), trim(p_name));
  airport_iata := nullif(upper(trim(coalesce(p_airport, ''))), '');

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(uid::text, 0));
  SELECT organisation_id INTO org_id FROM public.organisation_members
    WHERE user_id=uid ORDER BY created_at LIMIT 1;
  IF p_account_type IS NULL OR p_account_type NOT IN ('dj','manager','tour_manager','agent') THEN RAISE EXCEPTION 'Choose your job type'; END IF;
  IF org_id IS NOT NULL THEN
    INSERT INTO public.profiles(id,display_name,email_address,account_type,setup_completed_at)
      SELECT uid,trim(p_name),u.email,p_account_type,now() FROM auth.users u WHERE u.id=uid
      ON CONFLICT(id) DO UPDATE SET display_name=EXCLUDED.display_name,account_type=EXCLUDED.account_type,setup_completed_at=EXCLUDED.setup_completed_at;
    RETURN org_id;
  END IF;

  IF p_action = 'create' THEN
    IF length(trim(coalesce(p_organisation_name,''))) = 0 THEN RAISE EXCEPTION 'Enter an organisation name'; END IF;
    IF p_account_type NOT IN ('dj','manager','tour_manager','agent') THEN RAISE EXCEPTION 'Choose an account type'; END IF;
    IF p_currency !~ '^[A-Z]{3}$' THEN RAISE EXCEPTION 'Choose a valid currency'; END IF;
    IF airport_iata IS NOT NULL AND airport_iata !~ '^[A-Z]{3}$' THEN
      RAISE EXCEPTION 'Enter a valid 3-letter airport code';
    END IF;
    INSERT INTO public.organisations(organisation_name,created_by_user_id)
      VALUES(trim(p_organisation_name),uid) RETURNING id INTO org_id;
    INSERT INTO public.organisation_members(organisation_id,user_id,member_role) VALUES(org_id,uid,'owner');
    INSERT INTO public.organisation_settings(organisation_id,account_type,home_airport_iata,base_currency_code)
      VALUES(org_id,p_account_type,airport_iata,p_currency);
    INSERT INTO public.user_preferences(organisation_id,user_id,artist_name)
      VALUES(org_id,uid,artist_label)
      ON CONFLICT (organisation_id,user_id) DO UPDATE SET artist_name = EXCLUDED.artist_name;
    INSERT INTO public.artists(organisation_id,display_name,is_default)
      VALUES(org_id,artist_label,true);
  ELSIF p_action = 'join' THEN
    org_id := public.accept_organisation_invite_v2(invite_ref);
    INSERT INTO public.user_preferences(organisation_id,user_id,artist_name)
      VALUES(org_id,uid,artist_label) ON CONFLICT(organisation_id,user_id) DO NOTHING;
  ELSE RAISE EXCEPTION 'Choose create or join';
  END IF;

  INSERT INTO public.profiles(id,display_name,email_address,account_type,setup_completed_at)
    SELECT uid,trim(p_name),u.email,p_account_type,now() FROM auth.users u WHERE u.id=uid
    ON CONFLICT(id) DO UPDATE SET display_name=EXCLUDED.display_name,account_type=EXCLUDED.account_type,setup_completed_at=EXCLUDED.setup_completed_at;
  RETURN org_id;
END;
$$;

REVOKE ALL ON FUNCTION public.complete_account_setup(text,text,text,text,text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.complete_account_setup(text,text,text,text,text,text,text,text) TO authenticated;
REVOKE ALL ON FUNCTION public.complete_account_setup(text,text,text,text,text,text,text,text) FROM anon;