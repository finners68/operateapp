-- Checked workspace commits. Table RLS is evaluated as the caller; a rejected
-- child write rolls back its parent and every preceding mutation in this RPC.
CREATE TABLE IF NOT EXISTS public.pending_show_imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  show_id uuid REFERENCES public.shows(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','ready','processing','applied','failed')),
  decision text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.pending_show_imports ENABLE ROW LEVEL SECURITY;
-- Revisions must advance even when a row is written twice in one transaction.
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$ BEGIN
  NEW.updated_at:=greatest(clock_timestamp(),OLD.updated_at+interval '1 microsecond');
  RETURN NEW;
END $$;
CREATE TABLE IF NOT EXISTS public.workspace_save_receipts (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  organisation_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  request_id uuid NOT NULL,
  request jsonb NOT NULL,
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, request_id)
);
ALTER TABLE public.workspace_save_receipts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS workspace_receipts_own ON public.workspace_save_receipts;
CREATE POLICY workspace_receipts_own ON public.workspace_save_receipts TO authenticated
  USING (user_id=(SELECT auth.uid()) AND public.v2_is_organisation_member(organisation_id))
  WITH CHECK (user_id=(SELECT auth.uid()) AND public.v2_is_organisation_member(organisation_id));
REVOKE ALL ON public.workspace_save_receipts FROM anon;
GRANT SELECT,INSERT,DELETE ON public.workspace_save_receipts TO authenticated;

