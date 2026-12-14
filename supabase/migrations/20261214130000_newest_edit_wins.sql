-- "Newest wins" sync: each item remembers when a person last edited it.
-- client_edited_at is set only by claim_edits below, never by triggers, so
-- automatic server-side updates (like the venue name copied onto shows)
-- can't be mistaken for someone's edit.
ALTER TABLE public.shows        ADD COLUMN IF NOT EXISTS client_edited_at timestamptz;
ALTER TABLE public.ideas        ADD COLUMN IF NOT EXISTS client_edited_at timestamptz;
ALTER TABLE public.notes        ADD COLUMN IF NOT EXISTS client_edited_at timestamptz;
ALTER TABLE public.note_folders ADD COLUMN IF NOT EXISTS client_edited_at timestamptz;
ALTER TABLE public.invoices     ADD COLUMN IF NOT EXISTS client_edited_at timestamptz;
ALTER TABLE public.contacts     ADD COLUMN IF NOT EXISTS client_edited_at timestamptz;
ALTER TABLE public.tours        ADD COLUMN IF NOT EXISTS client_edited_at timestamptz;
ALTER TABLE public.journeys     ADD COLUMN IF NOT EXISTS client_edited_at timestamptz;

-- Called by the app just before it saves. For each edited item it is given
-- (table, id, when the person edited it):
--   * the server copy was edited more recently -> reported back as a conflict,
--     and the app keeps the server copy instead of saving its own
--   * otherwise the edit time is recorded and the app goes ahead and saves
--   * the item doesn't exist yet -> reported as new, so the app can record
--     its edit time once the save has created it
-- Runs with the caller's own permissions, so row level security still decides
-- which rows they can see and change.
CREATE OR REPLACE FUNCTION public.claim_edits(p_items jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  item jsonb;
  t text;
  rid uuid;
  ts timestamptz;
  cur timestamptz;
  n integer;
  conflicts jsonb := '[]'::jsonb;
  missing jsonb := '[]'::jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not signed in'; END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN RAISE EXCEPTION 'items must be an array'; END IF;
  IF jsonb_array_length(p_items) > 500 THEN RAISE EXCEPTION 'too many items'; END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    t := item->>'table';
    IF t IS NULL OR t NOT IN ('shows','ideas','notes','note_folders','invoices','contacts','tours','journeys') THEN CONTINUE; END IF;
    IF coalesce(item->>'id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN CONTINUE; END IF;
    rid := (item->>'id')::uuid;
    BEGIN
      ts := (item->>'edited_at')::timestamptz;
    EXCEPTION WHEN others THEN
      CONTINUE;
    END;
    IF ts IS NULL THEN CONTINUE; END IF;
    -- A device whose clock runs fast must not win every future conflict.
    ts := least(ts, now() + interval '5 minutes');
    EXECUTE format('SELECT client_edited_at FROM public.%I WHERE id = $1 FOR UPDATE', t) INTO cur USING rid;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n = 0 THEN
      missing := missing || jsonb_build_object('table', t, 'id', rid);
      CONTINUE;
    END IF;
    IF cur IS NOT NULL AND cur > ts THEN
      conflicts := conflicts || jsonb_build_object('table', t, 'id', rid, 'server_edited_at', cur);
    ELSE
      EXECUTE format('UPDATE public.%I SET client_edited_at = $2 WHERE id = $1', t) USING rid, ts;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('conflicts', conflicts, 'missing', missing);
END $$;
REVOKE EXECUTE ON FUNCTION public.claim_edits(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_edits(jsonb) TO authenticated;
