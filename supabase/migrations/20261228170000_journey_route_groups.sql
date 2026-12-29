-- Link train (and other) legs that belong to one journey with changes.
-- Passengers already live in journey_passengers for any journey_id, including rail.

ALTER TABLE public.journeys
  ADD COLUMN IF NOT EXISTS route_group_id uuid,
  ADD COLUMN IF NOT EXISTS route_index integer,
  ADD COLUMN IF NOT EXISTS route_total integer;

ALTER TABLE public.journeys
  DROP CONSTRAINT IF EXISTS journeys_route_group_check;

ALTER TABLE public.journeys
  ADD CONSTRAINT journeys_route_group_check
  CHECK (
    (
      route_group_id IS NULL
      AND route_index IS NULL
      AND route_total IS NULL
    )
    OR (
      route_group_id IS NOT NULL
      AND route_index IS NOT NULL
      AND route_total IS NOT NULL
      AND route_total > 1
      AND route_index >= 0
      AND route_index < route_total
    )
  );

CREATE INDEX IF NOT EXISTS journeys_organisation_route_group_idx
  ON public.journeys (organisation_id, route_group_id)
  WHERE route_group_id IS NOT NULL AND deleted_at IS NULL;
