-- Transaction-only fixtures: no emails, network calls, or retained test accounts.
BEGIN;
DO $$
DECLARE
  owner_id uuid:=gen_random_uuid(); admin_id uuid:=gen_random_uuid(); other_admin uuid:=gen_random_uuid(); joiner uuid:=gen_random_uuid();
  org uuid:=gen_random_uuid(); other_org uuid:=gen_random_uuid(); show_a uuid:=gen_random_uuid(); show_b uuid:=gen_random_uuid();
  invoice_a uuid:=gen_random_uuid(); invoice_b uuid:=gen_random_uuid();
  snapshot jsonb; first_save jsonb; second_save jsonb; retry_save jsonb; invitation jsonb; result_org uuid; n integer; allowed boolean;
BEGIN
  INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
    (owner_id,owner_id::text||'@audit.invalid',now()),(admin_id,admin_id::text||'@audit.invalid',now()),
    (other_admin,other_admin::text||'@audit.invalid',now()),(joiner,joiner::text||'@audit.invalid',now());
  INSERT INTO public.organisations(id,organisation_name,created_by_user_id) VALUES(org,'Transaction test',owner_id),(other_org,'Other transaction test',owner_id);
  INSERT INTO public.organisation_settings(organisation_id) VALUES(org),(other_org);
  INSERT INTO public.organisation_members(organisation_id,user_id,member_role) VALUES
    (org,owner_id,'owner'),(org,admin_id,'manager'),(org,other_admin,'manager'),(other_org,owner_id,'owner');
  INSERT INTO public.shows(id,organisation_id,show_date) VALUES(show_a,org,CURRENT_DATE),(show_b,org,CURRENT_DATE);
  INSERT INTO public.show_financials(organisation_id,show_id) VALUES(org,show_a),(org,show_b);
  PERFORM set_config('request.jwt.claim.sub',owner_id::text,true);
  first_save:=public.save_invoice_v2(org,jsonb_build_object('id',invoice_a,'show_id',show_a,'client_name','Client A'),
    '[{"line_label":"Fee","unit_amount":100}]');
  second_save:=public.save_invoice_v2(org,jsonb_build_object('id',invoice_b,'show_id',show_b,'client_name','Client B'),
    '[{"line_label":"Fee","unit_amount":200}]');
  IF first_save->'invoice'->>'invoice_number'=second_save->'invoice'->>'invoice_number' THEN RAISE EXCEPTION 'Duplicate invoice numbers'; END IF;
  retry_save:=public.save_invoice_v2(org,jsonb_build_object('id',invoice_a,'show_id',show_a,'invoice_status','paid'),
    '[{"line_label":"Fee","unit_amount":150}]');
  IF retry_save->'invoice'->>'invoice_number' IS DISTINCT FROM first_save->'invoice'->>'invoice_number' THEN RAISE EXCEPTION 'Retry changed the invoice number'; END IF;
  SELECT invoice_next_sequence INTO n FROM public.organisation_settings WHERE organisation_id=org;
  IF n<>3 THEN RAISE EXCEPTION 'Retries consumed invoice numbers'; END IF;
  IF NOT (SELECT is_paid FROM public.show_financials WHERE show_id=show_a) THEN RAISE EXCEPTION 'Paid status did not reach show'; END IF;
  BEGIN
    PERFORM public.save_invoice_v2(org,jsonb_build_object('id',invoice_a,'show_id',show_a,'invoice_status','sent'),
      '[{"line_label":"Invalid","unit_amount":null}]');
    RAISE EXCEPTION 'Invalid line was accepted';
  EXCEPTION WHEN not_null_violation THEN NULL; END;
  IF (SELECT unit_amount FROM public.invoice_line_items WHERE invoice_id=invoice_a)<>150 THEN RAISE EXCEPTION 'Failed replacement lost original lines'; END IF;
  IF (SELECT invoice_status FROM public.invoices WHERE id=invoice_a)<>'paid' THEN RAISE EXCEPTION 'Failed save changed invoice status'; END IF;
  BEGIN
    PERFORM public.save_invoice_v2(other_org,jsonb_build_object('id',invoice_a), '[{"unit_amount":1}]');
    RAISE EXCEPTION 'Cross-organisation invoice accepted';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM='Cross-organisation invoice accepted' THEN RAISE; END IF;
  END;
  IF has_table_privilege('authenticated','public.invoices','UPDATE') OR has_table_privilege('authenticated','public.invoice_line_items','DELETE') THEN RAISE EXCEPTION 'Clients can bypass invoice transactions'; END IF;
  PERFORM public.replace_organisation_rows_v2(org,'show_expenses',show_a,'[{"expense_label":"Travel","expense_amount":10,"currency_code":"GBP","sort_order":0}]');
  BEGIN
    PERFORM public.replace_organisation_rows_v2(org,'show_expenses',show_a,'[{"expense_label":"Invalid","expense_amount":null}]');
    RAISE EXCEPTION 'Invalid expense accepted';
  EXCEPTION WHEN not_null_violation THEN NULL; END;
  IF (SELECT expense_amount FROM public.show_expenses WHERE show_id=show_a)<>10 THEN RAISE EXCEPTION 'Failed replacement lost original expenses'; END IF;
  INSERT INTO public.user_preferences(organisation_id,user_id,artist_name) VALUES(org,owner_id,'Owner preferences'),(org,admin_id,'Other preferences');
  EXECUTE 'SET LOCAL ROLE authenticated';
  snapshot:=public.get_organisation_snapshot_v2(org);
  IF jsonb_array_length(snapshot->'invoices')<>2 THEN RAISE EXCEPTION 'Snapshot omitted invoices'; END IF;
  IF snapshot->'user_preferences'->>'user_id' IS DISTINCT FROM owner_id::text THEN RAISE EXCEPTION 'Snapshot returned another user preferences'; END IF;
  EXECUTE 'RESET ROLE';
  INSERT INTO public.shows(organisation_id,show_date) SELECT org,CURRENT_DATE FROM generate_series(1,1001);
  snapshot:=public.get_organisation_snapshot_v2(org);
  IF jsonb_array_length(snapshot->'shows')<>1003 THEN RAISE EXCEPTION 'Workspace snapshot was truncated'; END IF;
  PERFORM public.delete_invoice_v2(org,invoice_a);
  IF EXISTS(SELECT 1 FROM public.invoice_line_items WHERE invoice_id=invoice_a) THEN RAISE EXCEPTION 'Invoice delete left lines behind'; END IF;
  IF (SELECT is_paid FROM public.show_financials WHERE show_id=show_a) THEN RAISE EXCEPTION 'Deleting paid invoice did not update show'; END IF;
  PERFORM public.delete_invoice_v2(org,invoice_a); -- retry must be idempotent
  PERFORM set_config('request.jwt.claim.sub',admin_id::text,true);
  BEGIN
    PERFORM public.remove_organisation_member_v2(org,other_admin);
    RAISE EXCEPTION 'Admin removed another admin';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM='Admin removed another admin' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM public.set_organisation_member_role(org,other_admin,'member');
    RAISE EXCEPTION 'Admin demoted another admin';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM='Admin demoted another admin' THEN RAISE; END IF;
  END;
  invitation:=public.create_organisation_invite_v2(org,owner_id::text||'@audit.invalid','crew');
  PERFORM set_config('request.jwt.claim.sub',owner_id::text,true);
  result_org:=public.accept_organisation_invite_v2(invitation->>'invite_token');
  IF (SELECT member_role FROM public.organisation_members WHERE organisation_id=org AND user_id=owner_id)<>'owner' THEN RAISE EXCEPTION 'Invite downgraded owner'; END IF;
  invitation:=public.create_organisation_invite_v2(org,joiner::text||'@audit.invalid','crew');
  PERFORM set_config('request.jwt.claim.sub',joiner::text,true);
  BEGIN
    PERFORM public.get_organisation_snapshot_v2(org);
    RAISE EXCEPTION 'Non-member could read workspace';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  result_org:=public.complete_account_setup('New teammate','','join','','agent',NULL,'GBP',invitation->>'invite_code');
  IF result_org<>org OR (SELECT member_role FROM public.organisation_members WHERE organisation_id=org AND user_id=joiner)<>'crew' THEN RAISE EXCEPTION 'New member setup failed'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=joiner AND account_type='agent' AND setup_completed_at IS NOT NULL) THEN RAISE EXCEPTION 'Personal setup was skipped'; END IF;
  FOR n IN 1..40 LOOP
    allowed:=public.rate_ok('automation',40,'24 hours');
    IF NOT allowed THEN RAISE EXCEPTION 'Rate limiter rejected too early'; END IF;
  END LOOP;
  IF public.rate_ok('automation',10000,'24 hours') THEN RAISE EXCEPTION 'Client bypassed the server rate cap'; END IF;
END $$;
ROLLBACK;
