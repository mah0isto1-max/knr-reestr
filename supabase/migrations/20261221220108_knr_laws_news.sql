create table public.knr_publications (
  id uuid primary key default gen_random_uuid(),
  kind text not null check(kind in ('laws','news')),
  organization_id uuid references public.knr_organizations(id),
  title text not null check(length(trim(title)) between 1 and 140),
  category text not null,
  body text not null check(length(trim(body)) between 1 and 80000),
  number text not null default '' check(length(number)<=40),
  cover text check(octet_length(cover)<=600000),
  law_id uuid references public.knr_publications(id),
  pinned boolean not null default false,
  state text not null check(state in ('draft','published','archived')),
  published_at timestamptz,
  updated_at timestamptz not null default now(),
  revision integer not null default 1,
  check ((state='draft')=(published_at is null)),
  check ((kind='laws' and organization_id is null and cover is null and law_id is null and category in ('Конституция','Кодекс','Закон','Указ','Постановление'))
    or (kind='news' and category in ('Объявление','Событие','Обновление','Интервью')))
);
create index knr_publication_org on public.knr_publications(organization_id);
create index knr_publication_law on public.knr_publications(law_id);
create index knr_publication_list on public.knr_publications(kind,state,published_at desc);
alter table public.knr_publications enable row level security;
revoke all on public.knr_publications from public,anon,authenticated;
grant select,insert,update,delete on public.knr_publications to service_role;
create policy publication_service on public.knr_publications for all to service_role using(true) with check(true);

create function public.knr_press(p_actor uuid,p_manager boolean,p_action text,p_data jsonb)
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
    elsif p_action='delete' and item.state='draft' then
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
