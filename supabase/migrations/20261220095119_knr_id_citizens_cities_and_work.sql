-- A profile still gets a row and reserves a serial. It becomes a valid document on approval.
create table public.knr_cities (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 48),
  mayor text not null default '' check (length(mayor) <= 32),
  description text not null default '' check (length(description) <= 320),
  place_id bigint references public.civil_places(id) on delete set null,
  photo text check (octet_length(photo) <= 600000),
  crest text check (octet_length(crest) <= 100000),
  updated_at timestamptz not null default now()
);
create unique index knr_city_name on public.knr_cities(lower(trim(name)));
create unique index knr_city_marker on public.knr_cities(place_id) where place_id is not null;

alter table public.knr_passports
  add column citizenship text not null default 'issued'
    check (citizenship in ('draft','pending','rejected','issued')),
  add column submitted_at timestamptz,
  add column decision_note text,
  add column city_id uuid references public.knr_cities(id),
  add column registered_at timestamptz,
  add column requested_city_id uuid references public.knr_cities(id),
  add column move_requested_at timestamptz,
  add column move_note text,
  add column review_id uuid,
  alter column issued_at drop not null,
  alter column issued_at drop default;
alter table public.knr_passports
  alter column citizenship set default 'draft',
  add constraint knr_issue_state check ((citizenship = 'issued') = (issued_at is not null)),
  add constraint knr_citizen_only check (citizenship = 'issued' or (city_id is null and requested_city_id is null)),
  add constraint knr_review_state check ((review_id is not null) = (citizenship='pending' or requested_city_id is not null));
create index knr_city_residents on public.knr_passports(city_id);
create index knr_city_requests on public.knr_passports(requested_city_id);
create unique index knr_civic_review on public.knr_passports(review_id) where review_id is not null;

create table public.knr_jobs (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.knr_passports(profile_id) on delete cascade,
  title text not null check(length(trim(title)) between 1 and 64),
  employer text not null check(length(trim(employer)) between 1 and 80),
  starts date not null,
  ends date,
  proposed_end date,
  state text not null default 'pending' check (state in ('pending','approved','closing','rejected')),
  note text,
  review_id uuid default gen_random_uuid(),
  submitted_at timestamptz not null default now(),
  check (ends is null or ends >= starts),
  check ((state='closing') = (proposed_end is not null)),
  check (proposed_end is null or (ends is null and proposed_end >= starts)),
  check ((state in ('pending','closing')) = (review_id is not null))
);
create index knr_job_owner on public.knr_jobs(profile_id,starts desc);
create unique index knr_job_review on public.knr_jobs(review_id) where review_id is not null;
create unique index knr_job_unique on public.knr_jobs(profile_id, lower(employer), lower(title), starts)
  where state <> 'rejected';

-- Access to the new tables is through authenticated Next.js routes only.
alter table public.knr_jobs enable row level security;
alter table public.knr_cities enable row level security;
revoke all on public.knr_jobs, public.knr_cities from public, anon, authenticated;
grant select,insert,update on public.knr_jobs, public.knr_cities to service_role;
grant update (citizenship,submitted_at,decision_note,issued_at,city_id,registered_at,
  requested_city_id,move_requested_at,move_note,review_id) on public.knr_passports to service_role;

-- p_actor comes from getViewer; p_manager is derived server-side from manage_accounts.
-- The directory exposes aggregate populations, never the list of residents.
create function public.knr_civic_data(p_actor uuid,p_manager boolean) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'cities', coalesce((select jsonb_agg(jsonb_build_object(
      'id',c.id, 'name',c.name, 'description',c.description,'mayor',c.mayor,
      'place_id',m.id,'photo',c.photo is not null,'crest',c.crest is not null,
      'updated_at',c.updated_at, 'population',(select count(*) from public.knr_passports p where p.city_id=c.id)
    ) order by c.name)
      from public.knr_cities c left join public.civil_places m on m.id=c.place_id and m.status='approved'), '[]'::jsonb),
    'jobs',coalesce((select jsonb_agg(to_jsonb(j) order by j.starts desc,j.submitted_at desc)
      from public.knr_jobs j where j.profile_id=p_actor),'[]'::jsonb),
    'requests',case when p_manager then coalesce((select jsonb_agg(to_jsonb(r) order by r.sent) from (
      select p.review_id as id,p.profile_id,u.minecraft_nick as nick,
        case when p.citizenship='pending' then 'passport' else 'move' end as kind,
        case when p.citizenship='pending' then p.submitted_at else p.move_requested_at end as sent,
        p.city_id,p.requested_city_id,null::jsonb as job
      from public.knr_passports p join public.profiles u on u.id=p.profile_id where p.review_id is not null
      union all
      select j.review_id,j.profile_id,u.minecraft_nick,'job',j.submitted_at,null,null,to_jsonb(j)
      from public.knr_jobs j join public.profiles u on u.id=j.profile_id where j.review_id is not null
    ) r),'[]'::jsonb) else '[]'::jsonb end
  );
