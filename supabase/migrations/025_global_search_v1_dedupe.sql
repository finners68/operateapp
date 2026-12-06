-- Global search RPC — dedupe show/venue/flight/hotel slots; stable hotel record keys.

CREATE OR REPLACE FUNCTION public._search_tokens(p_query text)
RETURNS text[]
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT coalesce(array_agg(t ORDER BY t), '{}')
  FROM (
    SELECT unnest(regexp_split_to_array(lower(trim(coalesce(p_query, ''))), '\s+')) AS t
  ) x
  WHERE length(t) >= 2;
$$;

CREATE OR REPLACE FUNCTION public._search_all_tokens_in(p_haystack text, p_tokens text[])
RETURNS boolean
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT CASE
    WHEN coalesce(cardinality(p_tokens), 0) = 0 THEN false
    ELSE NOT EXISTS (
      SELECT 1
      FROM unnest(p_tokens) AS t(tok)
      WHERE position(tok IN lower(coalesce(p_haystack, ''))) = 0
    )
  END;
$$;

CREATE OR REPLACE FUNCTION public._search_score(
  p_query text,
  p_tokens text[],
  p_primary text,
  p_blob text
)
RETURNS integer
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT greatest(
    0,
    CASE
      WHEN lower(trim(coalesce(p_primary, ''))) = lower(trim(coalesce(p_query, ''))) THEN 1000
      WHEN length(trim(coalesce(p_query, ''))) >= 2
        AND lower(coalesce(p_primary, '')) LIKE lower(trim(p_query)) || '%' THEN 850
      WHEN length(trim(coalesce(p_query, ''))) >= 2
        AND lower(coalesce(p_primary, '')) LIKE '%' || lower(trim(p_query)) || '%' THEN 650
      WHEN public._search_all_tokens_in(coalesce(p_blob, ''), p_tokens) THEN 450
      WHEN public._search_all_tokens_in(lower(coalesce(p_primary, '')), p_tokens) THEN 380
      ELSE 0
    END
  );
$$;

