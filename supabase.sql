-- Other Half Photobooth: database setup for Supabase.
-- Paste this whole file into Supabase -> SQL Editor -> New query, then click Run.
-- Safe to run again later (it replaces the functions and keeps existing booths).

create table if not exists public.booths (
  id           text primary key,
  a            jsonb not null,               -- first person's 4 photos (JPEG data URLs)
  b            jsonb,                        -- second person's 4 photos, null until they finish
  city_a       text not null default '',
  city_b       text not null default '',
  filter       text not null default 'bw',
  created_at   timestamptz not null default now(),
  completed_at timestamptz
);

-- Lock the table: row level security with NO policies means the public key
-- cannot read, list, change or delete rows directly. Visitors can only use
-- the four functions below, and they need a booth's random id to see it.
alter table public.booths enable row level security;
revoke all on table public.booths from anon, authenticated;

-- Shared photo check: exactly 4 JPEG data URLs, ~1.6 MB total at most.
create or replace function public._booth_photos_ok(photos jsonb)
returns boolean
language sql
immutable
as $$
  select jsonb_typeof(photos) = 'array'
     and jsonb_array_length(photos) = 4
     and octet_length(photos::text) <= 1600000
     and not exists (
       select 1 from jsonb_array_elements(photos) p
       where jsonb_typeof(p) <> 'string'
          or left(p #>> '{}', 23) <> 'data:image/jpeg;base64,'
     );
$$;

-- First person: save their half, get a short random id back.
create or replace function public.create_booth(photos jsonb, city text default '', film text default 'bw')
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  new_id text;
begin
  if not public._booth_photos_ok(photos) then
    raise exception 'A booth needs exactly 4 JPEG photos under 1.6 MB in total.';
  end if;
  if film not in ('bw', 'sepia', 'faded', 'flash') then
    film := 'bw';
  end if;

  -- links last a week
  delete from public.booths where created_at < now() - interval '7 days';

  loop
    new_id := substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
    exit when not exists (select 1 from public.booths where id = new_id);
  end loop;

  insert into public.booths (id, a, city_a, filter)
  values (new_id, photos, left(coalesce(city, ''), 40), film);
  return new_id;
end;
$$;

-- Anyone with the link: load a booth (null if it doesn't exist).
create or replace function public.get_booth(booth_id text)
returns json
language sql
stable
security definer
set search_path = public
as $$
  select json_build_object(
    'id', id, 'a', a, 'b', b,
    'cityA', city_a, 'cityB', city_b, 'filter', filter
  )
  from public.booths
  where id = booth_id;
$$;

-- First person's page polls this while waiting (small and cheap).
create or replace function public.booth_status(booth_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select b is not null from public.booths where id = booth_id;
$$;

-- Second person: add their half. Returns 'ok', 'taken' or 'missing'.
create or replace function public.join_booth(booth_id text, photos jsonb, city text default '')
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public._booth_photos_ok(photos) then
    raise exception 'Your half needs exactly 4 JPEG photos under 1.6 MB in total.';
  end if;

  update public.booths
     set b = photos,
         city_b = left(coalesce(city, ''), 40),
         completed_at = now()
   where id = booth_id
     and b is null;

  if found then
    return 'ok';
  elsif exists (select 1 from public.booths where id = booth_id) then
    return 'taken';
  else
    return 'missing';
  end if;
end;
$$;

-- Only these functions are callable from the website.
revoke all on function public._booth_photos_ok(jsonb) from public, anon, authenticated;
revoke all on function public.create_booth(jsonb, text, text) from public;
revoke all on function public.get_booth(text) from public;
revoke all on function public.booth_status(text) from public;
revoke all on function public.join_booth(text, jsonb, text) from public;
grant execute on function public.create_booth(jsonb, text, text) to anon, authenticated;
grant execute on function public.get_booth(text) to anon, authenticated;
grant execute on function public.booth_status(text) to anon, authenticated;
grant execute on function public.join_booth(text, jsonb, text) to anon, authenticated;