CREATE OR REPLACE FUNCTION public.v2_workspace_predicate(p_filters jsonb)
RETURNS text LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE f jsonb; result text := 'true';
BEGIN
  IF jsonb_typeof(p_filters) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid filters'; END IF;
  FOR f IN SELECT value FROM jsonb_array_elements(p_filters) LOOP
    IF jsonb_array_length(f)<>3 OR f->>0 NOT IN ('eq','in') OR f->>1 !~ '^[a-z][a-z0-9_]*$' THEN RAISE EXCEPTION 'Invalid filter'; END IF;
    IF f->>0='in' THEN
      IF jsonb_typeof(f->2)<>'array' THEN RAISE EXCEPTION 'Invalid filter values'; END IF;
      result := result || format(' AND (to_jsonb(r)->%L) IN (SELECT value FROM jsonb_array_elements(%L::jsonb))',f->>1,(f->2)::text);
    ELSE
      result := result || format(' AND (to_jsonb(r)->%L) IS NOT DISTINCT FROM %L::jsonb',f->>1,(f->2)::text);
    END IF;
  END LOOP;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.v2_workspace_predicate(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.v2_workspace_predicate(jsonb) TO authenticated;

-- Finance writes already use privileged RPCs because direct invoice writes are
-- revoked. Hold their existing numbering/row locks while the invoker checks
-- revisions. This helper exposes no row data and grants no new write capability.
CREATE OR REPLACE FUNCTION public.lock_invoice_commit_v2(p_organisation_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$ BEGIN
  IF auth.uid() IS NULL OR NOT public.v2_can_manage_organisation(p_organisation_id) THEN
    RAISE EXCEPTION 'Only owners and admins can save invoices' USING ERRCODE='42501';
  END IF;
  PERFORM 1 FROM public.organisation_settings WHERE organisation_id=p_organisation_id FOR UPDATE;
  PERFORM 1 FROM public.invoices WHERE organisation_id=p_organisation_id ORDER BY id FOR UPDATE;
  PERFORM 1 FROM public.invoice_line_items WHERE organisation_id=p_organisation_id ORDER BY id FOR UPDATE;
END $$;
REVOKE ALL ON FUNCTION public.lock_invoice_commit_v2(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.lock_invoice_commit_v2(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.commit_organisation_changes_v2(
  p_organisation_id uuid, p_request_id uuid, p_checks jsonb, p_operations jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE
  allowed constant text[] := ARRAY['organisation_settings','organisation_billing_profiles','organisation_exchange_rates','user_preferences',
    'artists','tours','venues','shows','show_advances','show_financials','show_expenses','journeys','journey_flight_details',
    'journey_rail_details','journey_ground_details','journey_ferry_details','journey_coach_details','journey_passengers',
    'hotels','hotel_bookings','hotel_booking_shows','hotel_booking_rooms','schedule_items','checklist_items','contacts',
    'show_contacts','tour_contacts','journey_contacts','files','show_files','travel_tickets','packing_lists','packing_list_items',
    'itinerary_submissions','itinerary_submission_files','ideas','note_folders','notes','invoices','invoice_line_items'];
  item jsonb; expected jsonb; actual jsonb; row_data jsonb; saved jsonb; deleted jsonb; op jsonb;
  t text; predicate text; columns text; updates text; conflicts text; col text;
  write_key text; written_keys text[]:='{}'; allow_update boolean;
  results jsonb := '[]'; receipt public.workspace_save_receipts%ROWTYPE;
  request jsonb := jsonb_build_object('checks',p_checks,'operations',p_operations);
BEGIN
  IF auth.uid() IS NULL OR NOT public.v2_is_organisation_member(p_organisation_id) THEN RAISE EXCEPTION 'Organisation access is required' USING ERRCODE='42501'; END IF;
  IF p_request_id IS NULL OR jsonb_typeof(p_checks) IS DISTINCT FROM 'array' OR jsonb_typeof(p_operations) IS DISTINCT FROM 'array'
    OR jsonb_array_length(p_checks)>5000 OR jsonb_array_length(p_operations)>5000 THEN RAISE EXCEPTION 'Invalid workspace commit'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_organisation_id::text,0));
  SELECT * INTO receipt FROM public.workspace_save_receipts WHERE user_id=auth.uid() AND request_id=p_request_id;
  IF FOUND THEN
    IF receipt.organisation_id<>p_organisation_id OR receipt.request IS DISTINCT FROM request THEN RAISE EXCEPTION 'Request id was reused for a different save'; END IF;
    RETURN receipt.result;
  END IF;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_operations) x WHERE x->>'kind' IN ('invoice','delete_invoice')) THEN
    PERFORM public.lock_invoice_commit_v2(p_organisation_id);
  END IF;
  -- Validate all original revisions before any mutation, including child sets.
  FOR item IN SELECT value FROM jsonb_array_elements(p_checks) LOOP
    t:=item->>'table';
    IF t IS NULL OR NOT t=ANY(allowed) THEN RAISE EXCEPTION 'Unsupported workspace table'; END IF;
    predicate:=public.v2_workspace_predicate(item->'filters');
    IF t NOT IN ('invoices','invoice_line_items') THEN
      EXECUTE format('SELECT 1 FROM public.%I r WHERE organisation_id=$1 AND %s FOR UPDATE',t,predicate) USING p_organisation_id;
    END IF;
    EXECUTE format('SELECT coalesce(jsonb_agg(to_jsonb(r)),''[]''::jsonb) FROM public.%I r WHERE organisation_id=$1 AND %s',t,predicate)
      INTO actual USING p_organisation_id;
    IF jsonb_typeof(item->'rows') IS DISTINCT FROM 'array' OR jsonb_array_length(actual)<>jsonb_array_length(item->'rows') THEN
      RAISE EXCEPTION 'Workspace conflict in %',t USING ERRCODE='40001';
    END IF;
    FOR expected IN SELECT value FROM jsonb_array_elements(item->'rows') LOOP
      IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(actual) a WHERE a @> (expected->'key') AND
        CASE WHEN expected->>'version' IS NOT NULL THEN (a->>'updated_at')::timestamptz IS NOT DISTINCT FROM (expected->>'version')::timestamptz
        ELSE a @> (expected->'value') END) THEN
        RAISE EXCEPTION 'Workspace conflict in %',t USING ERRCODE='40001';
      END IF;
    END LOOP;
  END LOOP;
  FOR op IN SELECT value FROM jsonb_array_elements(p_operations) LOOP
    t:=op->>'table'; saved:='[]'; deleted:='[]';
    IF op->>'kind' IN ('invoice','delete_invoice') THEN
      IF (op->>'p_organisation_id')::uuid IS DISTINCT FROM p_organisation_id THEN RAISE EXCEPTION 'Wrong organisation'; END IF;
      IF op->>'kind'='invoice' THEN
        saved:=public.save_invoice_v2(p_organisation_id,op->'p_invoice',op->'p_lines');
        results:=results||jsonb_build_array(jsonb_build_object('kind','invoice','data',saved));
      ELSE
        PERFORM public.delete_invoice_v2(p_organisation_id,(op->>'p_invoice_id')::uuid);
        results:=results||jsonb_build_array(jsonb_build_object('kind','delete_invoice','id',op->>'p_invoice_id'));
      END IF;
      CONTINUE;
    END IF;
    IF t IS NULL OR NOT t=ANY(allowed) OR t IN ('invoices','invoice_line_items') THEN RAISE EXCEPTION 'Unsupported workspace table'; END IF;
    IF op->>'kind'='upsert' THEN
      FOR row_data IN SELECT value FROM jsonb_array_elements(op->'rows') LOOP
        IF (row_data->>'organisation_id')::uuid IS DISTINCT FROM p_organisation_id THEN RAISE EXCEPTION 'Wrong organisation'; END IF;
        FOR col IN SELECT jsonb_object_keys(row_data) LOOP
          IF NOT EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid=format('public.%I',t)::regclass AND attname=col AND attnum>0 AND NOT attisdropped AND attgenerated='') THEN
            RAISE EXCEPTION 'Unknown column %.%',t,col USING ERRCODE='42703';
          END IF;
        END LOOP;
        SELECT string_agg(format('%I',key),',' ORDER BY key),
          string_agg(format('%I=EXCLUDED.%I',key,key),',' ORDER BY key)
          INTO columns,updates FROM jsonb_object_keys(row_data) key;
        SELECT string_agg(format('%I',value),',') INTO conflicts FROM jsonb_array_elements_text(op->'conflict') value;
        IF conflicts IS NULL THEN RAISE EXCEPTION 'Missing conflict key'; END IF;
        write_key:=t||':'||(SELECT jsonb_object_agg(key,row_data->key)::text FROM jsonb_array_elements_text(op->'conflict') key);
        allow_update:=write_key=ANY(written_keys) OR EXISTS(
          SELECT 1 FROM jsonb_array_elements(p_checks) c CROSS JOIN LATERAL jsonb_array_elements(c->'rows') before_row
          WHERE c->>'table'=t AND row_data @> (before_row->'key'));
        EXECUTE format('INSERT INTO public.%I AS r (%s) SELECT %s FROM jsonb_populate_record(NULL::public.%I,$2)
          ON CONFLICT (%s) DO UPDATE SET %s WHERE r.organisation_id=$1 AND $3 RETURNING to_jsonb(r)',t,columns,columns,t,conflicts,updates)
          INTO actual USING p_organisation_id,row_data,allow_update;
        IF actual IS NULL THEN RAISE EXCEPTION 'Row changed while saving' USING ERRCODE='40001'; END IF;
        written_keys:=array_append(written_keys,write_key);
        saved:=saved||jsonb_build_array(actual);
      END LOOP;
    ELSIF op->>'kind'='replace' THEN
      predicate:=public.v2_workspace_predicate(jsonb_build_array(jsonb_build_array('eq',CASE WHEN t='packing_list_items' THEN 'packing_list_id' ELSE 'show_id' END,op->>'parent')));
      EXECUTE format('SELECT coalesce(jsonb_agg(to_jsonb(r)),''[]''::jsonb) FROM public.%I r WHERE organisation_id=$1 AND %s',t,predicate) INTO deleted USING p_organisation_id;
      saved:=public.replace_organisation_rows_v2(p_organisation_id,t,(op->>'parent')::uuid,op->'rows');
    ELSIF op->>'kind' IN ('delete','update') THEN
      IF jsonb_array_length(op->'filters')=0 THEN RAISE EXCEPTION 'Unscoped mutation'; END IF;
      predicate:=public.v2_workspace_predicate(op->'filters');
      IF op->>'kind'='delete' THEN
        EXECUTE format('WITH gone AS (DELETE FROM public.%I r WHERE organisation_id=$1 AND %s RETURNING *) SELECT coalesce(jsonb_agg(to_jsonb(gone)),''[]''::jsonb) FROM gone',t,predicate)
          INTO deleted USING p_organisation_id;
      ELSE
        row_data:=op->'row';
        IF row_data ? 'organisation_id' AND (row_data->>'organisation_id')::uuid<>p_organisation_id THEN RAISE EXCEPTION 'Wrong organisation'; END IF;
        SELECT string_agg(format('%I=p.%I',key,key),',') INTO updates FROM jsonb_object_keys(row_data) key;
        EXECUTE format('WITH changed AS (UPDATE public.%I r SET %s FROM jsonb_populate_record(NULL::public.%I,$2) p WHERE r.organisation_id=$1 AND %s RETURNING r.*) SELECT coalesce(jsonb_agg(to_jsonb(changed)),''[]''::jsonb) FROM changed',t,updates,t,predicate)
          INTO saved USING p_organisation_id,row_data;
      END IF;
    ELSE RAISE EXCEPTION 'Unsupported workspace operation';
    END IF;
    results:=results||jsonb_build_array(jsonb_build_object('kind',op->>'kind','table',t,'rows',saved,'deleted',deleted));
  END LOOP;
  INSERT INTO public.workspace_save_receipts(user_id,organisation_id,request_id,request,result)
    VALUES(auth.uid(),p_organisation_id,p_request_id,request,results);
  DELETE FROM public.workspace_save_receipts WHERE user_id=auth.uid() AND created_at<now()-interval '7 days';
  RETURN results;
END $$;
REVOKE ALL ON FUNCTION public.commit_organisation_changes_v2(uuid,uuid,jsonb,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.commit_organisation_changes_v2(uuid,uuid,jsonb,jsonb) TO authenticated;

-- Keep membership checks on imports; only the automation service may write jobs.
DROP POLICY IF EXISTS pending_import_member_read ON public.pending_show_imports;
CREATE POLICY pending_import_member_read ON public.pending_show_imports FOR SELECT TO authenticated
  USING (public.v2_is_organisation_member(organisation_id));
GRANT SELECT ON public.pending_show_imports TO authenticated;
REVOKE INSERT,UPDATE,DELETE ON public.pending_show_imports FROM authenticated;

ALTER TABLE public.notes DROP CONSTRAINT IF EXISTS notes_folder_fk;
ALTER TABLE public.notes ADD CONSTRAINT notes_folder_fk FOREIGN KEY(folder_id,organisation_id)
  REFERENCES public.note_folders(id,organisation_id) ON DELETE SET NULL (folder_id);

-- Publication changes are repeatable on hosted Supabase and isolated databases.
DO $$ DECLARE t text; BEGIN
  IF NOT EXISTS(SELECT 1 FROM pg_publication WHERE pubname='supabase_realtime') THEN CREATE PUBLICATION supabase_realtime; END IF;
  FOREACH t IN ARRAY ARRAY['shows','journeys','schedule_items','checklist_items','tours','organisation_settings',
    'organisation_billing_profiles','organisation_exchange_rates','user_preferences','artists','files','travel_tickets',
    'show_files','hotel_bookings','hotel_booking_rooms','ideas','notes','note_folders','contacts','venues','hotels',
    'show_advances','show_contacts','show_financials','show_expenses','invoices','invoice_line_items','tour_contacts',
    'journey_contacts','hotel_booking_shows','packing_lists','packing_list_items','pending_show_imports',
    'itinerary_submissions','itinerary_submission_files','journey_flight_details','journey_rail_details',
    'journey_ground_details','journey_ferry_details','journey_coach_details','journey_passengers'] LOOP
    IF to_regclass('public.'||t) IS NOT NULL THEN
      IF EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('public.'||t) AND attgenerated<>'') THEN
        EXECUTE format('ALTER TABLE public.%I REPLICA IDENTITY DEFAULT',t);
      ELSE
        EXECUTE format('ALTER TABLE public.%I REPLICA IDENTITY FULL',t);
      END IF;
      IF NOT EXISTS(SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename=t) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I',t);
      END IF;
    END IF;
  END LOOP;
END $$;
