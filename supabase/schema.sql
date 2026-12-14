-- Golfer Survey: Dream 18 database
-- Run in Supabase SQL editor. Safe to re-run (idempotent where practical).
-- Security model: Row Level Security is ON for every table with NO policies, and
-- anon/authenticated have no table privileges. The browser can only call the two
-- SECURITY DEFINER functions below. Emails never leave the database.

create extension if not exists citext;

-- Courses on the ballot (ids match data/courses.json)
create table if not exists public.courses (
  id     text primary key check (id ~ '^[a-z0-9-]{1,60}$'),
  name   text not null,
  county text not null default 'Palm Beach',
  state  text not null default 'FL',
  access text not null default 'public' check (access in ('public','private')),
  created_at timestamptz not null default now()
);

insert into public.courses (id, name) values
  ('abacoa',            'Abacoa Golf Club'),
  ('atlantic-national', 'Atlantic National Golf Club'),
  ('north-palm-beach',  'North Palm Beach Country Club'),
  ('park-ridge',        'Park Ridge Golf Course'),
  ('the-park',          'The Park West Palm')
on conflict (id) do update set name = excluded.name;

-- One row per golfer (one ballot per email)
create table if not exists public.voters (
  id         uuid primary key default gen_random_uuid(),
  email      citext not null unique check (length(email) <= 120 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  name       text   not null check (length(btrim(name)) between 1 and 60),
  zip        text   not null check (zip ~ '^\d{5}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Favorite hole for each hole number (max one per number per voter)
create table if not exists public.picks (
  voter_id    uuid     not null references public.voters(id) on delete cascade,
  hole_number smallint not null check (hole_number between 1 and 18),
  course_id   text     not null references public.courses(id),
  created_at  timestamptz not null default now(),
  primary key (voter_id, hole_number)
);
create index if not exists picks_course_hole on public.picks (course_id, hole_number);

-- "Good hole but not great" / "I hate this hole"
create table if not exists public.hole_ratings (
  voter_id    uuid     not null references public.voters(id) on delete cascade,
  course_id   text     not null references public.courses(id),
  hole_number smallint not null check (hole_number between 1 and 18),
  rating      text     not null check (rating in ('good','hate')),
  primary key (voter_id, course_id, hole_number)
);

-- Course-level: none top 18 / dog track / never played
create table if not exists public.course_flags (
  voter_id  uuid not null references public.voters(id) on delete cascade,
  course_id text not null references public.courses(id),
  flag      text not null check (flag in ('none','dog','never')),
  primary key (voter_id, course_id)
);

-- Lock everything down
alter table public.courses      enable row level security;
alter table public.voters       enable row level security;
alter table public.picks        enable row level security;
alter table public.hole_ratings enable row level security;
alter table public.course_flags enable row level security;
revoke all on public.courses, public.voters, public.picks, public.hole_ratings, public.course_flags from anon, authenticated;

-- Save (or replace) a golfer's ballot. Latest submission wins.
create or replace function public.submit_ballot(
  p_name text, p_email text, p_zip text,
  p_picks jsonb, p_ratings jsonb default '{}'::jsonb, p_flags jsonb default '{}'::jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_picks int;
begin
  if p_picks is null or jsonb_typeof(p_picks) <> 'object' then
    raise exception 'picks must be an object of {hole_number: course_id}';
  end if;
  if (select count(*) from jsonb_object_keys(p_picks)) > 18
     or (select count(*) from jsonb_object_keys(coalesce(p_ratings,'{}'))) > 500
     or (select count(*) from jsonb_object_keys(coalesce(p_flags,'{}'))) > 200 then
    raise exception 'ballot too large';
  end if;

  insert into voters (email, name, zip)
  values (lower(btrim(p_email)), btrim(p_name), btrim(p_zip))
  on conflict (email) do update
     set name = excluded.name, zip = excluded.zip, updated_at = now()
  returning id into v_id;

  delete from picks        where voter_id = v_id;
  delete from hole_ratings where voter_id = v_id;
  delete from course_flags where voter_id = v_id;

  insert into picks (voter_id, hole_number, course_id)
  select v_id, k::smallint, v
  from jsonb_each_text(p_picks) as e(k, v)
  where k ~ '^\d{1,2}$' and k::int between 1 and 18
    and exists (select 1 from courses c where c.id = v);
  get diagnostics v_picks = row_count;

  insert into hole_ratings (voter_id, course_id, hole_number, rating)
  select v_id, m[1], m[2]::smallint, r
  from jsonb_each_text(coalesce(p_ratings,'{}')) as e(k, r),
       lateral regexp_match(k, '^([a-z0-9-]+)-(\d{1,2})$') as mm(m)
  where m is not null and m[2]::int between 1 and 18 and r in ('good','hate')
    and exists (select 1 from courses c where c.id = m[1])
  on conflict do nothing;

  insert into course_flags (voter_id, course_id, flag)
  select v_id, k, f
  from jsonb_each_text(coalesce(p_flags,'{}')) as e(k, f)
  where f in ('none','dog','never')
    and exists (select 1 from courses c where c.id = k);

  return jsonb_build_object('ok', true, 'picks', v_picks);
end;
$$;

-- Public, anonymous totals only (no names, no emails)
create or replace function public.get_results()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'ballots', (select count(distinct voter_id) from picks),
    'picks', coalesce((select jsonb_agg(jsonb_build_object('hole', hole_number, 'course', course_id, 'votes', n)
                                        order by hole_number, n desc)
                       from (select hole_number, course_id, count(*) n from picks group by 1,2) t), '[]'::jsonb),
    'ratings', coalesce((select jsonb_agg(jsonb_build_object('course', course_id, 'hole', hole_number, 'rating', rating, 'votes', n))
                         from (select course_id, hole_number, rating, count(*) n from hole_ratings group by 1,2,3) t), '[]'::jsonb),
    'flags', coalesce((select jsonb_agg(jsonb_build_object('course', course_id, 'flag', flag, 'votes', n))
                       from (select course_id, flag, count(*) n from course_flags group by 1,2) t), '[]'::jsonb)
  );
$$;

revoke all on function public.submit_ballot(text,text,text,jsonb,jsonb,jsonb) from public;
revoke all on function public.get_results() from public;
grant execute on function public.submit_ballot(text,text,text,jsonb,jsonb,jsonb) to anon, authenticated;
grant execute on function public.get_results() to anon, authenticated;

-- 2026-12-14: 15 more Palm Beach County public courses
insert into public.courses (id, name) values
  ('okeeheelee','Okeeheelee Golf Course'), ('osprey-point','Osprey Point Golf Course'),
  ('southwinds','Southwinds Golf Course'), ('sandhill-crane','Sandhill Crane Golf Club'),
  ('lake-worth-beach','Lake Worth Beach Golf Club'), ('boca-golf-racquet','Boca Raton Golf & Racquet Club'),
  ('links-at-boynton','The Links at Boynton Beach'), ('belle-glade','Belle Glade Municipal Golf Club'),
  ('atlantis','Atlantis Country Club'), ('westchester','Westchester Golf & Country Club'),
  ('winston-trails','Winston Trails Golf Club'), ('palm-beach-national','Palm Beach National Golf & Country Club'),
  ('madison-green','Madison Green Country Club'), ('village','Village Golf Club'),
  ('boca-greens','Boca Greens Country Club')
on conflict (id) do update set name = excluded.name;
