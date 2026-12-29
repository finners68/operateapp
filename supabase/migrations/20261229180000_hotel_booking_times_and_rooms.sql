-- Check-in/out times on hotel bookings + one row per room/booking.

ALTER TABLE public.hotel_bookings
  ADD COLUMN IF NOT EXISTS check_in_time time,
  ADD COLUMN IF NOT EXISTS check_out_time time;

CREATE TABLE IF NOT EXISTS public.hotel_booking_rooms (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organisation_id uuid NOT NULL
        REFERENCES public.organisations(id) ON DELETE CASCADE,
    hotel_booking_id uuid NOT NULL,
    sort_order integer NOT NULL DEFAULT 0,
    room_label text,
    booking_reference text,
    guest_names text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (id, organisation_id),
    CONSTRAINT hotel_booking_rooms_booking_fk
        FOREIGN KEY (hotel_booking_id, organisation_id)
        REFERENCES public.hotel_bookings(id, organisation_id)
        ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS hotel_booking_rooms_booking_idx
    ON public.hotel_booking_rooms (hotel_booking_id);

CREATE INDEX IF NOT EXISTS hotel_booking_rooms_org_booking_idx
    ON public.hotel_booking_rooms (organisation_id, hotel_booking_id);

DROP TRIGGER IF EXISTS hotel_booking_rooms_set_updated_at ON public.hotel_booking_rooms;
CREATE TRIGGER hotel_booking_rooms_set_updated_at
    BEFORE UPDATE ON public.hotel_booking_rooms
    FOR EACH ROW
    EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.hotel_booking_rooms ADD COLUMN IF NOT EXISTS room_notes text;

-- Preserve the legacy payload as recovery data. Parse each row separately so
-- malformed JSON or a legacy free-text time cannot interrupt the upgrade.
DO $migrate_hotel_extras$
DECLARE booking record; packed jsonb; arrival time; departure time;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='hotel_bookings' AND column_name='booking_notes') THEN RETURN; END IF;
    FOR booking IN SELECT id,organisation_id,booking_notes FROM public.hotel_bookings WHERE booking_notes IS NOT NULL LOOP
        BEGIN packed:=booking.booking_notes::jsonb;
        EXCEPTION WHEN invalid_text_representation THEN CONTINUE; END;
        IF packed->>'v' IS DISTINCT FROM '3' THEN CONTINUE; END IF;
        arrival:=NULL; departure:=NULL;
        BEGIN arrival:=nullif(trim(packed->>'checkInTime'),'')::time;
        EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow THEN NULL; END;
        BEGIN departure:=nullif(trim(packed->>'checkOutTime'),'')::time;
        EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow THEN NULL; END;
        UPDATE public.hotel_bookings SET check_in_time=coalesce(check_in_time,arrival),
          check_out_time=coalesce(check_out_time,departure) WHERE id=booking.id;
        IF jsonb_typeof(packed->'rooms')='array' AND NOT EXISTS(
          SELECT 1 FROM public.hotel_booking_rooms WHERE hotel_booking_id=booking.id) THEN
          INSERT INTO public.hotel_booking_rooms(organisation_id,hotel_booking_id,sort_order,
            room_label,booking_reference,guest_names,room_notes)
          SELECT booking.organisation_id,booking.id,ordinality-1,
            nullif(trim(elem->>'room'),''),nullif(trim(coalesce(elem->>'bookingRef',elem->>'ref')),''),
            nullif(trim(elem->>'guests'),''),nullif(trim(elem->>'notes'),'')
          FROM jsonb_array_elements(packed->'rooms') WITH ORDINALITY AS rooms(elem,ordinality)
          WHERE coalesce(nullif(trim(elem->>'room'),''),nullif(trim(coalesce(elem->>'bookingRef',elem->>'ref')),''),
            nullif(trim(elem->>'guests'),''),nullif(trim(elem->>'notes'),'')) IS NOT NULL;
        END IF;
    END LOOP;
END
$migrate_hotel_extras$;

ALTER TABLE public.hotel_booking_rooms ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS hotel_booking_rooms_v2_member_access ON public.hotel_booking_rooms;
CREATE POLICY hotel_booking_rooms_v2_member_access
ON public.hotel_booking_rooms
FOR ALL
TO authenticated
USING (public.v2_is_organisation_member(organisation_id))
WITH CHECK (public.v2_is_organisation_member(organisation_id));

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.hotel_booking_rooms TO authenticated;
GRANT ALL PRIVILEGES ON TABLE public.hotel_booking_rooms TO service_role;

COMMENT ON TABLE public.hotel_booking_rooms IS
  'Per-room rows for a hotel_booking (room label, booking ref, guests).';
COMMENT ON COLUMN public.hotel_bookings.check_in_time IS 'Local check-in time of day (hotel timezone).';
COMMENT ON COLUMN public.hotel_bookings.check_out_time IS 'Local check-out time of day (hotel timezone).';

-- Workspace snapshot must include the new child table.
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
    'hotel_booking_rooms',(SELECT coalesce(jsonb_agg(to_jsonb(row) ORDER BY row.sort_order),'[]'::jsonb) FROM public.hotel_booking_rooms row WHERE organisation_id=p_organisation_id),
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
    'ideas',(SELECT coalesce(jsonb_agg(to_jsonb(row) ORDER BY row.created_at),'[]'::jsonb) FROM public.ideas row WHERE organisation_id=p_organisation_id),
    'note_folders',(SELECT coalesce(jsonb_agg(to_jsonb(row)),'[]'::jsonb) FROM public.note_folders row WHERE organisation_id=p_organisation_id),
    'notes',(SELECT coalesce(jsonb_agg(to_jsonb(row) ORDER BY row.updated_at),'[]'::jsonb) FROM public.notes row WHERE organisation_id=p_organisation_id)
  );
END;
$$;
-- This table may be created after the atomic-save publication repair.
ALTER TABLE public.hotel_booking_rooms REPLICA IDENTITY FULL;
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM pg_publication WHERE pubname='supabase_realtime') AND NOT EXISTS(
    SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='hotel_booking_rooms') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.hotel_booking_rooms;
  END IF;
END $$;
