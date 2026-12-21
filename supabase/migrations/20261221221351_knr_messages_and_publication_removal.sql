-- Conversation membership is derived from the roster, never from a client-supplied user list.
create view public.knr_chat_staff with (security_invoker=true) as
 select id as organization_id,director as profile_id from public.knr_organizations
 where state='approved' and director is not null
 union
 select j.organization_id,j.profile_id from public.knr_jobs j
 join public.knr_organizations o on o.id=j.organization_id
 where o.state='approved' and j.state in ('approved','closing') and j.ends is null;
revoke all on public.knr_chat_staff from public,anon,authenticated;
grant select on public.knr_chat_staff to service_role;

create table public.knr_messages (
 id bigint generated always as identity primary key,
 sender uuid not null references public.knr_passports(profile_id) on delete cascade,
 nonce uuid not null,
 body text not null check(length(trim(body)) between 1 and 2000),
 sent_at timestamptz not null default now(),
 unique(sender,nonce)
);
-- A delivery exists only for participants at send time. Group reads also require current membership.
create table public.knr_deliveries (
 recipient uuid not null references public.knr_passports(profile_id) on delete cascade,
 message bigint not null references public.knr_messages(id) on delete cascade,
 room text not null,
 seen boolean not null default false,
 primary key(recipient,message)
);
create index knr_delivery_room on public.knr_deliveries(recipient,room,message desc);
create index knr_delivery_unread on public.knr_deliveries(recipient,room) where not seen;
create index knr_delivery_message on public.knr_deliveries(message);
alter table public.knr_messages enable row level security;
alter table public.knr_deliveries enable row level security;
revoke all on public.knr_deliveries,public.knr_messages from public,anon,authenticated;
grant select,insert on public.knr_messages,public.knr_deliveries to service_role;
grant update(seen) on public.knr_deliveries to service_role;
create policy message_service on public.knr_messages for all to service_role using(true) with check(true);
create policy delivery_service on public.knr_deliveries for all to service_role using(true) with check(true);