CREATE OR REPLACE FUNCTION public.global_search_v1(
  p_organisation_id uuid,
  p_query text,
  p_category text DEFAULT 'all'
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_tokens text[];
  v_query text;
  v_cat text;
  v_results jsonb;
BEGIN
  v_query := lower(trim(coalesce(p_query, '')));
  v_tokens := public._search_tokens(p_query);
  v_cat := lower(trim(coalesce(p_category, 'all')));

  IF cardinality(v_tokens) = 0 THEN
    RETURN jsonb_build_object('query', v_query, 'results', '[]'::jsonb, 'total', 0);
  END IF;

  SELECT coalesce(jsonb_agg(row_to_json(h)::jsonb ORDER BY h.score DESC, h.title), '[]'::jsonb)
  INTO v_results
  FROM (
    SELECT ranked.type, ranked."recordKey", ranked.id, ranked."showId", ranked.title, ranked.subtitle, ranked.score, ranked.upcoming, ranked.color
    FROM (
      SELECT raw.*,
        row_number() OVER (
          PARTITION BY
            CASE
              WHEN raw.type IN ('show', 'venue') THEN 'sv:' || coalesce(raw."showId", raw.id)
              WHEN raw.type = 'flight' THEN 'flt:' || coalesce(raw."showId", '') || ':' || lower(left(trim(split_part(coalesce(raw.title, ''), '·', 1)), 16))
              WHEN raw.type = 'hotel' THEN 'htl:' || coalesce(raw."showId", raw.id)
              ELSE coalesce(raw."recordKey", raw.type || ':' || raw.id)
            END
          ORDER BY raw.score DESC,
            CASE raw.type WHEN 'show' THEN 0 WHEN 'venue' THEN 1 WHEN 'flight' THEN 2 WHEN 'hotel' THEN 3 ELSE 4 END
        ) AS rn
      FROM (
      /* Shows */
      SELECT
        'show'::text AS type,
        ('show:' || coalesce(s.legacy_id, s.id::text)) AS "recordKey",
        coalesce(s.legacy_id, s.id::text) AS id,
        coalesce(s.legacy_id, s.id::text) AS "showId",
        trim(both FROM concat_ws(
          ' - ',
          nullif(trim(s.event_name), ''),
          nullif(trim(s.venue_name), '')
        )) AS title,
        trim(both FROM concat_ws(
          ' · ',
          nullif(trim(v.city), ''),
          nullif(trim(v.country_code), ''),
          to_char(s.show_date, 'Dy DD Mon')
        )) AS subtitle,
        public._search_score(
          p_query,
          v_tokens,
          trim(both FROM concat_ws(' - ', s.event_name, s.venue_name)),
          lower(concat_ws(
            ' ',
            s.event_name,
            s.venue_name,
            v.city,
            v.country_code,
            s.show_date::text
          ))
        )
        + CASE WHEN s.show_date >= current_date THEN 40 ELSE 0 END AS score,
        (s.show_date >= current_date) AS upcoming,
        coalesce(s.color_key, 'purple') AS color
      FROM public.shows s
      LEFT JOIN public.venues v
        ON v.id = s.venue_id AND v.organisation_id = s.organisation_id
      WHERE s.organisation_id = p_organisation_id
        AND s.deleted_at IS NULL
        AND public._search_score(
          p_query,
          v_tokens,
          trim(both FROM concat_ws(' - ', s.event_name, s.venue_name)),
          lower(concat_ws(' ', s.event_name, s.venue_name, v.city, v.country_code, s.show_date::text))
        ) > 0

      UNION ALL

      /* Venues (when venue name matches stronger than show title alone) */
      SELECT
        'venue'::text,
        ('venue:' || coalesce(s.legacy_id, s.id::text)),
        coalesce(s.legacy_id, s.id::text),
        coalesce(s.legacy_id, s.id::text),
        coalesce(nullif(trim(s.venue_name), ''), v.venue_name),
        trim(both FROM concat_ws(
          ' · ',
          nullif(trim(v.city), ''),
          nullif(trim(v.country_code), ''),
          to_char(s.show_date, 'Dy DD Mon')
        )),
        public._search_score(
          p_query,
          v_tokens,
          coalesce(nullif(trim(s.venue_name), ''), v.venue_name),
          lower(concat_ws(' ', s.venue_name, v.venue_name, v.city, v.country_code))
        )
        + CASE WHEN s.show_date >= current_date THEN 40 ELSE 0 END,
        (s.show_date >= current_date),
        coalesce(s.color_key, 'purple')
      FROM public.shows s
      JOIN public.venues v
        ON v.id = s.venue_id AND v.organisation_id = s.organisation_id
      WHERE s.organisation_id = p_organisation_id
        AND s.deleted_at IS NULL
        AND public._search_score(
          p_query,
          v_tokens,
          coalesce(nullif(trim(s.venue_name), ''), v.venue_name),
          lower(concat_ws(' ', s.venue_name, v.venue_name, v.city, v.country_code))
        ) > 0
        AND public._search_score(
          p_query,
          v_tokens,
          coalesce(nullif(trim(s.venue_name), ''), v.venue_name),
          lower(concat_ws(' ', s.venue_name, v.venue_name, v.city, v.country_code))
        )
        >= public._search_score(
          p_query,
          v_tokens,
          trim(both FROM concat_ws(' - ', s.event_name, s.venue_name)),
          lower(concat_ws(' ', s.event_name, s.venue_name, v.city, v.country_code, s.show_date::text))
        )

      UNION ALL

      /* Saved tours */
      SELECT
        'tour'::text,
        ('tour:' || coalesce(t.legacy_id, t.id::text)),
        coalesce(t.legacy_id, t.id::text),
        NULL::text,
        t.tour_name,
        trim(both FROM concat_ws(
          ' · ',
          'Tour',
          CASE
            WHEN t.start_date IS NOT NULL AND t.end_date IS NOT NULL
              THEN to_char(t.start_date, 'Mon DD') || ' – ' || to_char(t.end_date, 'Mon DD')
            WHEN t.start_date IS NOT NULL THEN to_char(t.start_date, 'Mon DD')
            ELSE NULL
          END
        )),
        public._search_score(
          p_query,
          v_tokens,
          t.tour_name,
          lower(concat_ws(' ', t.tour_name, t.start_date::text, t.end_date::text))
        )
        + CASE WHEN coalesce(t.end_date, t.start_date) >= current_date THEN 40 ELSE 0 END,
        (coalesce(t.end_date, t.start_date) >= current_date),
        coalesce(t.color_key, 'purple')
      FROM public.tours t
      WHERE t.organisation_id = p_organisation_id
        AND t.deleted_at IS NULL
        AND NOT t.is_archived
        AND public._search_score(
          p_query,
          v_tokens,
          t.tour_name,
          lower(concat_ws(' ', t.tour_name, t.start_date::text, t.end_date::text))
        ) > 0

      UNION ALL

      /* Journeys (flights + ground transport). Flight numbers live on journey_flight_details. */
      SELECT
        CASE
          WHEN j.journey_type = 'flight' THEN 'flight'
          ELSE 'ground'
        END::text,
        CASE
          WHEN j.journey_type = 'flight'
            THEN 'flight:' || coalesce(j.legacy_id, j.id::text)
          ELSE 'ground:' || coalesce(j.legacy_id, j.id::text)
        END,
        coalesce(j.legacy_id, j.id::text),
        coalesce(sh.legacy_id, sh.id::text),
        CASE
          WHEN j.journey_type = 'flight' AND coalesce(fd.flight_number, '') <> ''
            THEN fd.flight_number || ' · '
              || coalesce(fd.departure_airport_iata::text, j.departure_location_name, '?')
              || ' → '
              || coalesce(fd.arrival_airport_iata::text, j.arrival_location_name, '?')
          ELSE coalesce(
            nullif(trim(j.journey_title), ''),
            concat_ws(' → ', j.departure_location_name, j.arrival_location_name),
            'Journey'
          )
        END,
        trim(both FROM concat_ws(
          ' · ',
          CASE WHEN j.journey_type = 'flight' THEN 'Flight' ELSE 'Transport' END,
          coalesce(sh.event_name, sh.venue_name)
        )),
        public._search_score(
          p_query,
          v_tokens,
          coalesce(fd.flight_number, j.journey_title, j.departure_location_name),
          lower(concat_ws(
            ' ',
            fd.flight_number,
            fd.departure_airport_iata,
            fd.arrival_airport_iata,
            j.journey_title,
            j.booking_reference,
            j.departure_location_name,
            j.arrival_location_name,
            j.operator_name
          ))
        )
        + CASE WHEN sh.show_date IS NOT NULL AND sh.show_date >= current_date THEN 40 ELSE 0 END,
        (sh.show_date IS NOT NULL AND sh.show_date >= current_date),
        coalesce(sh.color_key, 'purple')
      FROM public.journeys j
      LEFT JOIN public.journey_flight_details fd
        ON fd.journey_id = j.id AND fd.organisation_id = j.organisation_id
      LEFT JOIN public.shows sh
        ON sh.id = j.related_show_id AND sh.organisation_id = j.organisation_id
      WHERE j.organisation_id = p_organisation_id
        AND j.deleted_at IS NULL
        AND public._search_score(
          p_query,
          v_tokens,
          coalesce(fd.flight_number, j.journey_title, j.departure_location_name),
          lower(concat_ws(
            ' ',
            fd.flight_number,
            fd.departure_airport_iata,
            fd.arrival_airport_iata,
            j.journey_title,
            j.booking_reference,
            j.departure_location_name,
            j.arrival_location_name,
            j.operator_name
          ))
        ) > 0

      UNION ALL

      /* Hotels */
      SELECT
        'hotel'::text,
        ('hotel:' || hb.id::text),
        coalesce(sh.legacy_id, sh.id::text, hb.legacy_id, hb.id::text),
        coalesce(sh.legacy_id, sh.id::text),
        h.hotel_name,
        trim(both FROM concat_ws(' · ', 'Hotel', v.city, hb.booking_reference)),
        public._search_score(
          p_query,
          v_tokens,
          h.hotel_name,
          lower(concat_ws(' ', h.hotel_name, h.city, hb.booking_reference, hb.room_notes))
        )
        + CASE WHEN sh.show_date >= current_date THEN 40 ELSE 0 END,
        (sh.show_date >= current_date),
        coalesce(sh.color_key, 'purple')
      FROM public.hotel_bookings hb
      JOIN public.hotels h
        ON h.id = hb.hotel_id AND h.organisation_id = hb.organisation_id
      LEFT JOIN public.hotel_booking_shows hbs
        ON hbs.hotel_booking_id = hb.id AND hbs.organisation_id = hb.organisation_id
      LEFT JOIN public.shows sh
        ON sh.id = hbs.show_id AND sh.organisation_id = hb.organisation_id
      LEFT JOIN public.venues v
        ON v.id = sh.venue_id AND v.organisation_id = sh.organisation_id
      WHERE hb.organisation_id = p_organisation_id
        AND hb.deleted_at IS NULL
        AND public._search_score(
          p_query,
          v_tokens,
          h.hotel_name,
          lower(concat_ws(' ', h.hotel_name, h.city, hb.booking_reference, hb.room_notes))
        ) > 0

      UNION ALL

      /* Contacts */
      SELECT
        'contact'::text,
        ('contact:' || coalesce(c.legacy_id, c.id::text)),
        coalesce(c.legacy_id, c.id::text),
        NULL::text,
        c.display_name,
        trim(both FROM concat_ws(' · ', 'Contact', c.email_address, c.phone_number)),
        public._search_score(
          p_query,
          v_tokens,
          c.display_name,
          lower(concat_ws(
            ' ',
            c.display_name,
            c.first_name,
            c.last_name,
            c.email_address,
            c.phone_number,
            c.whatsapp_number
          ))
        ),
        false,
        'purple'
      FROM public.contacts c
      WHERE c.organisation_id = p_organisation_id
        AND c.deleted_at IS NULL
        AND public._search_score(
          p_query,
          v_tokens,
          c.display_name,
          lower(concat_ws(
            ' ',
            c.display_name,
            c.first_name,
            c.last_name,
            c.email_address,
            c.phone_number,
            c.whatsapp_number
          ))
        ) > 0

      UNION ALL

      /* Invoices */
      SELECT
        'invoice'::text,
        ('invoice:' || coalesce(i.legacy_id, i.id::text)),
        coalesce(i.legacy_id, i.id::text),
        coalesce(sh.legacy_id, sh.id::text),
        i.invoice_number,
        trim(both FROM concat_ws(' · ', 'Invoice', i.client_name)),
        public._search_score(
          p_query,
          v_tokens,
          i.invoice_number,
          lower(concat_ws(' ', i.invoice_number, i.client_name, i.client_email_address))
        ),
        false,
        'purple'
      FROM public.invoices i
      LEFT JOIN public.shows sh
        ON sh.id = i.show_id AND sh.organisation_id = i.organisation_id
      WHERE i.organisation_id = p_organisation_id
        AND i.deleted_at IS NULL
        AND public._search_score(
          p_query,
          v_tokens,
          i.invoice_number,
          lower(concat_ws(' ', i.invoice_number, i.client_name, i.client_email_address))
        ) > 0
    ) raw
    WHERE
      v_cat = 'all'
      OR (v_cat = 'show' AND raw.type = 'show')
      OR (v_cat = 'tour' AND raw.type = 'tour')
      OR (v_cat = 'flight' AND raw.type = 'flight')
      OR (v_cat = 'venue' AND raw.type = 'venue')
      OR (v_cat = 'hotel' AND raw.type IN ('hotel', 'stay'))
      OR (v_cat = 'ground' AND raw.type = 'ground')
      OR (v_cat = 'contact' AND raw.type = 'contact')
    ) ranked
    WHERE ranked.rn = 1
    ORDER BY ranked.score DESC, ranked.title
    LIMIT 50
  ) h;

  RETURN jsonb_build_object(
    'query', v_query,
    'results', coalesce(v_results, '[]'::jsonb),
    'total', jsonb_array_length(coalesce(v_results, '[]'::jsonb))
  );
END;
$$;

REVOKE ALL ON FUNCTION public.global_search_v1(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.global_search_v1(uuid, text, text) TO authenticated, anon;