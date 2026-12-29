-- DRAFT ONLY. Not in supabase/migrations on purpose: never run or tested.
-- One show shared by a venue organisation and an artist organisation, in the
-- existing database. Mirrors src/venue/venueStore.ts.
--
-- Who sees what
--   * Members of both organisations see the shared show and everything under it.
--   * The venue sees nothing else of the artist's. artist_show_links joins the shared
--     show to the artist's own public.shows row, and only the artist can read it.
--   * shared_show_private holds the venue's notes. The artist cannot read it.
--   * Each side writes only its own items. Messages and responses cannot be edited.

begin;

alter table public.organisations
  add column if not exists kind text not null default 'artist' check (kind in ('artist', 'venue'));

create table public.venue_pages (
  organisation_id uuid primary key references public.organisations(id) on delete cascade,
  profile jsonb not null default '{}'::jsonb,  -- address, arrival, parking, Wi-Fi, usual contacts
  rooms jsonb not null default '[]'::jsonb,    -- name, capacity, tech specs
  updated_at timestamptz not null default now()
);

create table public.shared_shows (
  id uuid primary key default gen_random_uuid(),
  venue_organisation_id uuid not null references public.organisations(id) on delete cascade,
  artist_organisation_id uuid references public.organisations(id) on delete set null, -- set when they accept
  artist_name text not null,
  show_date date not null,
  room_id text not null,
  status text not null default 'enquiry' check (status in ('enquiry', 'hold', 'offer', 'confirmed', 'cancelled')),
  hold_rank smallint not null default 1 check (hold_rank between 1 and 4),
  support text not null default '',
  load_in time, soundcheck time, doors time, set_start time, set_end time, curfew time,
  deal jsonb not null default '{}'::jsonb,     -- type, fee, split, deposit
  info jsonb not null default '{}'::jsonb,     -- this show's changes to the venue's usual info
  guest_limit int not null default 0 check (guest_limit >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.shared_shows (venue_organisation_id, show_date);
create index on public.shared_shows (artist_organisation_id, show_date);

create table public.shared_show_private (
  shared_show_id uuid primary key references public.shared_shows(id) on delete cascade,
  notes text not null default ''
);

create table public.artist_show_links (
  shared_show_id uuid primary key references public.shared_shows(id) on delete cascade,
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  show_id uuid not null references public.shows(id) on delete cascade
);

-- Everything either side adds. A venue's answer to a rider request is its own row, so
-- neither side ever edits the other's.
create table public.shared_show_items (
  id uuid primary key default gen_random_uuid(),
  shared_show_id uuid not null references public.shared_shows(id) on delete cascade,
  side text not null check (side in ('venue', 'artist')),
  kind text not null,
  answers_item_id uuid references public.shared_show_items(id) on delete cascade,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    kind in ('contact', 'guest', 'file')
    or (side = 'venue' and kind in ('run_step', 'transfer', 'stay', 'rider_answer'))
    or (side = 'artist' and kind in ('arrival', 'traveller', 'rider'))
  ),
  check ((kind = 'rider_answer') = (answers_item_id is not null))
);
create index on public.shared_show_items (shared_show_id, kind);

-- Confirmed, change asked for, kept as it is, needed or not. The newest row per part counts.
create table public.shared_show_responses (
  id bigint generated always as identity primary key,
  shared_show_id uuid not null references public.shared_shows(id) on delete cascade,
  part text not null,
  side text not null check (side in ('venue', 'artist')),
  response text not null check (response in ('confirmed', 'change_asked', 'kept', 'needed', 'not_needed')),
  note text not null default '',
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  check (response not in ('confirmed', 'change_asked') or side = 'artist'),
  check (response <> 'kept' or side = 'venue')
);
create index on public.shared_show_responses (shared_show_id, part, id desc);

create table public.shared_show_messages (
  id bigint generated always as identity primary key,
  shared_show_id uuid not null references public.shared_shows(id) on delete cascade,
  side text not null check (side in ('venue', 'artist')),
  section text not null default 'messages',
  body text not null check (length(btrim(body)) between 1 and 4000),
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);
create index on public.shared_show_messages (shared_show_id, id);

create table public.shared_show_reads (
  shared_show_id uuid not null references public.shared_shows(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  read_at timestamptz not null default now(),
  primary key (shared_show_id, user_id)
);

-- The link sent to an artist. Only a hash is kept, so the table cannot be used to join.
create table public.shared_show_invites (
  id uuid primary key default gen_random_uuid(),
  shared_show_id uuid not null references public.shared_shows(id) on delete cascade,
  token_hash bytea not null unique,
  expires_at timestamptz not null default now() + interval '30 days',
  accepted_at timestamptz,
  created_by uuid not null default auth.uid()
);

/* ---------- Access ---------- */

create function public.acts_for_shared_show(p_id uuid, p_side text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.shared_shows s
    where s.id = p_id
      and public.v2_is_organisation_member(case p_side
        when 'venue' then s.venue_organisation_id
        when 'artist' then s.artist_organisation_id end)
  );
$$;

create function public.sees_shared_show(p_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.acts_for_shared_show(p_id, 'venue') or public.acts_for_shared_show(p_id, 'artist');
$$;

-- An artist joins one show with its link. This is the only way artist_organisation_id is set.
create function public.accept_shared_show(p_token text, p_organisation_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_invite public.shared_show_invites;
begin
  if not public.v2_can_manage_organisation(p_organisation_id) then
    raise exception 'Not allowed';
  end if;
  select * into v_invite from public.shared_show_invites
    where token_hash = sha256(convert_to(p_token, 'UTF8'))
      and accepted_at is null and expires_at > now()
    for update;
  if not found then raise exception 'This link has expired or was already used'; end if;
  update public.shared_shows set artist_organisation_id = p_organisation_id
    where id = v_invite.shared_show_id and artist_organisation_id is null;
  if not found then raise exception 'This show is already shared'; end if;
  update public.shared_show_invites set accepted_at = now() where id = v_invite.id;
  return v_invite.shared_show_id;
end $$;

revoke all on function public.acts_for_shared_show(uuid, text), public.sees_shared_show(uuid),
  public.accept_shared_show(text, uuid) from public, anon;
grant execute on function public.acts_for_shared_show(uuid, text), public.sees_shared_show(uuid),
  public.accept_shared_show(text, uuid) to authenticated;

alter table public.venue_pages enable row level security;
alter table public.shared_shows enable row level security;
alter table public.shared_show_private enable row level security;
alter table public.artist_show_links enable row level security;
alter table public.shared_show_items enable row level security;
alter table public.shared_show_responses enable row level security;
alter table public.shared_show_messages enable row level security;
alter table public.shared_show_reads enable row level security;
alter table public.shared_show_invites enable row level security;

create policy venue_pages_read on public.venue_pages for select to authenticated using (
  public.v2_is_organisation_member(organisation_id)
  or exists (select 1 from public.shared_shows s   -- shared_shows' own policy applies here
             where s.venue_organisation_id = venue_pages.organisation_id));
create policy venue_pages_write on public.venue_pages for all to authenticated
  using (public.v2_can_manage_organisation(organisation_id))
  with check (public.v2_can_manage_organisation(organisation_id));

create policy shared_shows_read on public.shared_shows for select to authenticated using (
  public.v2_is_organisation_member(venue_organisation_id)
  or public.v2_is_organisation_member(artist_organisation_id));
create policy shared_shows_insert on public.shared_shows for insert to authenticated
  with check (public.v2_can_manage_organisation(venue_organisation_id) and artist_organisation_id is null);
create policy shared_shows_update on public.shared_shows for update to authenticated
  using (public.v2_can_manage_organisation(venue_organisation_id))
  with check (public.v2_can_manage_organisation(venue_organisation_id));
create policy shared_shows_delete on public.shared_shows for delete to authenticated
  using (public.v2_can_manage_organisation(venue_organisation_id));
-- The venue may edit the show, but not choose which artist can see it.
revoke update on public.shared_shows from authenticated;
grant update (artist_name, show_date, room_id, status, hold_rank, support, load_in, soundcheck, doors,
  set_start, set_end, curfew, deal, info, guest_limit, updated_at) on public.shared_shows to authenticated;

create policy private_venue_only on public.shared_show_private for all to authenticated
  using (public.acts_for_shared_show(shared_show_id, 'venue'))
  with check (public.acts_for_shared_show(shared_show_id, 'venue'));

create policy links_artist_only on public.artist_show_links for all to authenticated
  using (public.v2_is_organisation_member(organisation_id))
  with check (public.v2_can_manage_organisation(organisation_id)
    and public.acts_for_shared_show(shared_show_id, 'artist')
    and exists (select 1 from public.shows sh where sh.id = show_id and sh.organisation_id = artist_show_links.organisation_id));

create policy items_read on public.shared_show_items for select to authenticated
  using (public.sees_shared_show(shared_show_id));
create policy items_insert on public.shared_show_items for insert to authenticated
  with check (public.acts_for_shared_show(shared_show_id, side));
create policy items_update on public.shared_show_items for update to authenticated
  using (public.acts_for_shared_show(shared_show_id, side))
  with check (public.acts_for_shared_show(shared_show_id, side));
create policy items_delete on public.shared_show_items for delete to authenticated
  using (public.acts_for_shared_show(shared_show_id, side));

create policy responses_read on public.shared_show_responses for select to authenticated
  using (public.sees_shared_show(shared_show_id));
create policy responses_add on public.shared_show_responses for insert to authenticated
  with check (created_by = auth.uid() and public.acts_for_shared_show(shared_show_id, side));

create policy messages_read on public.shared_show_messages for select to authenticated
  using (public.sees_shared_show(shared_show_id));
create policy messages_add on public.shared_show_messages for insert to authenticated
  with check (created_by = auth.uid() and public.acts_for_shared_show(shared_show_id, side));

create policy reads_own on public.shared_show_reads for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.sees_shared_show(shared_show_id));

create policy invites_venue on public.shared_show_invites for all to authenticated
  using (public.acts_for_shared_show(shared_show_id, 'venue'))
  with check (public.acts_for_shared_show(shared_show_id, 'venue') and created_by = auth.uid() and accepted_at is null);

rollback;  -- change to commit only once this has been reviewed and tested

-- Still to do before it is real: triggers that write change notes and clear confirmations
-- when times, hotel or transport change; a private storage bucket for files with the same
-- two-sided access; live updates; notifications by push and email; tests for every policy.
