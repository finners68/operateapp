-- Per-user appearance (dark / light / system). Nullable until the app
-- uploads this device's current choice, so a default of "dark" does not
-- wipe a light theme that only lived in the browser.

alter table public.user_preferences
  add column if not exists appearance_mode text;

comment on column public.user_preferences.appearance_mode is
  'App appearance for this user in this organisation: dark, light, or system.';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'user_preferences_appearance_mode_check'
      and conrelid = 'public.user_preferences'::regclass
  ) then
    alter table public.user_preferences
      add constraint user_preferences_appearance_mode_check
      check (
        appearance_mode is null
        or appearance_mode in ('dark', 'light', 'system')
      );
  end if;
end $$;
