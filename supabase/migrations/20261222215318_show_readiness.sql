-- Manual readiness answers (confirmed / not needed) and the advancing status
-- for a show, so they sync between devices: {"checks": {...}, "advancing": ""}.
-- Existing row security on shows applies: members read, owners and admins write.
ALTER TABLE public.shows
  ADD COLUMN IF NOT EXISTS readiness jsonb NOT NULL DEFAULT '{}'::jsonb;
