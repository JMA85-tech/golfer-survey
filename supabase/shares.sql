-- Personal share pages: golfer-survey.com/r/<id>
-- A share is a snapshot of one golfer's picks for one survey, with first name only (no email).
create table if not exists public.shares (
  id          text primary key,
  survey_id   text not null check (survey_id in ('dream18','best-par3','best-par5','best-closing','best-starting','hardest-closing','hardest-starting')),
  first_name  text not null check (char_length(first_name) between 1 and 30),
  picks       jsonb not null,
  created_at  timestamptz not null default now()
);
create index if not exists shares_lookup on public.shares (survey_id, first_name);
alter table public.shares enable row level security;
revoke all on public.shares from anon, authenticated;

-- p_picks: dream18 → {"1":"course-id", ...}; top 5 → {"1":"course-id:hole", ...}
create or replace function public.create_share(p_survey text, p_first text, p_picks jsonb)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_first text := left(btrim(regexp_replace(coalesce(p_first,''), '[<>"&]', '', 'g')), 30);
  v_id text; k text; v text; n int := 0;
begin
  if p_survey not in ('dream18','best-par3','best-par5','best-closing','best-starting','hardest-closing','hardest-starting') then
    raise exception 'bad survey';
  end if;
  if v_first = '' then raise exception 'name required'; end if;
  if jsonb_typeof(p_picks) <> 'object' then raise exception 'bad picks'; end if;
  for k, v in select key, value #>> '{}' from jsonb_each(p_picks) loop
    n := n + 1;
    if p_survey = 'dream18' then
      if k !~ '^([1-9]|1[0-8])$' or not exists (select 1 from courses c where c.id = v) then raise exception 'bad pick'; end if;
    else
      if k !~ '^[1-5]$' or v !~ '^[a-z0-9-]+:([1-9]|1[0-8])$'
         or not exists (select 1 from courses c where c.id = split_part(v, ':', 1)) then raise exception 'bad pick'; end if;
    end if;
  end loop;
  if n = 0 or n > 18 then raise exception 'bad picks'; end if;

  -- same name + same picks → reuse the existing link
  select s.id into v_id from shares s
   where s.survey_id = p_survey and s.first_name = v_first and s.picks = p_picks limit 1;
  if v_id is not null then return v_id; end if;

  loop
    v_id := substr(md5(gen_random_uuid()::text), 1, 7);
    exit when not exists (select 1 from shares where id = v_id);
  end loop;
  insert into shares (id, survey_id, first_name, picks) values (v_id, p_survey, v_first, p_picks);
  return v_id;
end $$;

create or replace function public.get_share(p_id text)
returns json language sql stable security definer set search_path = public as $$
  select json_build_object('id', id, 'survey', survey_id, 'first', first_name, 'picks', picks, 'created', created_at)
  from shares where id = lower(p_id);
$$;

revoke all on function public.create_share(text, text, jsonb), public.get_share(text) from public;
grant execute on function public.create_share(text, text, jsonb), public.get_share(text) to anon;
