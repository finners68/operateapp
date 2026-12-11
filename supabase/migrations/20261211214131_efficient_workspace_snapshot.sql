-- One read-only transaction replaces 39 separate workspace HTTP requests.
-- SECURITY INVOKER preserves every table's existing row-level permissions.
CREATE OR REPLACE FUNCTION public.get_organisation_snapshot_v2(p_organisation_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.v2_is_organisation_member(p_organisation_id) THEN
    RAISE EXCEPTION 'Organisation access is required' USING ERRCODE='42501';
  END IF;
  RETURN jsonb_build_object(
    'organisation_settings',(SELECT to_jsonb(row) FROM public.organisation_settings row WHERE organisation_id=p_organisation_id LIMIT 1),
    'organisation_billing_profiles',(SELECT to_jsonb(row) FROM public.organisation_billing_profiles row WHERE organisation_id=p_organisation_id LIMIT 1),
    'organisation_exchange_rates',(SELECT coalesce(jsonb_agg(to_jsonb(row)),'[]'::jsonb) FROM public.organisation_exchange_rates row WHERE organisation_id=p_organisation_id),
    'user_preferences',(SELECT to_jsonb(row) FROM public.user_preferences row WHERE organisation_id=p_organisation_id AND user_id=(SELECT auth.uid()) LIMIT 1),
    'artists',(SELECT coalesce(jsonb_agg(to_jsonb(row)),'[]'::jsonb) FROM public.artists row WHERE organisation_id=p_organisation_id),
    'tours',(SELECT coalesce(jsonb_agg(to_jsonb(row) ORDER BY row.start_date),'[]'::jsonb) FROM public.tours row WHERE organisation_id=p_organisation_id),
    'venues',(SELECT coalesce(jsonb_agg(to_jsonb(row)),'[]'::jsonb) FROM public.venues row WHERE organisation_id=p_organisation_id),
    'shows',(SELECT coalesce(jsonb_agg(to_jsonb(row) ORDER BY row.show_date),'[]'::jsonb) FROM public.shows row WHERE organisation_id=p_organisation_id),
    'show_advances',(SELECT coalesce(jsonb_agg(to_jsonb(row)),'[]'::jsonb) FROM public.show_advances row WHERE organisation_id=p_organisation_id),
    'show_financials',(SELECT coalesce(jsonb_agg(to_jsonb(row)),'[]'::jsonb) FROM public.show_financials row WHERE organisation_id=p_organisation_id),
    'show_expenses',(SELECT coalesce(jsonb_agg(to_jsonb(row) ORDER BY row.sort_order),'[]'::jsonb) FROM public.show_expenses row WHERE organisation_id=p_organisation_id),
    'journeys',(SELECT coalesce(jsonb_agg(to_jsonb(row) ORDER BY row.sort_order),'[]'::jsonb) FROM public.journeys row WHERE organisation_id=p_organisation_id),
    'journey_flight_details',(SELECT coalesce(jsonb_agg(to_jsonb(row)),'[]'::jsonb) FROM public.journey_flight_details row WHERE organisation_id=p_organisation_id),
    'journey_rail_details',(SELECT coalesce(jsonb_agg(to_jsonb(row)),'[]'::jsonb) FROM public.journey_rail_details row WHERE organisation_id=p_organisation_id),
    'journey_ground_details',(SELECT coalesce(jsonb_agg(to_jsonb(row)),'[]'::jsonb) FROM public.journey_ground_details row WHERE organisation_id=p_organisation_id),
    'journey_ferry_details',(SELECT coalesce(jsonb_agg(to_jsonb(row)),'[]'::jsonb) FROM public.journey_ferry_details row WHERE organisation_id=p_organisation_id),
    'journey_coach_details',(SELECT coalesce(jsonb_agg(to_jsonb(row)),'[]'::jsonb) FROM public.journey_coach_details row WHERE organisation_id=p_organisation_id),
    'journey_passengers',(SELECT coalesce(jsonb_agg(to_jsonb(row)),'[]'::jsonb) FROM public.journey_passengers row WHERE organisation_id=p_organisation_id),
    'hotels',(SELECT coalesce(jsonb_agg(to_jsonb(row)),'[]'::jsonb) FROM public.hotels row WHERE organisation_id=p_organisation_id),
    'hotel_bookings',(SELECT coalesce(jsonb_agg(to_jsonb(row)),'[]'::jsonb) FROM public.hotel_bookings row WHERE organisation_id=p_organisation_id),
    'hotel_booking_shows',(SELECT coalesce(jsonb_agg(to_jsonb(row)),'[]'::jsonb) FROM public.hotel_booking_shows row WHERE organisation_id=p_organisation_id),
    'schedule_items',(SELECT coalesce(jsonb_agg(to_jsonb(row) ORDER BY row.sort_order),'[]'::jsonb) FROM public.schedule_items row WHERE organisation_id=p_organisation_id),
    'checklist_items',(SELECT coalesce(jsonb_agg(to_jsonb(row) ORDER BY row.sort_order),'[]'::jsonb) FROM public.checklist_items row WHERE organisation_id=p_organisation_id),
    'contacts',(SELECT coalesce(jsonb_agg(to_jsonb(row)),'[]'::jsonb) FROM public.contacts row WHERE organisation_id=p_organisation_id),
    'show_contacts',(SELECT coalesce(jsonb_agg(to_jsonb(row)),'[]'::jsonb) FROM public.show_contacts row WHERE organisation_id=p_organisation_id),
    'tour_contacts',(SELECT coalesce(jsonb_agg(to_jsonb(row)),'[]'::jsonb) FROM public.tour_contacts row WHERE organisation_id=p_organisation_id),
    'journey_contacts',(SELECT coalesce(jsonb_agg(to_jsonb(row)),'[]'::jsonb) FROM public.journey_contacts row WHERE organisation_id=p_organisation_id),
    'files',(SELECT coalesce(jsonb_agg(to_jsonb(row)),'[]'::jsonb) FROM public.files row WHERE organisation_id=p_organisation_id),
    'show_files',(SELECT coalesce(jsonb_agg(to_jsonb(row) ORDER BY row.sort_order),'[]'::jsonb) FROM public.show_files row WHERE organisation_id=p_organisation_id),
    'travel_tickets',(SELECT coalesce(jsonb_agg(to_jsonb(row) ORDER BY row.sort_order),'[]'::jsonb) FROM public.travel_tickets row WHERE organisation_id=p_organisation_id),
    'invoices',(SELECT coalesce(jsonb_agg(to_jsonb(row)),'[]'::jsonb) FROM public.invoices row WHERE organisation_id=p_organisation_id),
    'invoice_line_items',(SELECT coalesce(jsonb_agg(to_jsonb(row)),'[]'::jsonb) FROM public.invoice_line_items row WHERE organisation_id=p_organisation_id),
    'packing_lists',(SELECT coalesce(jsonb_agg(to_jsonb(row)),'[]'::jsonb) FROM public.packing_lists row WHERE organisation_id=p_organisation_id AND is_organisation_template=true),
    'packing_list_items',(SELECT coalesce(jsonb_agg(to_jsonb(row) ORDER BY row.sort_order),'[]'::jsonb) FROM public.packing_list_items row WHERE organisation_id=p_organisation_id),
    'itinerary_submissions',(SELECT coalesce(jsonb_agg(to_jsonb(row) ORDER BY row.created_at),'[]'::jsonb) FROM public.itinerary_submissions row WHERE organisation_id=p_organisation_id),
    'itinerary_submission_files',(SELECT coalesce(jsonb_agg(to_jsonb(row)),'[]'::jsonb) FROM public.itinerary_submission_files row WHERE organisation_id=p_organisation_id),
    'ideas',(SELECT coalesce(jsonb_agg(to_jsonb(row) ORDER BY row.sort_order),'[]'::jsonb) FROM public.ideas row WHERE organisation_id=p_organisation_id),
    'note_folders',(SELECT coalesce(jsonb_agg(to_jsonb(row) ORDER BY row.sort_order),'[]'::jsonb) FROM public.note_folders row WHERE organisation_id=p_organisation_id),
    'notes',(SELECT coalesce(jsonb_agg(to_jsonb(row) ORDER BY row.sort_order),'[]'::jsonb) FROM public.notes row WHERE organisation_id=p_organisation_id)
  );
END $$;
REVOKE ALL ON FUNCTION public.get_organisation_snapshot_v2(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_organisation_snapshot_v2(uuid) TO authenticated;
