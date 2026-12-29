-- Organisation-level calendar blocks (no linked show/tour) must sync as calendar_marker rows.
-- Previously schedule_items_parent_check required exactly one of show_id or tour_id, which
-- rejected logistics_marker pushes from the main calendar.

alter table public.schedule_items
  drop constraint if exists schedule_items_parent_check;

alter table public.schedule_items
  add constraint schedule_items_parent_check
  check (
    (
      schedule_item_type = 'calendar_marker'
      and num_nonnulls(show_id, tour_id) in (0, 1)
    )
    or (
      schedule_item_type <> 'calendar_marker'
      and num_nonnulls(show_id, tour_id) = 1
    )
  );

comment on constraint schedule_items_parent_check on public.schedule_items is
  'Show/tour timeline items need exactly one parent; org calendar markers may have neither.';