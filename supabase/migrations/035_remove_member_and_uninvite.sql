-- Owners and admins can cancel an open invite or remove an admin/member.
-- The organisation owner cannot be removed from this screen.

CREATE OR REPLACE FUNCTION public.revoke_organisation_invite_v2(p_invite_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  invite public.organisation_invites%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication is required.';
  END IF;

  SELECT * INTO invite FROM public.organisation_invites WHERE id = p_invite_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That invite could not be found.';
  END IF;
  IF NOT public.v2_can_manage_organisation(invite.organisation_id) THEN
    RAISE EXCEPTION 'Only an owner or admin can cancel an invite.';
  END IF;
  IF invite.accepted_at IS NOT NULL THEN
    RAISE EXCEPTION 'That person has already joined.';
  END IF;
  IF invite.revoked_at IS NOT NULL THEN
    RETURN;
  END IF;

  UPDATE public.organisation_invites
  SET revoked_at = now()
  WHERE id = invite.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.remove_organisation_member_v2(
  p_organisation_id uuid,
  p_user_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  role text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication is required.';
  END IF;
  IF NOT public.v2_can_manage_organisation(p_organisation_id) THEN
    RAISE EXCEPTION 'Only an owner or admin can remove someone.';
  END IF;

  SELECT member_role INTO role
  FROM public.organisation_members
  WHERE organisation_id = p_organisation_id AND user_id = p_user_id;

  IF role IS NULL THEN
    RAISE EXCEPTION 'That person is not in this organisation.';
  END IF;
  IF role = 'owner' THEN
    RAISE EXCEPTION 'The owner cannot be removed.';
  END IF;

  DELETE FROM public.organisation_members
  WHERE organisation_id = p_organisation_id AND user_id = p_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.revoke_organisation_invite_v2(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.revoke_organisation_invite_v2(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.revoke_organisation_invite_v2(uuid) FROM anon;

REVOKE ALL ON FUNCTION public.remove_organisation_member_v2(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.remove_organisation_member_v2(uuid, uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.remove_organisation_member_v2(uuid, uuid) FROM anon;