$$;

-- Single-use review IDs keep decisions atomic across browser tabs and resubmissions.
create function public.knr_civic_action(p_actor uuid,p_manager boolean,p_action text,p_data jsonb)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  doc public.knr_passports%rowtype;
  rid uuid;
  destination uuid;
  finish date;
  start_day date;
  approval boolean;
  reason text;
begin
  if p_action='review' then
    if p_manager is not true then return 'denied'; end if;
    rid := (p_data->>'id')::uuid;
    approval := (p_data->>'approve')::boolean;
    reason := case when approval then null else trim(p_data->>'reason') end;
    if approval is null or (not approval and coalesce(length(reason),0) not between 1 and 280) then return 'reason'; end if;
    if p_data->>'kind'='passport' then
      update public.knr_passports set review_id=null,decision_note=reason,
        citizenship=case when approval then 'issued' else 'rejected' end,
        issued_at=case when approval then now() else null end
        where review_id=rid and citizenship='pending';
    elsif p_data->>'kind'='move' then
      update public.knr_passports set review_id=null,move_note=reason,
        city_id=case when approval then requested_city_id else city_id end,
        registered_at=case when approval then now() else registered_at end,
        requested_city_id=null
        where review_id=rid and requested_city_id is not null and citizenship='issued';
    elsif p_data->>'kind'='job' then
      update public.knr_jobs set review_id=null,note=reason,
        state=case when approval or state='closing' then 'approved' else 'rejected' end,
        ends=case when approval and state='closing' then proposed_end else ends end,
        proposed_end=null where review_id=rid;
    else return 'invalid'; end if;
    if not found then return 'stale'; end if;
    return 'ok';
  end if;

  select * into doc from public.knr_passports where profile_id=p_actor for update;
  if not found then return 'denied'; end if;
  if p_action='apply' then
    if doc.citizenship not in ('draft','rejected') then return 'stale'; end if;
    if coalesce(doc.character_info->>'sex','')='' or coalesce(doc.character_info->>'birthday','')=''
      or coalesce(jsonb_array_length(doc.character_info->'signature'),0)=0 then return 'incomplete'; end if;
    update public.knr_passports set citizenship='pending', submitted_at=now(),
      review_id=gen_random_uuid(),decision_note=null where profile_id=p_actor;
    return 'ok';
  end if;
  if doc.citizenship<>'issued' then return 'citizen'; end if;
  if p_action='move' then
    destination := (p_data->>'city')::uuid;
    if doc.requested_city_id is not null or destination=doc.city_id then return 'stale'; end if;
    if not exists(select 1 from public.knr_cities where id=destination) then return 'invalid'; end if;
    update public.knr_passports set requested_city_id=destination,move_requested_at=now(),
      review_id=gen_random_uuid(),move_note=null where profile_id=p_actor;
  elsif p_action='cancelMove' then
    update public.knr_passports set requested_city_id=null,move_requested_at=null,review_id=null
      where profile_id=p_actor and requested_city_id=(p_data->>'city')::uuid
        and review_id=(p_data->>'id')::uuid;
    if not found then return 'stale'; end if;
  elsif p_action='job' then
    start_day := (p_data->>'starts')::date;
    finish := nullif(p_data->>'ends','')::date;
    if start_day is null or start_day>current_date or finish<start_day or finish>current_date then return 'dates'; end if;
    insert into public.knr_jobs(profile_id,title,employer,starts,ends)
      values (p_actor,trim(p_data->>'title'),trim(p_data->>'employer'),start_day,finish);
  elsif p_action='closeJob' then
    finish := (p_data->>'ends')::date;
    if finish is null or finish>current_date then return 'dates'; end if;
    update public.knr_jobs set proposed_end=finish, state='closing',submitted_at=now(),
      review_id=gen_random_uuid(),note=null where id=(p_data->>'id')::uuid
      and profile_id=p_actor and state='approved' and ends is null and starts<=finish;
    if not found then return 'stale'; end if;
  else return 'invalid'; end if;
  return 'ok';
exception when unique_violation then return 'duplicate';
  when check_violation or not_null_violation or data_exception then return 'invalid';
end;
$$;
revoke all on function public.knr_civic_data(uuid,boolean),public.knr_civic_action(uuid,boolean,text,jsonb)
  from public,anon,authenticated;
grant execute on function public.knr_civic_data(uuid,boolean),public.knr_civic_action(uuid,boolean,text,jsonb)
  to service_role;
