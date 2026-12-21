create table public.knr_vacancies (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid references public.knr_passports(profile_id) on delete set null,
 title text not null check(length(trim(title)) between 1 and 64),
 employer text not null check(length(trim(employer)) between 1 and 80),
 city_id uuid references public.knr_cities(id) on delete set null,
 sector text not null check(sector in ('Государственное','Частное')),
 schedule text not null check(schedule in ('Сменный','Свободный','По вызову','Постоянный')),
 pay text not null check(length(trim(pay)) between 1 and 48),
 beginners boolean not null default false,
 description text not null check(length(trim(description)) between 1 and 600),
 active boolean not null default true,
 created_at timestamptz not null default now()
);
create index knr_vacancy_owner on public.knr_vacancies(owner_id);
create index knr_vacancy_city on public.knr_vacancies(city_id);
create table public.knr_applications (
 id uuid primary key default gen_random_uuid(),
 vacancy uuid not null references public.knr_vacancies(id) on delete cascade,
 applicant uuid not null references public.knr_passports(profile_id) on delete cascade,
 message text not null default '' check(length(message)<=400),
 state text not null default 'pending' check(state in ('pending','accepted','declined','withdrawn')),
 reason text not null default '' check(length(reason)<=240),
 created_at timestamptz not null default now(),
 unique(vacancy,applicant)
);
create index knr_applicant on public.knr_applications(applicant);
alter table public.knr_vacancies enable row level security;
alter table public.knr_applications enable row level security;
revoke all on public.knr_vacancies,public.knr_applications from public,anon,authenticated;
grant select,insert,update on public.knr_vacancies,public.knr_applications to service_role;
create policy vacancy_service on public.knr_vacancies for all to service_role using(true) with check(true);
create policy application_service on public.knr_applications for all to service_role using(true) with check(true);

create function public.knr_employment(p_actor uuid,p_manager boolean,p_action text,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 v public.knr_vacancies;
 a public.knr_applications;
 reason_text text := trim(coalesce(p_data->>'reason',''));
begin
 if p_action='publish' and p_manager then
   insert into public.knr_vacancies(owner_id,title,employer,city_id,sector,schedule,pay,beginners,description)
   values(p_actor,p_data->>'title',p_data->>'employer',nullif(p_data->>'city','')::uuid,
    p_data->>'sector',p_data->>'schedule',p_data->>'pay',(p_data->>'beginners')::boolean,p_data->>'description');
 elsif p_action in ('apply','close','accept','decline','withdraw') then
   -- Lock listings first so closing, applying and deciding cannot race.
   select * into v from public.knr_vacancies where id=(p_data->>'vacancy')::uuid and active for update;
   if not found then return '{"error":"stale"}'; end if;
   if p_action='apply' then
     if v.owner_id=p_actor or not exists(select from public.knr_passports where profile_id=p_actor and citizenship='issued')
     then return '{"error":"denied"}'; end if;
     if exists(select from public.knr_jobs where profile_id=p_actor and lower(title)=lower(v.title)
       and lower(employer)=lower(v.employer) and state<>'rejected' and ends is null)
     then return '{"error":"duplicate"}'; end if;
     insert into public.knr_applications(vacancy,applicant,message)
     values(v.id,p_actor,coalesce(p_data->>'message',''))
     on conflict(vacancy,applicant) do update set id=excluded.id,message=excluded.message,state='pending',created_at=now()
     where knr_applications.state='withdrawn';
     if not found then return '{"error":"stale"}'; end if;
     if v.owner_id is not null then
       insert into public.knr_alerts(recipient,kind,title) values(v.owner_id,'work','Новый отклик · '||v.title);
     end if;
   elsif p_action='close' and p_manager then
     if exists(select from public.knr_applications where vacancy=v.id and state='pending')
     then return '{"error":"pending"}'; end if;
     update public.knr_vacancies set active=false where id=v.id;
   else
     select * into a from public.knr_applications where vacancy=v.id and id=(p_data->>'id')::uuid and state='pending' for update;
     if not found then return '{"error":"stale"}'; end if;
     if p_action='withdraw' and a.applicant=p_actor then
       update public.knr_applications set state='withdrawn',message='' where id=a.id;
     elsif p_manager and a.applicant<>p_actor and p_action in ('accept','decline') then
       if p_action='accept' then
         perform 1 from public.knr_passports where profile_id=a.applicant and citizenship='issued' for update;
         if not found then return '{"error":"denied"}'; end if;
         if exists(select from public.knr_jobs where profile_id=a.applicant and lower(title)=lower(v.title)
           and lower(employer)=lower(v.employer) and state<>'rejected' and ends is null)
         then return '{"error":"duplicate"}'; end if;
         insert into public.knr_jobs(profile_id,title,employer,starts,state,review_id)
         values(a.applicant,v.title,v.employer,current_date,'approved',null);
       elsif reason_text='' then return '{"error":"invalid"}';
       end if;
       update public.knr_applications set state=case when p_action='accept' then 'accepted' else 'declined' end,
         reason=case when p_action='accept' then '' else reason_text end where id=a.id;
       insert into public.knr_alerts(recipient,kind,title) values(a.applicant,'work',
         case when p_action='accept' then 'Приняты на работу · ' else 'Отклик отклонён · ' end ||v.title);
     else return '{"error":"denied"}'; end if;
   end if;
 elsif p_action<>'list' then return '{"error":"denied"}';
 end if;
 return jsonb_build_object(
 'vacancies',coalesce((select jsonb_agg((to_jsonb(j)-'owner_id')||jsonb_build_object('mine',j.owner_id=p_actor,'city',c.name)
 order by j.active desc,j.created_at desc) from public.knr_vacancies j left join public.knr_cities c on c.id=j.city_id
 where j.active or p_manager or exists(select from public.knr_applications r where r.vacancy=j.id and r.applicant=p_actor)),'[]'),
 'applications',coalesce((select jsonb_agg((to_jsonb(r)-'applicant')||jsonb_build_object('mine',r.applicant=p_actor,'nick',p.minecraft_nick)
 order by r.created_at desc) from public.knr_applications r join public.profiles p on p.id=r.applicant
 where (r.applicant=p_actor or p_manager) and r.state<>'withdrawn'),'[]'));
exception when unique_violation then return '{"error":"duplicate"}';
when foreign_key_violation or check_violation or invalid_text_representation or not_null_violation then return '{"error":"invalid"}';
end $$;
revoke execute on function public.knr_employment(uuid,boolean,text,jsonb) from public,anon,authenticated;
grant execute on function public.knr_employment(uuid,boolean,text,jsonb) to service_role;
