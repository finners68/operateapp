-- Older clients must not bypass numbering or replace lines in separate requests.
REVOKE INSERT,UPDATE,DELETE ON public.invoices,public.invoice_line_items FROM authenticated;

CREATE OR REPLACE FUNCTION public.delete_invoice_v2(p_organisation_id uuid,p_invoice_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE invoice public.invoices%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT public.v2_can_manage_organisation(p_organisation_id) THEN RAISE EXCEPTION 'Only owners and admins can delete invoices'; END IF;
  PERFORM 1 FROM public.organisation_settings WHERE organisation_id=p_organisation_id FOR UPDATE;
  SELECT * INTO invoice FROM public.invoices WHERE id=p_invoice_id FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  IF invoice.organisation_id<>p_organisation_id THEN RAISE EXCEPTION 'Invoice belongs to another organisation'; END IF;
  DELETE FROM public.invoices WHERE id=p_invoice_id AND organisation_id=p_organisation_id;
  UPDATE public.show_financials sf SET is_paid=EXISTS(
    SELECT 1 FROM public.invoices i WHERE i.show_id=sf.show_id AND i.organisation_id=p_organisation_id
      AND i.invoice_status='paid' AND i.deleted_at IS NULL)
    WHERE sf.organisation_id=p_organisation_id AND sf.show_id=invoice.show_id;
END $$;
REVOKE ALL ON FUNCTION public.delete_invoice_v2(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.delete_invoice_v2(uuid,uuid) TO authenticated;
