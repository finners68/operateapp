-- Short invite codes + RPCs for owners/managers to invite by email link or code.

ALTER TABLE public.organisation_invites
  ADD COLUMN IF NOT EXISTS invite_code text;

CREATE OR REPLACE FUNCTION public.generate_invite_code()
RETURNS text
LANGUAGE plpgsql
VOLATILE
SET search_path = ''
AS $$
DECLARE
  chars constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  result text := '';
  i int;
  tries int := 0;
BEGIN
  LOOP
    result := '';
    FOR i IN 1..8 LOOP
      result := result || substr(chars, 1 + floor(random() * length(chars))::int, 1);
    END LOOP;
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.organisation_invites
      WHERE upper(invite_code) = upper(result)
        AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now()
    );
    tries := tries + 1;
    IF tries > 25 THEN
      RAISE EXCEPTION 'Could not generate invite code';
    END IF;
  END LOOP;
  RETURN result;
END;
$$;

UPDATE public.organisation_invites
SET invite_code = public.generate_invite_code()
WHERE invite_code IS NULL;

CREATE OR REPLACE FUNCTION public.organisation_invites_set_code()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.invite_code IS NULL OR trim(NEW.invite_code) = '' THEN
    NEW.invite_code := public.generate_invite_code();
  ELSE
    NEW.invite_code := upper(trim(NEW.invite_code));
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS organisation_invites_set_code_tr ON public.organisation_invites;
CREATE TRIGGER organisation_invites_set_code_tr
  BEFORE INSERT ON public.organisation_invites
  FOR EACH ROW
  EXECUTE FUNCTION public.organisation_invites_set_code();

CREATE UNIQUE INDEX IF NOT EXISTS organisation_invites_active_code_idx
  ON public.organisation_invites (upper(invite_code))
  WHERE invite_code IS NOT NULL AND accepted_at IS NULL AND revoked_at IS NULL;

CREATE OR REPLACE FUNCTION public.create_organisation_invite_v2(
  p_organisation_id uuid,
  p_email text,
  p_role text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  row public.organisation_invites%ROWTYPE;
  role text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication is required.';
  END IF;
  IF NOT public.v2_can_manage_organisation(p_organisation_id) THEN
    RAISE EXCEPTION 'Only owners and managers can invite';
  END IF;
  role := CASE WHEN p_role IN ('manager', 'admin') THEN 'manager' ELSE 'crew' END;
  IF length(trim(coalesce(p_email, ''))) = 0 OR position('@' in trim(p_email)) = 0 THEN
    RAISE EXCEPTION 'Enter a valid email';
  END IF;

  INSERT INTO public.organisation_invites (
    organisation_id, email_address, invited_role, created_by_user_id
  )
  VALUES (p_organisation_id, lower(trim(p_email)), role, auth.uid())
  RETURNING * INTO row;

  RETURN jsonb_build_object(
    'invite_token', row.invite_token,
    'invite_code', row.invite_code,
    'email_address', row.email_address,
    'invited_role', row.invited_role,
    'expires_at', row.expires_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_organisation_invite_v2(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_organisation_invite_v2(uuid, text, text) TO authenticated;

DROP FUNCTION IF EXISTS public.accept_organisation_invite_v2(uuid);

CREATE OR REPLACE FUNCTION public.accept_organisation_invite_v2(
  p_invite_ref text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  matching_invite public.organisation_invites%ROWTYPE;
  current_email text;
  ref text := trim(coalesce(p_invite_ref, ''));
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication is required.';
  END IF;
  IF ref = '' THEN
    RAISE EXCEPTION 'Enter an invite link or code.';
  END IF;

  current_email := lower(COALESCE(auth.jwt() ->> 'email', ''));

  SELECT *
  INTO matching_invite
  FROM public.organisation_invites
  WHERE accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now()
    AND (
      invite_token::text = ref
      OR upper(invite_code) = upper(ref)
    )
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invite is invalid, expired, accepted, or revoked.';
  END IF;

  IF lower(matching_invite.email_address) <> current_email THEN
    RAISE EXCEPTION 'This invite was issued to a different email address.';
  END IF;

  INSERT INTO public.organisation_members (organisation_id, user_id, member_role)
  VALUES (matching_invite.organisation_id, auth.uid(), matching_invite.invited_role)
  ON CONFLICT (organisation_id, user_id)
  DO UPDATE SET member_role = EXCLUDED.member_role;

  UPDATE public.organisation_invites
  SET accepted_at = now(), accepted_by_user_id = auth.uid()
  WHERE id = matching_invite.id;

  RETURN matching_invite.organisation_id;
END;
$$;

REVOKE ALL ON FUNCTION public.accept_organisation_invite_v2(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.accept_organisation_invite_v2(text) TO authenticated;