create table public.knr_organizations (
 id uuid primary key default gen_random_uuid(),
 name text not null check(length(trim(name)) between 1 and 80),
 sector text not null check(sector in ('Государственное','Частное')),
 director uuid references public.knr_passports(profile_id) on delete set null,
 address text not null check(length(trim(address)) between 1 and 120),
 description text not null check(length(trim(description)) between 1 and 600),
 logo text check(octet_length(logo)<=60000),
 state text not null check(state in ('pending','approved','rejected')),
 reason text not null default '' check(length(reason)<=240),
 created_at timestamptz not null default now()
);
create unique index knr_org_name on public.knr_organizations(lower(trim(name))) where state='approved';
create index knr_org_director on public.knr_organizations(director);
create unique index knr_org_request on public.knr_organizations(director) where state='pending';
alter table public.knr_organizations enable row level security;
revoke all on public.knr_organizations from public,anon,authenticated;
grant select,insert,update on public.knr_organizations to service_role;
create policy org_service on public.knr_organizations for all to service_role using(true) with check(true);
alter table public.knr_vacancies add column organization_id uuid references public.knr_organizations(id);
alter table public.knr_jobs add column organization_id uuid references public.knr_organizations(id),add column dismissal text;
create index knr_org_roles on public.knr_jobs(organization_id);
create index knr_org_openings on public.knr_vacancies(organization_id);

