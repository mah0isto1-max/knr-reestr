-- Public means visible to signed-in KNR players. The personal diary is a separate table.
create table public.knr_members (
  id uuid primary key references public.knr_passports(profile_id) on delete cascade,
  enabled boolean not null default false,
  bio text not null default '' check (length(bio)<=300),
  color text not null default 'ocean' check (color in ('ocean','forest','sunset','violet','graphite')),
  cover text check (octet_length(cover)<=640000),
  show_city boolean not null default false,
  show_job boolean not null default false,
  show_online boolean not null default false,
  updated_at timestamptz not null default now()
);
create table public.knr_feed (
  id uuid primary key default gen_random_uuid(),
  author uuid not null references public.knr_members(id) on delete cascade,
  body text not null default '' check(length(body)<=800),
  photo text check (octet_length(photo)<=640000),
  place_id bigint references public.civil_places(id) on delete set null,
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  check(length(trim(body))>0 or photo is not null)
);
create index knr_feed_date on public.knr_feed(created_at desc,id);
create index knr_feed_author on public.knr_feed(author,created_at desc);
create index knr_feed_place on public.knr_feed(place_id);
create unique index knr_feed_pin on public.knr_feed(author) where pinned;
create table public.knr_comments (
  id uuid primary key default gen_random_uuid(),
  author uuid not null references public.knr_members(id) on delete cascade,
  post uuid not null references public.knr_feed(id) on delete cascade,
  body text not null check(length(trim(body)) between 1 and 400),
  created_at timestamptz not null default now()
);
create index knr_comments_post on public.knr_comments(post,created_at);
create index knr_comments_author on public.knr_comments(author,created_at desc);
create table public.knr_likes (
  author uuid references public.knr_members(id) on delete cascade,
  post uuid references public.knr_feed(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (author,post)
);
create index knr_likes_post on public.knr_likes(post);
create table public.knr_follows (
  follower uuid references public.knr_members(id) on delete cascade,
  target uuid references public.knr_members(id) on delete cascade,
  primary key(follower,target), check(follower<>target)
);
create index knr_follows_target on public.knr_follows(target);
create table public.knr_alerts (
  id uuid primary key default gen_random_uuid(),
  recipient uuid not null references public.knr_passports(profile_id) on delete cascade,
  sender uuid references public.knr_members(id) on delete cascade,
  post uuid references public.knr_feed(id) on delete cascade,
  reply uuid references public.knr_comments(id) on delete cascade,
  kind text not null check(kind in ('like','comment','follow','passport','cities','work')),
  title text not null,
  seen boolean not null default false,
  created_at timestamptz not null default now()
);
create index knr_alerts_owner on public.knr_alerts(recipient,created_at desc);
create index knr_alerts_from on public.knr_alerts(sender);
create index knr_alerts_post on public.knr_alerts(post);
create index knr_alerts_reply on public.knr_alerts(reply);

-- Server only. Neither anonymous requests nor user tokens may pass their own actor or role.
do $$
declare t text;
begin
 foreach t in array array['knr_members','knr_feed','knr_comments','knr_likes','knr_follows','knr_alerts'] loop
   execute format('alter table public.%I enable row level security',t);
   execute format('revoke all on public.%I from public, anon, authenticated',t);
   execute format('grant select,insert,update,delete on public.%I to service_role',t);
   execute format('create policy server_only on public.%I for all to service_role using (true) with check (true)',t);
 end loop;
end $$;

-- Explicit allowlist, including for the owner. Public bios never inherit passport text.
create view public.knr_cards with (security_invoker=true) as
 select m.id,p.minecraft_nick as nick,m.color,m.bio,m.show_online,m.cover is not null as cover,
   m.updated_at,d.avatar_pose,
   case when m.show_city then c.name end as city,
   case when m.show_job then coalesce(nullif(d.character_info->>'profession',''),
      (select j.title from public.knr_jobs j where j.profile_id=m.id and j.ends is null
        and j.state in ('approved','closing') order by j.starts desc limit 1)) end as profession
 from public.knr_members m join public.profiles p on p.id=m.id
 join public.knr_passports d on d.profile_id=m.id
 left join public.knr_cities c on c.id=d.city_id
 where m.enabled and d.citizenship='issued';
revoke all on public.knr_cards from public,anon,authenticated;
grant select on public.knr_cards to service_role;

-- Send each decision once, within the transaction that approved or declined the request.
create function public.knr_decision_alert() returns trigger language plpgsql security invoker set search_path='' as $$
declare topic text; message text;
begin
 if tg_table_name='knr_jobs' then
   topic:='work';
   message:=case when old.state='closing' then
     case when new.ends is not null then 'Завершение работы подтверждено' else 'Завершение работы отклонено' end
     when new.state='approved' then 'Запись о работе подтверждена' else 'Запись о работе отклонена' end || ' · ' || new.title;
 elsif old.citizenship='pending' then
   topic:='passport';
   message:=case when new.citizenship='issued' then 'Ваш паспорт КНР выдан' else 'Заявление на гражданство отклонено' end;
 elsif old.requested_city_id is not null and new.move_requested_at is not null then
   topic:='cities';
   message:=case when new.city_id=old.requested_city_id then 'Прописка одобрена' else 'Заявка на прописку отклонена' end;
 else return new;
 end if;
 insert into public.knr_alerts(recipient,kind,title) values(new.profile_id,topic,message);
 return new;
end $$;
revoke all on function public.knr_decision_alert() from public,anon,authenticated;
grant execute on function public.knr_decision_alert() to service_role;
create trigger knr_passport_decision after update of review_id on public.knr_passports
 for each row when(old.review_id is not null and new.review_id is null) execute function public.knr_decision_alert();
create trigger knr_job_decision after update of review_id on public.knr_jobs
 for each row when(old.review_id is not null and new.review_id is null) execute function public.knr_decision_alert();

create function public.knr_social(p_actor uuid,p_manager boolean,p_action text,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 target_id uuid:=(p_data->>'id')::uuid;
 owner_id uuid;
 item_id uuid;
 rid uuid;
 offset_n integer:=greatest(0,coalesce((p_data->>'offset')::integer,0));
 mode text:=coalesce(p_data->>'mode','all');
 enabled_now boolean:=coalesce((p_data->>'value')::boolean,false);
 point_id bigint;
 result jsonb;
 missing constant jsonb:='{"error":"missing"}';
 denied constant jsonb:='{"error":"denied"}';
 ok constant jsonb:='{"ok":true}';
begin
 if p_action='settings' then
   select jsonb_build_object('enabled',m.enabled,'color',m.color,'bio',m.bio,'show_city',m.show_city,
     'show_job',m.show_job,'show_online',m.show_online,'cover',m.cover is not null,'updated_at',m.updated_at)
     into result from public.knr_members m where m.id=p_actor;
   return coalesce(result,'{}'::jsonb);
 elsif p_action='save' then
   if not exists(select 1 from public.knr_passports where profile_id=p_actor and citizenship='issued') then return denied; end if;
   insert into public.knr_members as m(id,enabled,bio,color,show_city,show_job,show_online,cover)
    values(p_actor,enabled_now,p_data->>'bio',p_data->>'color',(p_data->>'show_city')::boolean,
     (p_data->>'show_job')::boolean,(p_data->>'show_online')::boolean,p_data->>'image')
   on conflict(id) do update set enabled=excluded.enabled,bio=excluded.bio,color=excluded.color,
     show_city=excluded.show_city,show_job=excluded.show_job,show_online=excluded.show_online,updated_at=now(),
     cover=case when p_data?'image' then excluded.cover else m.cover end;
   return ok;
 elsif p_action='read' then
   update public.knr_alerts set seen=true where recipient=p_actor and not seen and (target_id is null or id=target_id);
   return ok;
 elsif p_action='inbox' then
   with alerts as (
     select a.id,a.created_at as date,a.kind,a.title,a.sender,a.post,a.seen,s.nick
       from public.knr_alerts a left join public.knr_cards s on s.id=a.sender
       where a.recipient=p_actor and (a.sender is null or s.id is not null)
       and (a.post is null or exists(select 1 from public.knr_feed f join public.knr_cards u on u.id=f.author where f.id=a.post))
   ) select jsonb_build_object('unread',(select count(*) from alerts where not seen),
      'items',coalesce((select jsonb_agg(a order by a.date desc) from (select * from alerts order by date desc limit 40) a),'[]'::jsonb),
      'requests',case when p_manager then (select count(*) from public.knr_passports where review_id is not null)
          +(select count(*) from public.knr_jobs where review_id is not null) else 0 end)
     into result;
   return result;
 elsif p_action='photo' then
   select jsonb_build_object('image',f.photo) into result from public.knr_feed f
    join public.knr_cards u on u.id=f.author where f.id=target_id;
   return coalesce(result,missing);
 elsif p_action='cover' then
   select jsonb_build_object('image',m.cover) into result from public.knr_members m
    where m.id=target_id and (m.id=p_actor or exists(select 1 from public.knr_cards u where u.id=m.id));
   return coalesce(result,missing);
 elsif p_action='skin' then
   select jsonb_build_object('nick',u.nick,'png',d.skin_png,'model',d.skin_model,'source',d.skin_source)
    into result from public.knr_cards u join public.knr_passports d on d.profile_id=u.id where u.id=target_id;
   return coalesce(result,missing);
 elsif p_action='people' then
   select coalesce(jsonb_agg(x),'[]') into result from (
    select u.id,u.nick,u.bio,u.color,u.city,u.profession,u.show_online,
    exists(select 1 from public.knr_follows w where w.follower=p_actor and w.target=u.id) as following
    from public.knr_cards u where strpos(lower(u.nick),lower(coalesce(p_data->>'q','')))>0
    order by lower(u.nick),u.id limit 21 offset offset_n) x;
   return result;
 elsif p_action='member' then
   select to_jsonb(u)||jsonb_build_object(
    'following',exists(select 1 from public.knr_follows where follower=p_actor and target=u.id),
    'followers',(select count(*) from public.knr_follows w join public.knr_cards v on v.id=w.follower where w.target=u.id),
    'posts',(select count(*) from public.knr_feed f where f.author=u.id))
    into result from public.knr_cards u where u.id=target_id;
   return coalesce(result,missing);
 end if;

 if p_action in ('feed','thread') then
   if p_action='feed' and target_id is not null and not exists(select 1 from public.knr_cards where id=target_id) then return missing; end if;
   select coalesce(jsonb_agg(x),'[]') into result from (
     select f.id,f.author,u.nick,u.color,f.body,f.created_at,f.pinned,f.photo is not null as photo,
       m.id as place_id,m.name as place,
       exists(select 1 from public.knr_likes where post=f.id and author=p_actor) as liked,
       (select count(*) from public.knr_likes l join public.knr_cards c on c.id=l.author where l.post=f.id) as likes,
       (select count(*) from public.knr_comments r join public.knr_cards c on c.id=r.author where r.post=f.id) as comments,
       case when mode='replies' then (select r.body from public.knr_comments r where r.post=f.id and r.author=target_id order by r.created_at desc limit 1) end as answer
     from public.knr_feed f join public.knr_cards u on u.id=f.author
     left join public.civil_places m on m.id=f.place_id and m.status='approved'
     where case
       when p_action='thread' then f.id=target_id
       when mode='following' then exists(select 1 from public.knr_follows where target=f.author and follower=p_actor)
       when mode='likes' then exists(select 1 from public.knr_likes where post=f.id and author=target_id)
       when mode='replies' then exists(select 1 from public.knr_comments where post=f.id and author=target_id)
       when mode='media' then f.author=target_id and f.photo is not null
       else target_id is null or f.author=target_id end
     order by (mode='all' and target_id is not null and f.pinned) desc,f.created_at desc,f.id
     limit 13 offset (case when p_action='thread' then 0 else offset_n end)) x;
   if p_action='feed' then return result; end if;
   if jsonb_array_length(result)=0 then return missing; end if;
   return jsonb_build_object('post',result->0,'comments',(select coalesce(jsonb_agg(r),'[]') from (
     select a.id,a.body,a.author,a.created_at,b.nick,b.color from public.knr_comments a
       join public.knr_cards b on b.id=a.author where a.post=target_id
       order by a.created_at desc,a.id limit 31 offset offset_n) r));
 end if;

 -- Deletion remains available to an author, post owner or account moderator.
 if p_action='delete' then
   delete from public.knr_feed where id=target_id and (author=p_actor or p_manager);
   if not found then return denied; end if;
   return ok;
 elsif p_action='removeComment' then
   delete from public.knr_comments r where r.id=target_id and
    (p_manager or r.author=p_actor or exists(select 1 from public.knr_feed f where f.id=r.post and f.author=p_actor));
   if not found then return denied; end if;
   return ok;
 end if;
 if not exists(select 1 from public.knr_cards where id=p_actor) then return '{"error":"private"}'; end if;

 if p_action='publish' then
   point_id:=(p_data->>'place')::bigint;
   if point_id is not null and not exists(select 1 from public.civil_places where id=point_id and status='approved')
     then return '{"error":"place"}'; end if;
   insert into public.knr_feed(author,body,photo,place_id) values(p_actor,p_data->>'body',p_data->>'image',point_id) returning id into item_id;
   return jsonb_build_object('id',item_id);
 elsif p_action='follow' then
   if target_id=p_actor or not exists(select 1 from public.knr_cards where id=target_id) then return missing; end if;
   if enabled_now then
     insert into public.knr_follows(follower,target) values(p_actor,target_id) on conflict do nothing;
     if found then insert into public.knr_alerts(recipient,sender,kind,title) values(target_id,p_actor,'follow','Новая подписка'); end if;
   else
     delete from public.knr_follows where follower=p_actor and target=target_id;
     delete from public.knr_alerts where recipient=target_id and sender=p_actor and kind='follow';
   end if;
   return ok;
 end if;

 select f.author into owner_id from public.knr_feed f join public.knr_cards c on c.id=f.author
    where f.id=target_id for update of f;
 if not found then return missing; end if;
 if p_action='pin' then
   if owner_id<>p_actor then return denied; end if;
   update public.knr_feed set pinned=false where author=p_actor and pinned;
   if enabled_now then update public.knr_feed set pinned=true where id=target_id; end if;
 elsif p_action='like' then
   if enabled_now then
     insert into public.knr_likes(author,post) values(p_actor,target_id) on conflict do nothing;
     if found and owner_id<>p_actor then
       insert into public.knr_alerts(recipient,sender,post,kind,title) values(owner_id,p_actor,target_id,'like','Отметка «Нравится»');
     end if;
   else
     delete from public.knr_likes where author=p_actor and post=target_id;
     delete from public.knr_alerts where sender=p_actor and post=target_id and kind='like';
   end if;
 elsif p_action='comment' then
   insert into public.knr_comments(author,post,body) values(p_actor,target_id,p_data->>'body') returning id into rid;
   if owner_id<>p_actor then
     insert into public.knr_alerts(recipient,sender,post,reply,kind,title)
       values(owner_id,p_actor,target_id,rid,'comment','Комментарий к публикации');
   end if;
 else return denied;
 end if;
 return ok;
end $$;
revoke all on function public.knr_social(uuid,boolean,text,jsonb) from public,anon,authenticated;
grant execute on function public.knr_social(uuid,boolean,text,jsonb) to service_role;
