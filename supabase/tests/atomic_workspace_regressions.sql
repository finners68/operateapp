-- Run only with scripts/database-regressions.mjs, against isolated PostgreSQL.
BEGIN;
DO $$
DECLARE
  actor uuid:=gen_random_uuid(); crew uuid:=gen_random_uuid(); org uuid:=gen_random_uuid(); other_org uuid:=gen_random_uuid();
  note_id uuid:=gen_random_uuid(); show_id uuid:=gen_random_uuid(); checklist_id uuid:=gen_random_uuid(); folder_uuid uuid:=gen_random_uuid();
  invoice_id uuid:=gen_random_uuid(); request_id uuid:=gen_random_uuid();
  checks jsonb; ops jsonb; result jsonb; retry jsonb; revision timestamptz; after_revision timestamptz; n integer;
BEGIN
  INSERT INTO auth.users(id,email,email_confirmed_at) VALUES(actor,actor::text||'@regression.invalid',now()),(crew,crew::text||'@regression.invalid',now());
  INSERT INTO public.organisations(id,organisation_name) VALUES(org,'Checked commits'),(other_org,'Other tenant');
  INSERT INTO public.organisation_settings(organisation_id) VALUES(org),(other_org);
  INSERT INTO public.organisation_members(organisation_id,user_id,member_role) VALUES(org,actor,'owner'),(org,crew,'crew');
  INSERT INTO public.notes(id,organisation_id,note_title) VALUES(note_id,org,'Original');
  INSERT INTO public.shows(id,organisation_id,show_date) VALUES(show_id,org,CURRENT_DATE);
  INSERT INTO public.pending_show_imports(organisation_id,show_id,status) VALUES(org,show_id,'applied'),(other_org,NULL,'failed');
  SELECT updated_at INTO revision FROM public.notes WHERE id=note_id;
  checks:=jsonb_build_array(jsonb_build_object('table','notes','filters',jsonb_build_array(jsonb_build_array('eq','id',note_id)),
    'rows',jsonb_build_array(jsonb_build_object('key',jsonb_build_object('id',note_id),'version',revision))));
  ops:=jsonb_build_array(jsonb_build_object('kind','upsert','table','notes','conflict',jsonb_build_array('id'),
    'rows',jsonb_build_array(jsonb_build_object('id',note_id,'organisation_id',org,'note_title','Newer save'))));
  PERFORM set_config('request.jwt.claim.sub',actor::text,true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  result:=public.commit_organisation_changes_v2(org,request_id,checks,ops);
  SELECT updated_at INTO after_revision FROM public.notes WHERE id=note_id;
  IF after_revision<=revision THEN RAISE EXCEPTION 'Revision did not advance'; END IF;
  retry:=public.commit_organisation_changes_v2(org,request_id,checks,ops);
  IF retry IS DISTINCT FROM result OR (SELECT updated_at FROM public.notes WHERE id=note_id)<>after_revision THEN RAISE EXCEPTION 'Retry was not idempotent'; END IF;
  BEGIN
    PERFORM public.commit_organisation_changes_v2(org,gen_random_uuid(),checks,ops);
    RAISE EXCEPTION 'Stale writer overwrote newer data';
  EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL; END;
  IF (SELECT note_title FROM public.notes WHERE id=note_id)<>'Newer save' THEN RAISE EXCEPTION 'Conflict lost newer data'; END IF;
  checks:=jsonb_build_array(jsonb_build_object('table','notes','filters',jsonb_build_array(jsonb_build_array('eq','id',note_id)),
    'rows',jsonb_build_array(jsonb_build_object('key',jsonb_build_object('id',note_id),'version',after_revision))));
  ops:=jsonb_build_array(jsonb_build_object('kind','upsert','table','notes','conflict',jsonb_build_array('id'),
    'rows',jsonb_build_array(jsonb_build_object('id',note_id,'organisation_id',org,'note_title','Must roll back'))),
    jsonb_build_object('kind','upsert','table','checklist_items','conflict',jsonb_build_array('id'),
    'rows',jsonb_build_array(jsonb_build_object('id',checklist_id,'organisation_id',org,'show_id',show_id))));
  BEGIN
    PERFORM public.commit_organisation_changes_v2(org,gen_random_uuid(),checks,ops);
    RAISE EXCEPTION 'Invalid child was accepted';
  EXCEPTION WHEN not_null_violation THEN NULL; END;
  IF (SELECT note_title FROM public.notes WHERE id=note_id)<>'Newer save' THEN RAISE EXCEPTION 'Failed child left a partial parent save'; END IF;
  BEGIN
    PERFORM public.commit_organisation_changes_v2(other_org,gen_random_uuid(),'[]','[]');
    RAISE EXCEPTION 'Non-member committed another organisation';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.commit_organisation_changes_v2(org,gen_random_uuid(),'[]',
      jsonb_build_array(jsonb_build_object('kind','upsert','table','notes','conflict',jsonb_build_array('id'),
      'rows',jsonb_build_array(jsonb_build_object('id',note_id,'organisation_id',other_org,'note_title','Cross tenant')))));
    RAISE EXCEPTION 'Foreign organisation payload was accepted';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM='Foreign organisation payload was accepted' THEN RAISE; END IF; END;
  ops:=jsonb_build_array(jsonb_build_object('kind','invoice','p_organisation_id',org,
    'p_invoice',jsonb_build_object('id',invoice_id,'show_id',show_id,'client_name','Test client'),
    'p_lines',jsonb_build_array(jsonb_build_object('line_label','Fee','unit_amount',100))));
  request_id:=gen_random_uuid();
  result:=public.commit_organisation_changes_v2(org,request_id,'[]',ops);
  retry:=public.commit_organisation_changes_v2(org,request_id,'[]',ops);
  IF result IS DISTINCT FROM retry THEN RAISE EXCEPTION 'Invoice retry changed its number'; END IF;
  SELECT invoice_next_sequence INTO n FROM public.organisation_settings WHERE organisation_id=org;
  IF n<>2 THEN RAISE EXCEPTION 'Invoice retry advanced numbering'; END IF;
  IF (SELECT count(*) FROM public.pending_show_imports)<>1 THEN RAISE EXCEPTION 'Import job reads are not tenant scoped'; END IF;
  EXECUTE 'RESET ROLE';
  INSERT INTO public.note_folders(id,organisation_id,folder_name) VALUES(folder_uuid,org,'Folder');
  UPDATE public.notes SET folder_id=folder_uuid WHERE id=note_id;
  DELETE FROM public.note_folders WHERE id=folder_uuid;
  IF (SELECT organisation_id FROM public.notes WHERE id=note_id) IS DISTINCT FROM org OR (SELECT folder_id FROM public.notes WHERE id=note_id) IS NOT NULL THEN
    RAISE EXCEPTION 'Deleting a folder damaged its note tenant';
  END IF;
  PERFORM set_config('request.jwt.claim.sub',crew::text,true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM public.commit_organisation_changes_v2(org,gen_random_uuid(),'[]',jsonb_build_array(
    jsonb_build_object('kind','upsert','table','checklist_items','conflict',jsonb_build_array('id'),
    'rows',jsonb_build_array(jsonb_build_object('id',checklist_id,'organisation_id',org,'show_id',show_id,'item_label','Crew task','is_done',true)))));
  IF NOT (SELECT is_done FROM public.checklist_items WHERE id=checklist_id) THEN RAISE EXCEPTION 'Crew operational update failed'; END IF;
  BEGIN
    PERFORM public.commit_organisation_changes_v2(org,gen_random_uuid(),'[]',jsonb_build_array(
      jsonb_build_object('kind','upsert','table','shows','conflict',jsonb_build_array('id'),
      'rows',jsonb_build_array(jsonb_build_object('id',show_id,'organisation_id',org,'show_date',CURRENT_DATE,'event_name','Forbidden')))));
    RAISE EXCEPTION 'Crew bypassed show permissions';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  EXECUTE 'RESET ROLE';
  IF NOT EXISTS(SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND tablename='shows') THEN RAISE EXCEPTION 'Shows are missing from realtime'; END IF;
END $$;
ROLLBACK;