create function public.knr_organizations_data(p_actor uuid,p_manager boolean,p_action text,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 org public.knr_organizations;
 job public.knr_jobs;
 leader uuid;
 reason_text text:=trim(coalesce(p_data->>'reason',''));
begin
 if p_action in ('create','transfer') then
   if p_manager and coalesce(p_data->>'serial','')<>'' then
     select profile_id into leader from public.knr_passports where serial=(p_data->>'serial')::bigint and citizenship='issued';
   elsif p_action='create' then
     select profile_id into leader from public.knr_passports where profile_id=p_actor and citizenship='issued';
   end if;
   if leader is null then return '{"error":"passport"}'; end if;
 end if;
 if p_action='create' then
   if not p_manager and (p_data->>'sector') is distinct from 'Частное' then return '{"error":"denied"}'; end if;
   if exists(select from public.knr_organizations where state='approved' and lower(name)=lower(p_data->>'name')) then return '{"error":"name"}'; end if;
   if not p_manager and exists(select from public.knr_organizations where state='pending' and director=p_actor) then return '{"error":"pending"}'; end if;
   insert into public.knr_organizations(name,sector,director,address,description,logo,state)
   values(p_data->>'name',p_data->>'sector',leader,p_data->>'address',p_data->>'description',p_data->>'logo',
     case when p_manager then 'approved' else 'pending' end) returning * into org;
   if leader<>p_actor then
     insert into public.knr_alerts(recipient,kind,title) values(leader,'work','Организации · Вы назначены руководителем · '||org.name);
   end if;
 elsif p_action<>'list' then
   select * into org from public.knr_organizations where id=(p_data->>'id')::uuid for update;
   if not found then return '{"error":"stale"}'; end if;
   if p_action in ('approve','reject') and p_manager and org.state='pending' then
     if p_action='approve' and not exists(select from public.knr_passports where profile_id=org.director and citizenship='issued') then return '{"error":"passport"}'; end if;
     if p_action='reject' and reason_text='' then return '{"error":"invalid"}'; end if;
     update public.knr_organizations set state=case when p_action='approve' then 'approved' else 'rejected' end,
      reason=case when p_action='reject' then reason_text else '' end where id=org.id;
     if org.director is not null then
       insert into public.knr_alerts(recipient,kind,title) values(org.director,'work','Организации · '||
        case when p_action='approve' then 'Регистрация одобрена · ' else 'Заявка отклонена · ' end||org.name);
     end if;
   elsif org.state='approved' and (p_manager or org.director=p_actor) then
     if p_action='edit' then
       update public.knr_organizations set description=p_data->>'description',address=p_data->>'address',
        logo=case when p_data->>'remove'='true' then null else coalesce(p_data->>'logo',logo) end where id=org.id;
     elsif p_action='transfer' and p_manager then
       update public.knr_organizations set director=leader where id=org.id;
       insert into public.knr_alerts(recipient,kind,title) values(leader,'work','Организации · Вы назначены руководителем · '||org.name);
     elsif p_action='dismiss' then
       if reason_text='' or length(reason_text)>240 then return '{"error":"invalid"}'; end if;
       update public.knr_jobs set ends=current_date,dismissal=reason_text,note=null
       where id=(p_data->>'job')::uuid and organization_id=org.id and state='approved' and ends is null and profile_id<>p_actor
       returning * into job;
       if not found then return '{"error":"stale"}'; end if;
       insert into public.knr_alerts(recipient,kind,title) values(job.profile_id,'work','Работа завершена · '||org.name);
     else return '{"error":"denied"}'; end if;
   else return '{"error":"denied"}'; end if;
 end if;
 return jsonb_build_object('issued',exists(select from public.knr_passports where profile_id=p_actor and citizenship='issued'),
 'selected',org.id,'items',coalesce((select jsonb_agg((to_jsonb(o)-'director')||jsonb_build_object(
 'leader',p.minecraft_nick,'mine',coalesce(o.director=p_actor,false),
 'openings',(select count(*) from public.knr_vacancies v where v.organization_id=o.id and v.active),
 'member',exists(select from public.knr_jobs j where j.organization_id=o.id and j.profile_id=p_actor and j.ends is null and j.state in ('approved','closing')),
 'size',(select count(distinct j.profile_id) from public.knr_jobs j where j.organization_id=o.id and j.ends is null and j.state in ('approved','closing')),
 'staff',case when p_manager or o.director=p_actor then coalesce((select jsonb_agg(jsonb_build_object(
 'id',j.id,'title',j.title,'nick',u.minecraft_nick,'starts',j.starts,'closing',j.state='closing','self',j.profile_id=p_actor) order by j.starts desc)
 from public.knr_jobs j join public.profiles u on j.profile_id=u.id where j.organization_id=o.id and j.ends is null and j.state in ('approved','closing')),'[]') else '[]'::jsonb end)
 order by o.created_at desc) from public.knr_organizations o left join public.profiles p on p.id=o.director
 where o.state='approved' or o.director=p_actor or (p_manager and o.state='pending')),'[]'));
exception when unique_violation then return '{"error":"name"}';
when foreign_key_violation or check_violation or invalid_text_representation or numeric_value_out_of_range or not_null_violation then return '{"error":"invalid"}';
end $$;
revoke execute on function public.knr_organizations_data(uuid,boolean,text,jsonb) from public,anon,authenticated;
grant execute on function public.knr_organizations_data(uuid,boolean,text,jsonb) to service_role;

create or replace function public.knr_employment(p_actor uuid,p_manager boolean,p_action text,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 org public.knr_organizations;
 allowed boolean;
 v public.knr_vacancies;
 a public.knr_applications;
 reason_text text := trim(coalesce(p_data->>'reason',''));
begin
 if p_action='publish' and nullif(p_data->>'organization','') is not null then
   select * into org from public.knr_organizations where id=(p_data->>'organization')::uuid and state='approved'
     and (p_manager or director=p_actor) for share;
   if not found then return '{"error":"denied"}'; end if;
   insert into public.knr_vacancies(owner_id,title,employer,city_id,sector,schedule,pay,beginners,description,organization_id)
   values(p_actor,p_data->>'title',org.name,nullif(p_data->>'city','')::uuid,org.sector,
    p_data->>'schedule',p_data->>'pay',(p_data->>'beginners')::boolean,p_data->>'description',org.id);
 elsif p_action='publish' and p_manager then
   insert into public.knr_vacancies(owner_id,title,employer,city_id,sector,schedule,pay,beginners,description)
   values(p_actor,p_data->>'title',p_data->>'employer',nullif(p_data->>'city','')::uuid,
    p_data->>'sector',p_data->>'schedule',p_data->>'pay',(p_data->>'beginners')::boolean,p_data->>'description');
 elsif p_action in ('apply','close','accept','decline','withdraw') then
   -- Lock listings first so closing, applying and deciding cannot race.
   select * into v from public.knr_vacancies where id=(p_data->>'vacancy')::uuid and active for update;
   if not found then return '{"error":"stale"}'; end if;
   if v.organization_id is not null then
     select * into org from public.knr_organizations where id=v.organization_id and state='approved' for share;
     if not found then return '{"error":"stale"}'; end if;
     v.owner_id:=org.director;
   end if;
   allowed:=p_manager or (v.organization_id is not null and org.director=p_actor);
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
   elsif p_action='close' then
     if allowed is not true then return '{"error":"denied"}'; end if;
     if exists(select from public.knr_applications where vacancy=v.id and state='pending')
     then return '{"error":"pending"}'; end if;
     update public.knr_vacancies set active=false where id=v.id;
   else
     select * into a from public.knr_applications where vacancy=v.id and id=(p_data->>'id')::uuid and state='pending' for update;
     if not found then return '{"error":"stale"}'; end if;
     if p_action='withdraw' and a.applicant=p_actor then
       update public.knr_applications set state='withdrawn',message='' where id=a.id;
     elsif allowed and a.applicant<>p_actor and p_action in ('accept','decline') then
       if p_action='accept' then
         perform 1 from public.knr_passports where profile_id=a.applicant and citizenship='issued' for update;
         if not found then return '{"error":"denied"}'; end if;
         if exists(select from public.knr_jobs where profile_id=a.applicant and lower(title)=lower(v.title)
           and lower(employer)=lower(v.employer) and state<>'rejected' and ends is null)
         then return '{"error":"duplicate"}'; end if;
         insert into public.knr_jobs(profile_id,title,employer,starts,state,review_id,organization_id)
         values(a.applicant,v.title,v.employer,current_date,'approved',null,v.organization_id);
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
 'organizations',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'name',o.name,'sector',o.sector) order by o.name)
 from public.knr_organizations o where o.state='approved' and (p_manager or o.director=p_actor)),'[]'),
 'vacancies',coalesce((select jsonb_agg((to_jsonb(j)-'owner_id')||jsonb_build_object('mine',case when j.organization_id is null then j.owner_id=p_actor else o.director=p_actor end,'manage',p_manager or coalesce(o.director=p_actor,false),'city',c.name)
 order by j.active desc,j.created_at desc) from public.knr_vacancies j left join public.knr_organizations o on o.id=j.organization_id left join public.knr_cities c on c.id=j.city_id
 where j.active or o.director=p_actor or p_manager or exists(select from public.knr_applications r where r.vacancy=j.id and r.applicant=p_actor)),'[]'),
 'applications',coalesce((select jsonb_agg((to_jsonb(r)-'applicant')||jsonb_build_object('mine',r.applicant=p_actor,'nick',p.minecraft_nick)
 order by r.created_at desc) from public.knr_applications r join public.profiles p on p.id=r.applicant
 join public.knr_vacancies x on x.id=r.vacancy left join public.knr_organizations o on o.id=x.organization_id
 where (r.applicant=p_actor or p_manager or o.director=p_actor) and r.state<>'withdrawn'),'[]'));
exception when unique_violation then return '{"error":"duplicate"}';
when foreign_key_violation or check_violation or invalid_text_representation or not_null_violation then return '{"error":"invalid"}';
end $$;
revoke execute on function public.knr_employment(uuid,boolean,text,jsonb) from public,anon,authenticated;
grant execute on function public.knr_employment(uuid,boolean,text,jsonb) to service_role;
