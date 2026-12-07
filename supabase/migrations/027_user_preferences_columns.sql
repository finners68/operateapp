-- Split user_preferences.ui_preferences into real columns.
-- The old blob is kept so an older copy of the app can still read it.
-- New app writes leave that blob empty.

alter table public.user_preferences
  add column if not exists security_enabled boolean,
  add column if not exists security_pin text,
  add column if not exists security_scope text,
  add column if not exists security_biometric boolean,
  add column if not exists home_header_path text,
  add column if not exists home_header_pos_x numeric,
  add column if not exists home_header_pos_y numeric,
  add column if not exists artist_name text,
  add column if not exists packing_template text[],
  add column if not exists home_widget_cols integer,
  add column if not exists home_widget_layout text[],
  add column if not exists home_widget_grid jsonb,
  add column if not exists itinerary_inbox jsonb;

comment on column public.user_preferences.security_enabled is
  'App lock on or off for this user.';
comment on column public.user_preferences.security_pin is
  'Stored lock code for this user. Treat as a secret.';
comment on column public.user_preferences.security_scope is
  'What the lock covers: finance, app, or off.';
comment on column public.user_preferences.security_biometric is
  'Whether this user wants device unlock (Face ID) for the lock.';
comment on column public.user_preferences.home_header_path is
  'Storage path for this user''s home header photo, when not on the files row.';
comment on column public.user_preferences.home_header_pos_x is
  'Home header photo horizontal focus, 0–100.';
comment on column public.user_preferences.home_header_pos_y is
  'Home header photo vertical focus, 0–100.';
comment on column public.user_preferences.artist_name is
  'Display name fallback when no default artist row is set.';
comment on column public.user_preferences.packing_template is
  'Default packing labels for this user.';
comment on column public.user_preferences.home_widget_cols is
  'Home dashboard column count.';
comment on column public.user_preferences.home_widget_layout is
  'Home dashboard widget order.';
comment on column public.user_preferences.home_widget_grid is
  'Home dashboard widget positions: [{id,x,y,w,h,size}, ...].';
comment on column public.user_preferences.itinerary_inbox is
  'Unfiled scanned itineraries for this user: [{id, imgs, ...}, ...].';
comment on column public.user_preferences.ui_preferences is
  'Legacy blob. New saves use the dedicated columns and write {} here.';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'user_preferences_security_scope_check'
      and conrelid = 'public.user_preferences'::regclass
  ) then
    alter table public.user_preferences
      add constraint user_preferences_security_scope_check
      check (
        security_scope is null
        or security_scope in ('finance', 'app', 'off')
      );
  end if;
end $$;

update public.user_preferences
set
  security_enabled = case
    when ui_preferences ? 'security'
      then coalesce((ui_preferences->'security'->>'enabled')::boolean, false)
    else security_enabled
  end,
  security_pin = case
    when ui_preferences ? 'security'
      then nullif(ui_preferences->'security'->>'pin', '')
    else security_pin
  end,
  security_scope = case
    when ui_preferences->'security'->>'scope' in ('finance', 'app', 'off')
      then ui_preferences->'security'->>'scope'
    else security_scope
  end,
  security_biometric = case
    when ui_preferences ? 'security'
      then coalesce((ui_preferences->'security'->>'biometric')::boolean, false)
    else security_biometric
  end,
  usb_reminder_enabled = case
    when ui_preferences ? 'usbReminder'
      then coalesce((ui_preferences->>'usbReminder')::boolean, usb_reminder_enabled)
    else usb_reminder_enabled
  end,
  artist_name = coalesce(artist_name, nullif(ui_preferences->>'artistName', '')),
  home_header_path = coalesce(home_header_path, nullif(ui_preferences->>'homeHeaderPath', '')),
  home_header_pos_x = coalesce(
    home_header_pos_x,
    case
      when jsonb_typeof(ui_preferences->'homeHeaderPos') = 'object'
        and (ui_preferences->'homeHeaderPos'->>'x') ~ '^-?[0-9]+(\.[0-9]+)?$'
        then least(100, greatest(0, (ui_preferences->'homeHeaderPos'->>'x')::numeric))
      else null
    end
  ),
  home_header_pos_y = coalesce(
    home_header_pos_y,
    case
      when jsonb_typeof(ui_preferences->'homeHeaderPos') = 'object'
        and (ui_preferences->'homeHeaderPos'->>'y') ~ '^-?[0-9]+(\.[0-9]+)?$'
        then least(100, greatest(0, (ui_preferences->'homeHeaderPos'->>'y')::numeric))
      else null
    end
  ),
  packing_template = coalesce(
    packing_template,
    case
      when jsonb_typeof(ui_preferences->'packingTemplate') = 'array'
        then array(
          select case jsonb_typeof(elem)
            when 'string' then elem #>> '{}'
            else elem::text
          end
          from jsonb_array_elements(ui_preferences->'packingTemplate') elem
        )
      else null
    end
  ),
  home_widget_cols = coalesce(
    home_widget_cols,
    case
      when jsonb_typeof(ui_preferences->'homeWidgets') = 'object'
        and (ui_preferences->'homeWidgets'->>'cols') ~ '^[0-9]+$'
        then (ui_preferences->'homeWidgets'->>'cols')::integer
      else null
    end
  ),
  home_widget_layout = coalesce(
    home_widget_layout,
    case
      when jsonb_typeof(ui_preferences->'homeWidgets'->'layout') = 'array'
        then array(
          select case jsonb_typeof(elem)
            when 'string' then elem #>> '{}'
            else elem::text
          end
          from jsonb_array_elements(ui_preferences->'homeWidgets'->'layout') elem
        )
      else null
    end
  ),
  home_widget_grid = coalesce(
    home_widget_grid,
    case
      when jsonb_typeof(ui_preferences->'homeWidgets'->'grid') = 'array'
        then ui_preferences->'homeWidgets'->'grid'
      else null
    end
  ),
  itinerary_inbox = coalesce(
    itinerary_inbox,
    case
      when jsonb_typeof(ui_preferences->'itineraries') = 'array'
        then ui_preferences->'itineraries'
      else null
    end
  );
