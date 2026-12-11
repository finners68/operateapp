-- One database transaction allocates the number and replaces all invoice lines.
CREATE OR REPLACE FUNCTION public.save_invoice_v2(p_organisation_id uuid,p_invoice jsonb,p_lines jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  saved public.invoices%ROWTYPE;
  previous public.invoices%ROWTYPE;
  settings public.organisation_settings%ROWTYPE;
  v_invoice_id uuid := (p_invoice->>'id')::uuid;
  v_show_id uuid := nullif(p_invoice->>'show_id','')::uuid;
  issued date := coalesce(nullif(p_invoice->>'invoice_date','')::date,CURRENT_DATE);
  next_seq integer;
  number text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.v2_can_manage_organisation(p_organisation_id) THEN
    RAISE EXCEPTION 'Only owners and admins can save invoices';
  END IF;
  IF v_invoice_id IS NULL OR jsonb_typeof(p_lines) IS DISTINCT FROM 'array' OR jsonb_array_length(p_lines) NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'An invoice needs an ID and between 1 and 200 lines';
  END IF;
  IF v_show_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.shows s WHERE s.id=v_show_id AND s.organisation_id=p_organisation_id) THEN
    RAISE EXCEPTION 'The show belongs to a different organisation';
  END IF;
  -- Serialise saves within the organisation, including retries after a lost response.
  SELECT * INTO settings FROM public.organisation_settings WHERE organisation_id=p_organisation_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Organisation settings are missing'; END IF;
  SELECT * INTO previous FROM public.invoices WHERE id=v_invoice_id FOR UPDATE;
  IF FOUND THEN
    IF previous.organisation_id<>p_organisation_id THEN RAISE EXCEPTION 'Invoice belongs to another organisation'; END IF;
    number:=previous.invoice_number;
  ELSE
    next_seq:=greatest(1,settings.invoice_next_sequence);
    LOOP
      number:=settings.invoice_prefix||'-'||extract(year FROM issued)::text||'-'||
        CASE WHEN next_seq<10 THEN '0'||next_seq::text ELSE next_seq::text END;
      EXIT WHEN NOT EXISTS(SELECT 1 FROM public.invoices i WHERE i.organisation_id=p_organisation_id AND i.invoice_number=number);
      next_seq:=next_seq+1;
    END LOOP;
    UPDATE public.organisation_settings SET invoice_next_sequence=next_seq+1 WHERE organisation_id=p_organisation_id;
  END IF;
  INSERT INTO public.invoices(id,organisation_id,show_id,invoice_number,invoice_date,due_date,
    client_name,client_email_address,client_address,currency_code,invoice_status,payment_terms_days,invoice_notes)
  VALUES(v_invoice_id,p_organisation_id,v_show_id,number,issued,nullif(p_invoice->>'due_date','')::date,
    coalesce(nullif(p_invoice->>'client_name',''),'Unknown client'),nullif(p_invoice->>'client_email_address',''),
    nullif(p_invoice->>'client_address',''),coalesce(p_invoice->>'currency_code','GBP'),
    coalesce(p_invoice->>'invoice_status','draft'),coalesce((p_invoice->>'payment_terms_days')::integer,30),nullif(p_invoice->>'invoice_notes',''))
  ON CONFLICT (id) DO UPDATE SET show_id=EXCLUDED.show_id,invoice_date=EXCLUDED.invoice_date,due_date=EXCLUDED.due_date,
    client_name=EXCLUDED.client_name,client_email_address=EXCLUDED.client_email_address,client_address=EXCLUDED.client_address,
    currency_code=EXCLUDED.currency_code,invoice_status=EXCLUDED.invoice_status,payment_terms_days=EXCLUDED.payment_terms_days,
    invoice_notes=EXCLUDED.invoice_notes
    WHERE invoices.organisation_id=p_organisation_id
  RETURNING * INTO saved;
  IF saved.id IS NULL THEN RAISE EXCEPTION 'Invoice belongs to another organisation'; END IF;
  DELETE FROM public.invoice_line_items li WHERE li.invoice_id=v_invoice_id AND li.organisation_id=p_organisation_id;
  INSERT INTO public.invoice_line_items(organisation_id,invoice_id,line_label,line_description,quantity,unit_amount,sort_order)
    SELECT p_organisation_id,v_invoice_id,coalesce(nullif(line->>'line_label',''),'Item'),nullif(line->>'line_description',''),
      coalesce((line->>'quantity')::numeric,1),(line->>'unit_amount')::numeric,(position-1)::integer
    FROM jsonb_array_elements(p_lines) WITH ORDINALITY AS items(line,position);
  UPDATE public.show_financials sf SET is_paid=EXISTS(
    SELECT 1 FROM public.invoices i WHERE i.organisation_id=p_organisation_id AND i.show_id=sf.show_id
      AND i.invoice_status='paid' AND i.deleted_at IS NULL)
    WHERE sf.organisation_id=p_organisation_id AND sf.show_id IN (v_show_id,previous.show_id);
  RETURN jsonb_build_object('invoice',to_jsonb(saved),'lines',coalesce((SELECT jsonb_agg(to_jsonb(li) ORDER BY li.sort_order) FROM public.invoice_line_items li WHERE li.invoice_id=v_invoice_id),'[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.save_invoice_v2(uuid,jsonb,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_invoice_v2(uuid,jsonb,jsonb) TO authenticated;

-- Replace child collections atomically; normal table RLS still applies.
CREATE OR REPLACE FUNCTION public.replace_organisation_rows_v2(p_organisation_id uuid,p_table text,p_parent_id uuid,p_rows jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE result jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.v2_is_organisation_member(p_organisation_id) THEN RAISE EXCEPTION 'Organisation access is required'; END IF;
  IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' OR jsonb_array_length(p_rows)>1000 THEN RAISE EXCEPTION 'Invalid collection'; END IF;
  IF p_table='show_expenses' THEN
    IF NOT EXISTS(SELECT 1 FROM public.shows WHERE id=p_parent_id AND organisation_id=p_organisation_id) THEN RAISE EXCEPTION 'Show not found'; END IF;
    DELETE FROM public.show_expenses WHERE organisation_id=p_organisation_id AND show_id=p_parent_id;
    INSERT INTO public.show_expenses(organisation_id,show_id,expense_label,expense_amount,currency_code,sort_order)
      SELECT p_organisation_id,p_parent_id,r.expense_label,r.expense_amount,r.currency_code,r.sort_order
      FROM jsonb_to_recordset(p_rows) AS r(expense_label text,expense_amount numeric,currency_code text,sort_order integer);
    SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) INTO result FROM public.show_expenses r WHERE organisation_id=p_organisation_id AND show_id=p_parent_id;
  ELSIF p_table='show_contacts' THEN
    IF NOT EXISTS(SELECT 1 FROM public.shows WHERE id=p_parent_id AND organisation_id=p_organisation_id) THEN RAISE EXCEPTION 'Show not found'; END IF;
    IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_rows) row WHERE NOT EXISTS(
      SELECT 1 FROM public.contacts c WHERE c.id=(row->>'contact_id')::uuid AND c.organisation_id=p_organisation_id)) THEN
      RAISE EXCEPTION 'Contact belongs to another organisation';
    END IF;
    DELETE FROM public.show_contacts WHERE organisation_id=p_organisation_id AND show_id=p_parent_id;
    INSERT INTO public.show_contacts(organisation_id,show_id,contact_id,contact_role,is_primary,contact_notes,sort_order)
      SELECT p_organisation_id,p_parent_id,r.contact_id,r.contact_role,r.is_primary,r.contact_notes,r.sort_order
      FROM jsonb_to_recordset(p_rows) AS r(contact_id uuid,contact_role text,is_primary boolean,contact_notes text,sort_order integer);
    SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) INTO result FROM public.show_contacts r WHERE organisation_id=p_organisation_id AND show_id=p_parent_id;
  ELSIF p_table='packing_list_items' THEN
    IF NOT EXISTS(SELECT 1 FROM public.packing_lists WHERE id=p_parent_id AND organisation_id=p_organisation_id) THEN RAISE EXCEPTION 'Packing list not found'; END IF;
    DELETE FROM public.packing_list_items WHERE organisation_id=p_organisation_id AND packing_list_id=p_parent_id;
    INSERT INTO public.packing_list_items(organisation_id,packing_list_id,item_label,is_done,sort_order)
      SELECT p_organisation_id,p_parent_id,r.item_label,r.is_done,r.sort_order
      FROM jsonb_to_recordset(p_rows) AS r(item_label text,is_done boolean,sort_order integer);
    SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) INTO result FROM public.packing_list_items r WHERE organisation_id=p_organisation_id AND packing_list_id=p_parent_id;
  ELSE RAISE EXCEPTION 'Unsupported collection';
  END IF;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.replace_organisation_rows_v2(uuid,text,uuid,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.replace_organisation_rows_v2(uuid,text,uuid,jsonb) TO authenticated;
