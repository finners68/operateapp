-- Store admin/member using the existing manager/crew values so existing RLS
-- and clients continue to recognize their access levels.
CREATE OR REPLACE FUNCTION public.set_organisation_member_role(
  p_organisation_id uuid,
  p_user_id uuid,
  p_role text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor_role text;
  current_role text;
  target_role text;
BEGIN
  IF auth.uid() IS NULL OR p_role NOT IN ('admin', 'member') THEN
    RAISE EXCEPTION 'Invalid request';
  END IF;

  SELECT member_role INTO actor_role
  FROM public.organisation_members
  WHERE organisation_id = p_organisation_id AND user_id = auth.uid();

  IF actor_role NOT IN ('owner', 'manager') OR actor_role IS NULL THEN
    RAISE EXCEPTION 'Only owners and admins can manage roles';
  END IF;

  SELECT member_role INTO current_role
  FROM public.organisation_members
  WHERE organisation_id = p_organisation_id AND user_id = p_user_id
  FOR UPDATE;

  IF current_role IS NULL OR current_role = 'owner' THEN
    RAISE EXCEPTION 'Member not found or role cannot be changed';
  END IF;

  target_role := CASE p_role WHEN 'admin' THEN 'manager' ELSE 'crew' END;
  IF current_role = 'manager' AND target_role = 'crew' AND actor_role <> 'owner' THEN
    RAISE EXCEPTION 'Only an owner can remove admin access';
  END IF;

  UPDATE public.organisation_members
  SET member_role = target_role
  WHERE organisation_id = p_organisation_id AND user_id = p_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.set_organisation_member_role(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_organisation_member_role(uuid, uuid, text) TO authenticated;
