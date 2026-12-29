-- A save conflict must be reported once. The REST layer (PostgREST) treats 40001
-- as a temporary failure and re-runs the transaction forever, so a few conflicting
-- saves used up every API connection and nobody could load their account.
-- PT409 is returned to the app straight away as HTTP 409.
-- Same function as 20261229173552; only the three error codes differ.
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
      RAISE EXCEPTION 'Workspace conflict in %',t USING ERRCODE='PT409';
    END IF;
    FOR expected IN SELECT value FROM jsonb_array_elements(item->'rows') LOOP
      IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(actual) a WHERE a @> (expected->'key') AND
        CASE WHEN expected->>'version' IS NOT NULL THEN (a->>'updated_at')::timestamptz IS NOT DISTINCT FROM (expected->>'version')::timestamptz
        ELSE a @> (expected->'value') END) THEN
        RAISE EXCEPTION 'Workspace conflict in %',t USING ERRCODE='PT409';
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
        IF actual IS NULL THEN RAISE EXCEPTION 'Row changed while saving' USING ERRCODE='PT409'; END IF;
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