create function public.knr_chat(p_actor uuid,p_action text,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 target text:=coalesce(p_data->>'room','');
 group_room boolean:=left(target,2)='g:';
 dest uuid;
 mid bigint;
 history jsonb:='[]';
 participants jsonb:='[]';
 rooms jsonb;
begin
 if p_actor is null or not exists(select from public.knr_passports where profile_id=p_actor) then return '{"error":"denied"}'; end if;
 if p_action not in ('list','summary','send','read') then return '{"error":"invalid"}'; end if;
 if target<>'' then
   dest:=substr(target,3)::uuid;
   if group_room then
     if not exists(select from public.knr_chat_staff where organization_id=dest and profile_id=p_actor)
       then return '{"error":"denied"}'; end if;
   elsif left(target,2)<>'u:' or dest=p_actor or not exists(select from public.knr_passports where profile_id=dest)
     then return '{"error":"denied"}';
   end if;
   target:=left(target,2)||dest::text;
 elsif p_action in ('send','read') then return '{"error":"invalid"}';
 end if;
 if p_action='send' then
   insert into public.knr_messages(sender,nonce,body)
   values(p_actor,(p_data->>'nonce')::uuid,trim(p_data->>'body'))
   on conflict(sender,nonce) do nothing returning id into mid;
   if mid is not null then
     if group_room then
       insert into public.knr_deliveries(recipient,message,room,seen)
       select profile_id,mid,target,profile_id=p_actor from public.knr_chat_staff where organization_id=dest;
       if not exists(select from public.knr_deliveries where recipient=p_actor and message=mid) then raise insufficient_privilege; end if;
     else
       insert into public.knr_deliveries(recipient,message,room,seen)
       values(p_actor,mid,target,true),(dest,mid,'u:'||p_actor::text,false);
     end if;
   end if;
 elsif p_action='read' then
   update public.knr_deliveries set seen=true where recipient=p_actor and room=target and not seen and message<=(p_data->>'through')::bigint;
 end if;

 if target<>'' then
   select coalesce(jsonb_agg(x order by x.id),'[]') into history from (
     select m.id,m.body,m.sent_at,m.sender=p_actor as mine,p.minecraft_nick as nick
     from public.knr_deliveries d join public.knr_messages m on m.id=d.message join public.profiles p on p.id=m.sender
     where d.recipient=p_actor and d.room=target and (nullif(p_data->>'before','') is null or d.message<nullif(p_data->>'before','')::bigint)
     order by d.message desc limit 60
   ) x;
   if group_room then
     select jsonb_agg(jsonb_build_object('id',s.profile_id,'name',p.minecraft_nick,'visible',coalesce(m.enabled and m.show_online,false)) order by p.minecraft_nick)
     into participants from public.knr_chat_staff s join public.profiles p on p.id=s.profile_id left join public.knr_members m on m.id=s.profile_id
     where s.organization_id=dest;
   end if;
 end if;
 with counts as (
   select room,count(*) as unread from public.knr_deliveries where recipient=p_actor and not seen group by room
 ), contacts as (
   select 'u:'||p.id as key,p.minecraft_nick as name,coalesce(m.enabled and m.show_online,false) as visible
   from public.profiles p join public.knr_passports k on k.profile_id=p.id left join public.knr_members m on m.id=p.id
   where p.id<>p_actor and p.minecraft_nick is not null
   union all
   select 'g:'||o.id,o.name,false from public.knr_chat_staff s join public.knr_organizations o on o.id=s.organization_id where s.profile_id=p_actor
 )
 select coalesce(jsonb_agg(jsonb_build_object('key',c.key,'name',c.name,'visible',c.visible,'unread',coalesce(n.unread,0),
 'last',case when p_action<>'summary' then left(latest.body,90) end,'date',latest.sent_at)
 order by latest.sent_at desc nulls last,c.name),'[]') into rooms
 from contacts c left join counts n on n.room=c.key left join lateral (
    select m.body,m.sent_at from public.knr_deliveries d join public.knr_messages m on m.id=d.message
    where d.recipient=p_actor and d.room=c.key order by d.message desc limit 1
 ) latest on true where p_action<>'summary' or n.unread>0;
 return jsonb_build_object('rooms',rooms,'messages',history,'people',participants);
exception when insufficient_privilege then return '{"error":"denied"}';
when check_violation or invalid_text_representation or not_null_violation or numeric_value_out_of_range or foreign_key_violation then return '{"error":"invalid"}';
end $$;
revoke execute on function public.knr_chat(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.knr_chat(uuid,text,jsonb) to service_role;

-- Deleting a law detaches its references without deleting the news articles.
alter table public.knr_publications drop constraint knr_publications_law_id_fkey,
 add constraint knr_publications_law_id_fkey foreign key(law_id) references public.knr_publications(id) on delete set null;
create or replace function public.knr_press(p_actor uuid,p_manager boolean,p_action text,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  k text:=p_data->>'kind';
  item public.knr_publications;
  owner_id uuid;
  source_id uuid;
  related uuid;
  next_state text;
  selected uuid;
begin
  if k is null or k not in ('laws','news') then return '{"error":"invalid"}'; end if;
  if p_action<>'list' then
    if nullif(p_data->>'id','') is not null then
      select * into item from public.knr_publications where id=(p_data->>'id')::uuid and kind=k for update;
      if not found then return '{"error":"missing"}'; end if;
      source_id:=item.organization_id;
    elsif p_action in ('draft','publish') then
      source_id:=nullif(p_data->>'organization','')::uuid;
    else return '{"error":"invalid"}'; end if;

    if p_action='cover' and item.state='published' then return jsonb_build_object('image',item.cover); end if;
    if source_id is not null then
      select director into owner_id from public.knr_organizations where id=source_id and state='approved' for share;
      if k<>'news' or (not found and (item.id is null or not p_manager)) then return '{"error":"denied"}'; end if;
    end if;
    if p_manager is not true and (owner_id is null or owner_id is distinct from p_actor) then return '{"error":"denied"}'; end if;
    if p_action='cover' then return jsonb_build_object('image',item.cover); end if;
    if item.id is not null and item.revision is distinct from (p_data->>'revision')::integer then return '{"error":"stale"}'; end if;
    if p_action in ('draft','publish') then
      if item.state='archived' or (p_action='draft' and item.state='published') then return '{"error":"invalid"}'; end if;
      next_state:=case when p_action='draft' then 'draft' else 'published' end;
      related:=nullif(p_data->>'law','')::uuid;
      if related is not null and not exists(select from public.knr_publications where id=related and kind='laws' and state<>'draft')
        then return '{"error":"invalid"}'; end if;
      if item.id is null then
        insert into public.knr_publications(kind,organization_id,title,body,category,number,law_id,cover,state,published_at)
        values(k,source_id,p_data->>'title',p_data->>'body',p_data->>'category',coalesce(p_data->>'number',''),related,
          p_data->>'cover',next_state,case when next_state='published' then now() end) returning id into selected;
      else
        update public.knr_publications set title=p_data->>'title',body=p_data->>'body',category=p_data->>'category',
          number=coalesce(p_data->>'number',''),law_id=related,
          cover=case when p_data->>'remove'='yes' then null else coalesce(p_data->>'cover',cover) end,
          state=next_state,published_at=case when next_state='published' then coalesce(published_at,now()) end,
          updated_at=now(),revision=revision+1 where id=item.id returning id into selected;
      end if;
    elsif p_action='delete' then
      delete from public.knr_publications where id=item.id;
    elsif p_action='pin' and p_manager and item.state='published' then
      update public.knr_publications set pinned=not pinned,revision=revision+1 where id=item.id returning id into selected;
    elsif (p_action='archive' and item.state='published') or (p_action='restore' and item.state='archived') then
      update public.knr_publications set state=case when p_action='archive' then 'archived' else 'published' end,
        pinned=false,updated_at=now(),revision=revision+1 where id=item.id;
    else return '{"error":"denied"}'; end if;
  end if;

  return jsonb_build_object('selected',selected,
    'organizations',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'name',o.name) order by o.name)
      from public.knr_organizations o where k='news' and o.state='approved' and (o.director=p_actor or p_manager)),'[]'),
    'laws',coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'name',l.title,'state',l.state) order by l.title)
      from public.knr_publications l where k='news' and l.kind='laws' and l.state<>'draft'),'[]'),
    'items',coalesce((select jsonb_agg(jsonb_build_object(
      'id',x.id,'title',x.title,'body',x.body,'number',x.number,'category',x.category,'state',x.state,
      'published',x.published_at,'updated',x.updated_at,'revision',x.revision,'pinned',x.pinned,
      'image',x.cover is not null,'organization',x.organization_id,'source',o.name,'linked',o.state='approved','law',x.law_id,
      'edit',p_manager or coalesce(o.director=p_actor and o.state='approved',false))
      order by x.pinned desc,coalesce(x.published_at,x.updated_at) desc)
      from public.knr_publications x left join public.knr_organizations o on x.organization_id=o.id
      where x.kind=k and (x.state='published' or (k='laws' and x.state='archived') or p_manager or (o.director=p_actor and o.state='approved'))),'[]'));
exception when foreign_key_violation or check_violation or invalid_text_representation or not_null_violation or numeric_value_out_of_range then return '{"error":"invalid"}';
end $$;
revoke execute on function public.knr_press(uuid,boolean,text,jsonb) from public,anon,authenticated;
grant execute on function public.knr_press(uuid,boolean,text,jsonb) to service_role;
