-- Production access: every organisation requires a signed-in member.
DO $$
DECLARE p record;
BEGIN
  FOR p IN SELECT schemaname, tablename, policyname FROM pg_policies
    WHERE policyname LIKE 'dev_anon_%'
  LOOP
    EXECUTE format('DROP POLICY %I ON %I.%I', p.policyname, p.schemaname, p.tablename);
  END LOOP;
END $$;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
-- Membership changes go through the checked RPCs, including for owners.
REVOKE INSERT, UPDATE, DELETE ON public.organisation_members FROM authenticated;

CREATE OR REPLACE FUNCTION public.create_organisation_invite_v2(p_organisation_id uuid, p_email text, p_role text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE invitation public.organisation_invites%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication is required'; END IF;
  PERFORM 1 FROM public.organisations WHERE id=p_organisation_id FOR UPDATE;
  IF NOT public.v2_can_manage_organisation(p_organisation_id) THEN
    RAISE EXCEPTION 'Only owners and admins can invite';
  END IF;
  IF p_role IS NULL OR p_role NOT IN ('crew','member') THEN
    RAISE EXCEPTION 'Invited people start as members. Promote them after they join.';
  END IF;
  IF trim(coalesce(p_email,'')) !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
    RAISE EXCEPTION 'Enter a valid email';
  END IF;
  INSERT INTO public.organisation_invites(organisation_id,email_address,invited_role,created_by_user_id)
    VALUES(p_organisation_id,lower(trim(p_email)),'crew',auth.uid()) RETURNING * INTO invitation;
  RETURN jsonb_build_object('invite_token',invitation.invite_token,'invite_code',invitation.invite_code,
    'email_address',invitation.email_address,'invited_role',invitation.invited_role,'expires_at',invitation.expires_at);
END $$;

CREATE OR REPLACE FUNCTION public.accept_organisation_invite_v2(p_invite_ref text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE invitation public.organisation_invites%ROWTYPE; caller_email text;
BEGIN
  SELECT lower(email) INTO caller_email FROM auth.users WHERE id=auth.uid() AND email_confirmed_at IS NOT NULL;
  IF caller_email IS NULL THEN RAISE EXCEPTION 'Verify your email before joining'; END IF;
  SELECT * INTO invitation FROM public.organisation_invites
    WHERE accepted_at IS NULL AND revoked_at IS NULL AND expires_at>now()
      AND (invite_token::text=trim(p_invite_ref) OR upper(invite_code)=upper(trim(p_invite_ref)))
    FOR UPDATE;
  IF NOT FOUND OR lower(invitation.email_address) IS DISTINCT FROM caller_email THEN
    RAISE EXCEPTION 'Invitation is invalid, expired, or for a different email';
  END IF;
  INSERT INTO public.organisation_members(organisation_id,user_id,member_role)
    VALUES(invitation.organisation_id,auth.uid(),'crew') ON CONFLICT (organisation_id,user_id) DO NOTHING;
  UPDATE public.organisation_invites SET accepted_at=now(),accepted_by_user_id=auth.uid() WHERE id=invitation.id;
  RETURN invitation.organisation_id;
END $$;

CREATE OR REPLACE FUNCTION public.set_organisation_member_role(p_organisation_id uuid,p_user_id uuid,p_role text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE actor text; target text;
BEGIN
  IF auth.uid() IS NULL OR p_role IS NULL OR p_role NOT IN ('admin','member') THEN RAISE EXCEPTION 'Invalid request'; END IF;
  PERFORM 1 FROM public.organisations WHERE id=p_organisation_id FOR UPDATE;
  SELECT member_role INTO actor FROM public.organisation_members WHERE organisation_id=p_organisation_id AND user_id=auth.uid();
  IF actor IS NULL OR actor NOT IN ('owner','manager') THEN RAISE EXCEPTION 'Only owners and admins can manage roles'; END IF;
  SELECT member_role INTO target FROM public.organisation_members WHERE organisation_id=p_organisation_id AND user_id=p_user_id FOR UPDATE;
  IF target IS NULL OR target='owner' THEN RAISE EXCEPTION 'Member not found or role cannot be changed'; END IF;
  IF target='manager' AND p_role='member' AND actor<>'owner' THEN RAISE EXCEPTION 'Only the owner can remove admin access'; END IF;
  UPDATE public.organisation_members SET member_role=CASE p_role WHEN 'admin' THEN 'manager' ELSE 'crew' END
    WHERE organisation_id=p_organisation_id AND user_id=p_user_id;
END $$;

CREATE OR REPLACE FUNCTION public.remove_organisation_member_v2(p_organisation_id uuid,p_user_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE actor text; target text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication is required'; END IF;
  PERFORM 1 FROM public.organisations WHERE id=p_organisation_id FOR UPDATE;
  SELECT member_role INTO actor FROM public.organisation_members WHERE organisation_id=p_organisation_id AND user_id=auth.uid();
  IF actor IS NULL OR actor NOT IN ('owner','manager') THEN RAISE EXCEPTION 'Only owners and admins can remove people'; END IF;
  SELECT member_role INTO target FROM public.organisation_members WHERE organisation_id=p_organisation_id AND user_id=p_user_id FOR UPDATE;
  IF target IS NULL OR target='owner' THEN RAISE EXCEPTION 'The owner cannot be removed'; END IF;
  IF target='manager' AND actor<>'owner' THEN RAISE EXCEPTION 'Only the owner can remove an admin'; END IF;
  DELETE FROM public.organisation_members WHERE organisation_id=p_organisation_id AND user_id=p_user_id;
END $$;

-- A private, atomic daily usage counter. Clients cannot edit or reset it.
CREATE SCHEMA IF NOT EXISTS operate_private;
REVOKE ALL ON SCHEMA operate_private FROM PUBLIC,anon,authenticated;
CREATE TABLE IF NOT EXISTS operate_private.request_usage(
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL, day date NOT NULL, attempts integer NOT NULL CHECK(attempts>0),
  PRIMARY KEY(user_id,kind,day)
);
ALTER TABLE operate_private.request_usage ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.rate_ok(p_kind text,p_limit integer,p_window text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE cap integer; allowed boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN RETURN false; END IF;
  cap:=CASE p_kind WHEN 'scan_itinerary' THEN 40 WHEN 'automation' THEN 40 WHEN 'send_invite' THEN 20 ELSE 0 END;
  cap:=least(cap,coalesce(p_limit,0));
  IF cap<=0 OR p_window IS DISTINCT FROM '24 hours' THEN RETURN false; END IF;
  INSERT INTO operate_private.request_usage AS usage(user_id,kind,day,attempts)
    VALUES(auth.uid(),p_kind,(now() AT TIME ZONE 'UTC')::date,1)
    ON CONFLICT (user_id,kind,day) DO UPDATE SET attempts=usage.attempts+1 WHERE usage.attempts<cap
    RETURNING true INTO allowed;
  RETURN coalesce(allowed,false);
END $$;

-- SECURITY DEFINER helpers must not inherit the default public execute grant.
DO $$
DECLARE f record;
BEGIN
  FOR f IN SELECT p.oid::regprocedure AS signature FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.prosecdef
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon',f.signature);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated',f.signature);
  END LOOP;
END $$;
REVOKE EXECUTE ON FUNCTION public.handle_new_user_v2() FROM authenticated;
-- Fresh V2 installations never created the obsolete V1 trigger function.
DO $$ BEGIN
  IF to_regprocedure('public.handle_new_user()') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM authenticated;
  END IF;
END $$;
