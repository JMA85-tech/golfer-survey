-- Top-5 mini surveys (2026-12-15). Same security model: RLS on, no policies,
-- browser may only call the two SECURITY DEFINER functions below.

create table if not exists public.survey_rankings (
  voter_id    uuid     not null references public.voters(id) on delete cascade,
  survey_id   text     not null check (survey_id in
                ('best-par3','best-par5','best-closing','best-starting','hardest-closing','hardest-starting')),
  rank        smallint not null check (rank between 1 and 5),
  course_id   text     not null references public.courses(id),
  hole_number smallint not null check (hole_number between 1 and 18),
  created_at  timestamptz not null default now(),
  primary key (voter_id, survey_id, rank),
  unique (voter_id, survey_id, course_id, hole_number)
);
create index if not exists survey_rankings_survey on public.survey_rankings (survey_id, course_id, hole_number);
alter table public.survey_rankings enable row level security;
revoke all on public.survey_rankings from anon, authenticated;

-- Save (or replace) one golfer's top 5 for one survey. p_ranks: {"1":"course-id:hole", ...}
create or replace function public.submit_rankings(
  p_name text, p_email text, p_zip text, p_survey text, p_ranks jsonb
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare v_id uuid; v_n int;
begin
  if p_ranks is null or jsonb_typeof(p_ranks) <> 'object' or (select count(*) from jsonb_object_keys(p_ranks)) > 5 then
    raise exception 'ranks must be an object of up to 5 {rank: "course:hole"}';
  end if;
  if p_survey not in ('best-par3','best-par5','best-closing','best-starting','hardest-closing','hardest-starting') then
    raise exception 'unknown survey';
  end if;

  insert into voters (email, name, zip) values (lower(btrim(p_email)), btrim(p_name), btrim(p_zip))
  on conflict (email) do update set name = excluded.name, zip = excluded.zip, updated_at = now()
  returning id into v_id;

  delete from survey_rankings where voter_id = v_id and survey_id = p_survey;

  insert into survey_rankings (voter_id, survey_id, rank, course_id, hole_number)
  select distinct on (m[1], m[2]) v_id, p_survey, k::smallint, m[1], m[2]::smallint
  from jsonb_each_text(p_ranks) as e(k, v),
       lateral regexp_match(v, '^([a-z0-9-]+):(\d{1,2})$') as mm(m)
  where k ~ '^[1-5]$' and m is not null and m[2]::int between 1 and 18
    and exists (select 1 from courses c where c.id = m[1])
  order by m[1], m[2], k::int;
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', true, 'ranked', v_n);
end;
$$;

-- Anonymous totals for one survey: 5 points for #1 ... 1 point for #5
create or replace function public.get_survey_results(p_survey text)
returns jsonb language sql stable security definer set search_path = public
as $$
  select jsonb_build_object(
    'voters', (select count(distinct voter_id) from survey_rankings where survey_id = p_survey),
    'holes', coalesce((
      select jsonb_agg(jsonb_build_object('course', course_id, 'hole', hole_number,
                       'points', pts, 'firsts', firsts, 'votes', n) order by pts desc, firsts desc, n desc)
      from (select course_id, hole_number, sum(6 - rank) pts, count(*) filter (where rank = 1) firsts, count(*) n
            from survey_rankings where survey_id = p_survey
            group by 1, 2 order by 3 desc, 4 desc, 5 desc limit 25) t), '[]'::jsonb)
  );
$$;

revoke all on function public.submit_rankings(text,text,text,text,jsonb) from public;
revoke all on function public.get_survey_results(text) from public;
grant execute on function public.submit_rankings(text,text,text,text,jsonb) to anon, authenticated;
grant execute on function public.get_survey_results(text) to anon, authenticated;
